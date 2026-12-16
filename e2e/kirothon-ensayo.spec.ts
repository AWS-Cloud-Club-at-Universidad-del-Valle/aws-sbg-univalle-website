import { expect, test } from '@playwright/test';

if (process.env.KIROTHON_ENSAYO === '1') {
  test('Inscripción, entrega real y ranking de feria', async ({ page }) => {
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
    const response = page.waitForResponse(r => r.url() === 'http://localhost:8787/' && r.request().method() === 'POST');
    await form.getByRole('button').click();
    const result = await (await response).json();
    expect(result).toMatchObject({ ok: true, repo, commit: expect.stringMatching(/^[a-f0-9]{40}$/) });
    const short = result.commit.slice(0, 7);
    await expect(form.locator('code')).toHaveText(short);

    await page.goto('/kirothon/staff');
    await page.getByLabel('Clave del staff').fill('ensayo-local');
    await click('Entrar');
    await expect(page.getByRole('link')).toHaveAttribute('href', repo);
    await expect(page.getByText('Commit ' + short)).toBeVisible();
    await click('Calificar');
    await page.getByLabel('Nombre del jurado').fill('Lina');
    await page.locator('#team').selectOption(team);
    await page.locator('#round').selectOption('feria');
    const grades = page.locator('.choices:visible span').getByText('5', { exact: true });
    await expect(grades).toHaveCount(5);
    for (const grade of await grades.all()) await grade.click();
    await click('Guardar');
    await expect(page.locator('#feedback')).toContainText('guardada');
    await click('Ranking');
    await expect(page.locator('.top h3')).toHaveText('#1 · ' + team);
    await expect(page.locator('#Ranking')).toContainText('85 / 85');
  });
}
