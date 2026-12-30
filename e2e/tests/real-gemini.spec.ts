import type { Page } from '@playwright/test';
import { answered, ask, claims, expect, notesInList, sources, test } from './base';

/** Every highlighted sentence must be real text from the note it links to. */
async function expectRealQuotes(page: Page) {
  await expect(claims(page).first()).toBeVisible();
  for (const source of await sources(page).all()) {
    const link = await source.getByRole('link').getAttribute('href');
    const note = await (await page.request.get(`/api/items/${link!.split('/').pop()}`)).json();
    for (const quote of await source.locator('mark').allTextContents()) {
      expect(note.content).toContain(quote);
    }
  }
}

test('an answer from several notes quotes them exactly', async ({ page }) => {
  await page.goto('/');
  await ask(page, 'How do I roll back a bad release?');
  await answered(page);
  expect(await sources(page).count()).toBeGreaterThan(1);
  await expectRealQuotes(page);
});

test('an exact error code finds the right note', async ({ page }) => {
  await page.goto('/');
  await ask(page, 'What does PG-4107 mean?');
  await answered(page);
  await expect(sources(page).first().getByRole('link')).toHaveText('Payment gateway error codes');
  await expectRealQuotes(page);
});

test('a question the notes cannot answer is refused honestly', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Which hotel should I book in Coonoor?' }).click();
  await answered(page);
  await expect(page.locator('.answer')).toContainText("couldn't find that in your notes");
  await expect(claims(page)).toHaveCount(0);
});

test('search finds notes that share no words with it', async ({ page }) => {
  await page.goto('/notes');
  await page.locator('#find').fill('keeping people logged in safely');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Closest in meaning')).toBeVisible({ timeout: 20_000 });
  const titles = await notesInList(page).getByRole('link').allInnerTexts();
  expect(titles.slice(0, 3).join()).toMatch(/JWT|OAuth/);
});
