import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Logowanie przez API - szybciej niż przez formularz; ciasteczko trafia do kontekstu przeglądarki
  const res = await page.request.post('/api/auth/login', {
    data: { email: 'zawodnik@volley.pl', password: 'haslo123' },
  });
  expect(res.ok()).toBeTruthy();
});

const pages = [
  { path: '/', name: 'dashboard' },
  { path: '/events', name: 'schedule' },
  { path: '/rozgrywki', name: 'competitions' },
  { path: '/taktyka', name: 'tactics' },
  { path: '/trening', name: 'training planner' },
  { path: '/team', name: 'roster' },
  { path: '/fees', name: 'fees' },
  { path: '/galeria', name: 'gallery' },
  { path: '/pomoc', name: 'help' },
];

for (const { path, name } of pages) {
  test(`${name} page renders for a logged-in player without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    const response = await page.goto(path);
    expect(response?.status()).toBeLessThan(400);
    await expect(page).toHaveURL(new RegExp(`${path === '/' ? '/$' : path}`));
    await page.waitForLoadState('networkidle');

    expect(errors).toEqual([]);
  });
}

test('players cannot open the club admin panel API', async ({ page }) => {
  const res = await page.request.put('/api/admin/permissions', {
    data: { userId: 'usr_zawodnik_2', role: 'KIEROWNIK' },
  });
  expect(res.status()).toBe(403);
});

test('a newcomer finds the help page through the menu', async ({ page, isMobile }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Do zrobienia' })).toBeVisible();

  const more = page.getByRole('button', { name: 'Więcej' }).filter({ visible: true });
  if (isMobile) await more.click();
  else await more.hover();
  // Skrót „Pomoc” jest też na pulpicie, więc szukamy tylko w otwartym menu
  const menu = isMobile ? page.getByRole('dialog', { name: 'Więcej' }) : page.getByRole('navigation', { name: 'Główne menu' });
  await menu.getByRole('link', { name: /^Pomoc/ }).click();

  await expect(page).toHaveURL(/\/pomoc$/);
  await expect(page.getByRole('heading', { name: 'Co robić po kolei jako zawodnik' })).toBeVisible();
});
