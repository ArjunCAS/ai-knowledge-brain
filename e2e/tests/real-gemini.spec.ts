import type { Page } from '@playwright/test';
import {
  answered,
  ask,
  claims,
  expect,
  markedSentence,
  notesInList,
  noteTitle,
  quotes,
  test,
} from './base';

/** Every claim must open its note at a sentence that is really there. */
async function expectRealQuotes(page: Page) {
  await expect(claims(page).first()).toBeVisible();
  for (const claim of await claims(page).all()) {
    const id = (await claim.getAttribute('href'))!.split('note=')[1];
    const note = await (await page.request.get(`/api/items/${id}`)).json();
    await claim.click();
    await expect(noteTitle(page)).toHaveText(note.title);
    await expect(markedSentence(page)).toBeInViewport();
    expect(note.content).toContain(await markedSentence(page).textContent());
  }
}

test('an answer from several notes quotes them exactly', async ({ page }) => {
  await page.goto('/');
  await ask(page, 'How do I roll back a bad release?');
  await answered(page);
  expect(await quotes(page).count()).toBeGreaterThan(1);
  await expectRealQuotes(page);
});

test('an exact error code finds the right note', async ({ page }) => {
  await page.goto('/');
  await ask(page, 'What does PG-4107 mean?');
  await answered(page);
  await expect(page.locator('app-map .label.quoted').first()).toContainText(
    'Payment gateway error codes',
  );
  await expectRealQuotes(page);
});

test('a question the notes cannot answer is refused honestly', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Which hotel should I book in Coonoor?' }).click();
  await answered(page);
  await expect(page.locator('.answer')).toContainText("couldn't find that in your notes");
  await expect(claims(page)).toHaveCount(0);
  await expect(page.getByText('The notes it read are lit up')).toBeVisible();
});

test('search finds notes that share no words with it', async ({ page }) => {
  await page.goto('/notes');
  await page.locator('#find').fill('keeping people logged in safely');
  await page.keyboard.press('Enter');
  await expect(page.getByText('closest in meaning')).toBeVisible({ timeout: 20_000 });
  const titles = await notesInList(page).locator('b').allInnerTexts();
  expect(titles.slice(0, 3).join()).toMatch(/JWT|OAuth/);
});
