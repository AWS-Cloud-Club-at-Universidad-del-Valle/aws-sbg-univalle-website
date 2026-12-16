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
  ranking: { feria: [row, { ...row, team: 'Café' }], final: [{ ...row, total: 100 }] },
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
      if (body.key !== 'prueba') return route.fulfill({ json: { ok: false, error: 'Clave incorrecta.' } });
      if (body.op === 'score') {
        grades.push(body);
        return route.fulfill({ json: { ok: true } });
      }
      expect(body.op).toBe('dashboard');
      return route.fulfill({ json: dashboard });
    });
    await page.goto('/kirothon/staff');
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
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
    await click('Calificar');
    await page.getByLabel('Nombre del jurado').fill('Lina');
    await page.locator('#team').selectOption(team);
    await expect(page.getByText(/Sugerencia del agente/)).toContainText('Código claro');
    for (const round of ['feria', 'final']) {
      await page.locator('#round').selectOption(round);
      const buttons = page.locator('.choices:visible span').getByText('5', { exact: true });
      await expect(buttons).toHaveCount(round === 'final' ? 6 : 5);
      for (const button of await buttons.all()) await button.click();
      await page.screenshot({ path: '/tmp/' + round + '-' + width + '.png', fullPage: true });
      await click('Guardar');
      await expect(page.locator('#feedback')).toContainText('guardada');
      expect(grades.at(-1)).toEqual({
        action: 'staff',
        op: 'score',
        key: 'prueba',
        team,
        judge: 'Lina',
        round,
        scores: {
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
    await expect(page.locator('.top h3')).toHaveText(['#1 · ' + team, '#1 · Café']);
    await expect(page.locator('#Ranking')).toContainText('100 / 100');
    await click('Informes');
    await page.locator('summary').click();
    await expect(page.getByText('¿Cómo validaron?')).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Faltan 1/)).toBeVisible();
    await click('Salir');
    await expect(key).toBeVisible();
    await expect(page.locator('body')).not.toContainText(team);
  });
}

test('El panel se recupera de una desconexión y conserva la nota al refrescar', async ({ page }) => {
  let calls = 0;
  await page.clock.install();
  await page.route(endpoint, (route) => (++calls === 1 ? route.abort() : route.fulfill({ json: dashboard })));
  await page.goto('/kirothon/staff');
  await page.getByLabel('Clave del staff').fill('prueba');
  const enter = page.getByRole('button', { name: 'Entrar' });
  await enter.click();
  await expect(page.getByRole('alert')).toContainText('conexión');
  await enter.click();
  await page.getByRole('button', { name: 'Calificar' }).click();
  await page.locator('#team').selectOption(team);
  await page.locator('#calidad span').first().click();
  await page.clock.fastForward(31000);
  await expect.poll(() => calls).toBe(3);
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect.poll(() => calls).toBe(4);
  await expect(page.locator('#calidad input').first()).toBeChecked();
});
