import { test, expect } from '@playwright/test';

const endpoint = 'https://kirothon-form.example.test/exec';
const team = 'Nube Andina';
const repo = 'https://github.com/nube/demo';
const commit = 'abcd123' + 'a'.repeat(33);
const submittedAt = '2026-12-19T20:00:00Z';
const delivery = { team, repo, commit, submittedAt, count: 2 };
const row = { team, total: 85, position: 1, judges: 2 };
const dashboard = {
  ok: true,
  now: submittedAt,
  teams: [{ team }, { team: 'Café' }],
  submissions: [delivery],
  scores: [],
  reports: [
    {
      team,
      commit,
      report: {
        summary: 'Control de cultivos',
        suggested: { calidad: { score: 4, why: 'Código claro' } },
        kiro: { evidence: 'Hay specs' },
        alerts: ['Pocos commits'],
        questionsForJudge: ['¿Cómo validaron?'],
      },
    },
  ],
  user: { usuario: 'lina', rol: 'staff', modulos: ['entregas', 'jurado', 'ranking', 'informes'] },
  finalists: [{ team, total: 64 }, { team: 'Café' }],
  ranking: { final: [{ ...row, total: 100 }] },
};

for (const width of [390, 1280]) {
  test('Entrega y corrección de errores a ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 1550 });
    await page.clock.setFixedTime(new Date('2026-12-19T17:00Z'));
    let calls = 0;
    await page.route(endpoint, (route) => {
      const req = route.request();
      expect(req.headers()['content-type']).toBe('text/plain;charset=utf-8');
      expect(req.postDataJSON()).toEqual({
        action: 'submit',
        team,
        leaderEmail: 'ana@example.org',
        repo,
        description: 'Demo',
      });
      return route.fulfill({
        json: ++calls === 1 ? { ok: false, error: 'El repositorio está vacío.' } : { ok: true, ...delivery },
      });
    });
    await page.goto('/kirothon');
    const form = page.locator('#entrega');
    await expect(form).toContainText('Las entregas abren el sábado 19');
    await form.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await form.screenshot({ path: '/tmp/entrega-' + width + '.png' });
    await form.getByLabel('Nombre que usó').fill(team);
    await form.getByLabel('Correo del líder').fill('Ana@example.org');
    await form.getByLabel('Descripción').fill('Demo');
    await expect(form).toContainText('4/280');
    const link = form.getByLabel('Link del repositorio');
    await link.fill('https://example.org/nube/demo');
    const submit = form.getByRole('button');
    await submit.click();
    await expect(link).toBeFocused();
    await link.fill(repo + '/tree/main');
    await submit.click();
    await expect(form).toContainText('El repositorio está vacío.');
    await submit.click();
    await expect(form.getByRole('link')).toHaveAttribute('href', repo);
    await expect(form.locator('code')).toHaveText('abcd123');
  });
  test('Staff, notas y ranking a ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const grades: unknown[] = [];
    await page.route(endpoint, (route) => {
      const body = route.request().postDataJSON();
      expect(body.action).toBe('staff');
      if (body.op === 'login' && body.key === 'prueba')
        return route.fulfill({ json: { ok: true, token: 'mock' } });
      if (body.token !== 'mock') return route.fulfill({ json: { ok: false, error: 'Clave incorrecta.' } });
      if (body.op === 'score') {
        grades.push(body);
        return route.fulfill({ json: { ok: true } });
      }
      expect(body.op).toBe('dashboard');
      return route.fulfill({ json: dashboard });
    });
    await page.goto('/kirothon/staff');
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await click('Entrar con llave maestra');
    const key = page.getByLabel('Clave del staff');
    await key.fill('mala');
    await click('Entrar');
    await expect(page.getByRole('alert')).toHaveText('Clave incorrecta.');
    await expect(page.locator('body')).not.toContainText(team);
    await key.fill('prueba');
    await click('Entrar');
    await expect(page.getByText(/Faltan 1/)).toBeVisible();
    await expect(page.getByRole('link')).toHaveAttribute('href', repo);
    await page.screenshot({ path: '/tmp/staff-' + width + '.png', fullPage: true });
    await click('Jurado');
    await page.locator('#team').selectOption(team);
    await expect(page.locator('#calidad .suggestion')).toContainText('Código claro');
    for (const round of ['final']) {
      await page.locator('#round').selectOption(round);
      const buttons = page.locator('.choices:visible span').getByText('5', { exact: true });
      await expect(buttons).toHaveCount(7);
      for (const button of await buttons.all()) await button.click();
      await page.screenshot({ path: '/tmp/' + round + '-' + width + '.png', fullPage: true });
      await click('Guardar');
      await expect(page.locator('#feedback')).toContainText('guardada');
      expect(grades.at(-1)).toEqual({
        action: 'staff',
        op: 'score',
        token: 'mock',
        team,
        round,
        scores: {
          usoKiro: 5,
          calidad: 5,
          solucion: 5,
          creatividad: 5,
          proceso: 5,
          validacion: 5,
          ...(round === 'final' ? { pitch: 5 } : {}),
        },
      });
    }
    await click('Ranking');
    await expect(page.locator('#Ranking')).toContainText('100 / 100');
    await click('Informes');
    await page.locator('#Informes summary').click();
    await expect(page.locator('#Informes').getByText('¿Cómo validaron?')).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Faltan 1/)).toBeVisible();
    await click('Salir');
    await expect(page.locator('#login [name=usuario]')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(team);
  });
}

test('El panel se recupera de una desconexión y conserva la nota al refrescar', async ({ page }) => {
  let calls = 0;
  await page.clock.install();
  await page.route(endpoint, (route) =>
    ++calls === 1 ? route.abort() : route.fulfill({ json: calls === 2 ? { ok: true, token: 'mock' } : dashboard }),
  );
  await page.goto('/kirothon/staff');
  await page.locator('#mode').click();
  await page.getByLabel('Clave del staff').fill('prueba');
  const enter = page.getByRole('button', { name: 'Entrar', exact: true });
  await enter.click();
  await expect(page.getByRole('alert')).toContainText('conexión');
  await enter.click();
  await page.getByRole('button', { name: 'Jurado' }).click();
  await page.locator('#team').selectOption(team);
  await page.locator('#calidad span').first().click();
  await page.clock.fastForward(31000);
  await expect.poll(() => calls).toBe(4);
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect.poll(() => calls).toBe(5);
  await expect(page.locator('#calidad input').first()).toBeChecked();
});

test('Informe v2 en la planilla y reenvío del equipo', async ({ page }) => {
  const attack = '<img src=x onerror=alert(1)>';
  const report = {
    version: 2,
    engine: 'kiro-cli',
    summary: 'Nube Andina monitorea la humedad del suelo y avisa a los agricultores cuándo regar sus cultivos.',
    strengths: ['Las alertas se ajustan al tipo de cultivo y al municipio.'],
    risks: ['La demo depende de una conexión estable.'],
    repoFacts: {
      commits: 18,
      authors: 3,
      hasReadme: true,
      hasTests: true,
      firstCommit: '2026-12-18',
      lastCommit: '2026-12-19',
    },
    kiro: { hasKiroDir: true, evidence: 'Las especificaciones incluyen escenarios de sequía.' },
    questionsForJudge: ['¿Qué pasa si un sensor deja de enviar datos?'],
    consistency: { runs: 2, unstable: ['proceso'] },
    suggested: {
      solucion: {
        score: 4,
        confidence: 'media',
        why: 'La demo conecta las lecturas con el envío de alertas.',
        evidence: ['src/alertas.ts'],
      },
      proceso: { score: 3, why: 'Hay especificaciones y tareas, pero falta documentar las decisiones.' },
      usoKiro: { score: 4 },
      calidad: { score: 4 },
      creatividad: { score: 4 },
      validacion: { score: 3 },
      pitch: { score: 5 },
    },
  };
  let stale = false;
  await page.route(endpoint, (route) => {
    if (route.request().postDataJSON().op === 'login') return route.fulfill({ json: { ok: true, token: 'mock' } });
    expect(route.request().postDataJSON().op).toBe('dashboard');
    return route.fulfill({
      json: {
        ...dashboard,
        submissions: [{ ...delivery, commit: stale ? 'b'.repeat(40) : commit }],
        reports: [
          {
            team,
            commit,
            report: stale ? { ...report, injection: { detected: true, findings: [attack] } } : report,
          },
        ],
      },
    });
  });
  await page.goto('/kirothon/staff');
  await page.locator('#mode').click();
  await page.locator('#key').fill('prueba');
  await page.locator('#enter').click();
  await page.getByRole('button', { name: 'Jurado' }).click();
  await page.locator('#team').selectOption(team);
  const agent = page.locator('#agent');
  await expect(agent).toContainText(report.summary);
  await expect(agent.getByText('Commit abcd123')).toHaveAttribute('href', repo + '/commit/' + commit);
  await expect(page.locator('#solucion')).toContainText('Agente sugiere 4/5 · confianza media');
  await expect(page.locator('#solucion code')).toHaveText('src/alertas.ts');
  await expect(page.locator('#proceso')).toContainText('sugerencia inestable');
  await expect(page.locator('#agent-total')).toContainText('64 / 85');
  await expect(page.locator('input:checked')).toHaveCount(0);
  await page.screenshot({ path: '/tmp/panel-informe.png', fullPage: true });
  await page.locator('#round').selectOption('final');
  await page.getByRole('button', { name: 'Usar sugerencias del agente' }).click();
  await expect(page.locator('input:checked')).toHaveCount(6);
  await expect(page.locator('#pitch input:checked')).toHaveCount(0);
  await expect(page.locator('#solucion input:checked')).toHaveValue('4');
  await page.locator('#solucion span').first().click();
  stale = true;
  await page.locator('#refresh').click();
  await expect(agent).toContainText('El equipo reenvió: este informe es del commit anterior');
  await expect(agent).toContainText('Posible intento de manipular al evaluador');
  await expect(agent).toContainText(attack);
  await expect(agent.locator('img')).toHaveCount(0);
  await expect(page.locator('#solucion input:checked')).toHaveValue('1');
  await page.locator('#team').selectOption('Café');
  await expect(agent).toContainText('Este equipo no ha entregado.');
});
