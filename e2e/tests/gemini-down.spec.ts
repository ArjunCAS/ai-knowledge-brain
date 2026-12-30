import { APP, APP_WITHOUT_GEMINI, ask, emptyPrivateBrain, expect, signIn, test } from './base';

// Both servers use the same database, so a note saved on one can be finished on the other.
test.use({ baseURL: APP_WITHOUT_GEMINI, expectedErrors: /status of 503/ });
test.beforeEach(emptyPrivateBrain);

test('a note is still saved, and can be finished later', async ({ page }) => {
  test.setTimeout(90_000); // the app tries four times before it gives up
  await signIn(page, APP_WITHOUT_GEMINI);
  await page.goto('/add');
  await page.locator('#text').fill('The boiler service is booked for the third of February.');
  await page.getByRole('button', { name: 'Save note' }).click();
  await page.waitForURL(/\/notes\/\d+/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Not finished yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish now' }).click();
  await expect(page.getByRole('alert')).toContainText('Gemini', { timeout: 30_000 });

  await page.goto(APP + new URL(page.url()).pathname); // Gemini is back
  await page.getByRole('button', { name: 'Finish now' }).click();
  await expect(page.getByRole('heading', { name: 'In short' })).toBeVisible();
  await expect(page.getByText('Not finished yet')).toHaveCount(0);
});

test('asking and searching explain the problem', async ({ page }) => {
  await page.goto('/');
  await ask(page, 'What does error PG-4107 mean?');
  await expect(page.getByRole('alert')).toContainText('Gemini', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Ask again' })).toBeVisible();
  await page.goto('/notes');
  await page.locator('#find').fill('slow website');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Gemini', { timeout: 20_000 });
});
