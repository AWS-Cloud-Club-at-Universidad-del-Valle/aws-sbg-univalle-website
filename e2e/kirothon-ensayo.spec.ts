import { expect, test } from '@playwright/test';

if (process.env.KIROTHON_ENSAYO === '1') {
  test('Inscripción, entrega real y final con usuarios y selección automática', async ({ page }) => {
    const team = 'Nube Andina';
    const email = 'ana@example.org';
    const repo = 'https://github.com/octocat/Hello-World';
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await page.goto('/kirothon');
    await page.getByLabel('Ya me uní al evento en Meetup').check();
    await page.getByLabel('Nombre del equipo').fill(team);
    const member = page.getByRole('group', { name: /^Integrante 1/ });
    await member.getByLabel('Nombre completo').fill('Ana Torres');
    await member.getByLabel('Correo').fill(email);
    await page.getByLabel(/todos los integrantes/).check();
    await page.getByLabel(/Autorizo a AWS SBG Univalle/).check();
    await click('Inscribir equipo');
    await expect(page.getByText(`¡El equipo «${team}» quedó inscrito!`)).toBeVisible();

    const form = page.locator('#entrega');
    await form.getByLabel('Nombre que usó').fill(team);
    await form.getByLabel('Correo del líder').fill(email);
    await form.getByLabel('Link del repositorio').fill(repo);
    const response = page.waitForResponse(
      (r) => r.url() === 'http://localhost:8787/' && r.request().method() === 'POST',
    );
    await form.getByRole('button').click();
    const result = await (await response).json();
    expect(result).toMatchObject({ ok: true, repo, commit: expect.stringMatching(/^[a-f0-9]{40}$/) });
    const short = result.commit.slice(0, 7);
    await expect(form.locator('code')).toHaveText(short);

    const post = async (body: object) => {
      const response = await page.request.post('http://localhost:8787/', { data: body });
      const json = await response.json();
      expect(json.ok, json.error).toBe(true);
      return json;
    };
    await page.goto('/kirothon/staff');
    await click('Entrar con llave maestra');
    const config = (await import('../playwright.ensayo.config')).default;
    const key = Array.isArray(config.webServer) ? config.webServer[0].env!.STAFF_KEY : '';
    await page.locator('#key').fill(key);
    await click('Entrar');
    await expect(page.getByText('Commit ' + short)).toBeVisible();
    await click('Usuarios');
    const create = async (rol: string) => {
      await page.locator('#account [name=usuario]').fill(rol);
      await page.locator('#account [name=nombre]').fill(rol);
      await page.locator('#account select').selectOption(rol);
      if (rol === 'staff') await page.locator('[value=entregas]').check();
      await click('Crear usuario');
      await expect(page.locator('#once')).toBeVisible();
      const pass = await page.locator('#once').innerText();
      await click('Cerrar');
      await expect(page.locator('#users')).toContainText(rol);
      return pass;
    };
    const judge = await create('jurado');
    const staff = await create('staff');
    for (let i = 0; i < 6; i++) {
      const name = i ? 'Grupo ' + i : team;
      if (i) {
        const email = 'lider' + i + '@example.org';
        await post({ team: name, meetup: true, consent: true, members: [{ name: 'Ana Torres', email }] });
        await post({ action: 'submit', team: name, leaderEmail: email, repo });
      }
      const suggested = Object.fromEntries(
        ['solucion', 'usoKiro', 'proceso', 'calidad', 'creatividad', 'validacion'].map((k) => [
          k,
          { score: i === 5 ? 2 : 5 },
        ]),
      );
      await post({ action: 'staff', key, op: 'report', team: name, commit: result.commit, report: { suggested } });
    }
    await click('Actualizar');
    await click('Finalistas');
    await expect(page.locator('#top article')).toHaveCount(5);
    await page.locator('[name=sale]').selectOption('Grupo 4');
    await click('Cambiar finalista');
    await expect(page.locator('#top')).toContainText('Grupo 5 · 34 / 85 · admin');
    const login = async (usuario: string, password: string) => {
      await click('Salir');
      await page.locator('#login [name=usuario]').fill(usuario);
      await page.locator('#login [name=password]').fill(password);
      await click('Entrar');
    };
    await login('staff', staff);
    await expect(page.locator('nav button:visible')).toHaveText(['Entregas']);
    await login('jurado', judge);
    await expect(page.locator('nav button:visible')).toHaveText(['Finalistas', 'Jurado']);
    await click('Jurado');
    await expect(page.locator('#team option')).toHaveCount(6);
    await expect(page.locator('#team')).not.toContainText('Grupo 4');
    await page.locator('#team').selectOption(team);
    await click('Usar sugerencias del agente');
    await page.locator('#pitch span').last().click();
    await expect(page.locator('#preview')).toContainText('100 / 100');
    await click('Guardar');
    await expect(page.locator('#feedback')).toContainText('guardada');
    expect((await post({ action: 'staff', op: 'dashboard', key })).ranking.final[0].total).toBe(100);
  });
}
