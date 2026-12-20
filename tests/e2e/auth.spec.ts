import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, email: string, password = 'haslo123') {
  await page.goto('/login');
  await page.getByPlaceholder('twoj@email.pl').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: /zaloguj się/i }).click();
}

test('anonymous visitors are sent to the public portal', async ({ page }) => {
  await page.goto('/team');
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole('link', { name: /zaloguj się/i }).first()).toBeVisible();
});

test('shows an error for wrong credentials', async ({ page }) => {
  await login(page, 'kierownik@volley.pl', 'zle-haslo');
  await expect(page.getByText(/nieprawidłowy login/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('manager logs in and sees the roster; without a session pages redirect', async ({ page }) => {
  await login(page, 'kierownik@volley.pl');
  await expect(page).toHaveURL(/\/$/);

  await page.goto('/team');
  await expect(page.getByText('Jan Kowalski').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('Piotr Zieliński').filter({ visible: true }).first()).toBeVisible();

  // Sesja jest w ciasteczku httpOnly — po jego usunięciu wracamy do portalu
  await page.context().clearCookies();
  await page.goto('/team');
  await expect(page).toHaveURL(/\/portal$/);
});

test('a new player joins the club with an invite code', async ({ page }, testInfo) => {
  const email = `e2e-${testInfo.project.name}@volley.pl`;

  await page.goto('/register');
  await page.getByPlaceholder('Wpisz kod otrzymany od trenera lub kierownika').fill('DEMO-CLUB-CODE');
  await page.getByPlaceholder('Jan Kowalski').fill('Gracz Testowy');
  await page.getByPlaceholder('twoj@email.pl').fill(email);
  await page.getByPlaceholder('Minimum 6 znaków').fill('testowe123');
  await page.getByRole('button', { name: /dołącz|utwórz|zarejestruj/i }).last().click();

  await expect(page).toHaveURL(/\/$/);
  await page.goto('/team');
  await expect(page.getByText('Gracz Testowy').filter({ visible: true }).first()).toBeVisible();
});
