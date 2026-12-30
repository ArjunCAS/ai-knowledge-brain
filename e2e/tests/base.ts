import { test as playwright, expect, request, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export const APP = 'http://127.0.0.1:8001';
export const APP_WITHOUT_GEMINI = 'http://127.0.0.1:8002';
export const PASSCODE = 'open sesame';
export const SAMPLE_NOTES = 34;

/** The limits count per address, so a new address is a new visitor. */
export const newVisitor = () => ({ 'X-Forwarded-For': `visitor-${randomUUID()}` });

/** Every test is a new visitor, and fails if the browser console shows an error it didn't expect. */
export const test = playwright.extend<{ expectedErrors: RegExp | null }>({
  expectedErrors: [null, { option: true }],
  page: async ({ page, expectedErrors }, use) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (!['error', 'warning'].includes(message.type())) return;
      const line = `${message.text()} ${message.location().url}`;
      if (!expectedErrors?.test(line)) errors.push(line);
    });
    page.on('pageerror', (error) => errors.push(`page error: ${error.message}`));
    page.on('dialog', (dialog) => {
      errors.push(`a script opened a dialog: ${dialog.message()}`);
      void dialog.dismiss();
    });
    await page.context().setExtraHTTPHeaders(newVisitor());
    await use(page);
    expect(errors, 'errors in the browser console').toEqual([]);
  },
});
export { expect };

/** Delete every private note, so a test never sees what another one saved. */
export async function emptyPrivateBrain() {
  const owner = await request.newContext({ baseURL: APP, extraHTTPHeaders: newVisitor() });
  await owner.post('/api/session', { data: { passcode: PASSCODE } });
  const notes: { id: number }[] = await (await owner.get('/api/items?space=private')).json();
  for (const note of notes) await owner.delete(`/api/items/${note.id}`);
  await owner.dispose();
}

export async function signIn(page: Page, app = APP) {
  await page.goto(app);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Passcode').fill(PASSCODE);
  await page.getByRole('dialog').getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

/** Save a note through the form. Returns its number. */
export async function save(page: Page, text: string, title = '') {
  await page.goto('/add');
  await page.locator('#text').fill(text);
  if (title) await page.locator('#title').fill(title);
  await page.getByRole('button', { name: /^Save (note|page)$/ }).click();
  const link = page.getByRole('status').getByRole('link').first();
  await expect(link).toBeVisible({ timeout: 30_000 });
  return Number((await link.getAttribute('href'))!.split('note=')[1]);
}

export async function ask(page: Page, question: string) {
  await page.getByLabel('Your question').fill(question);
  await page.getByLabel('Your question').press('Enter');
}

/** "How it got there" appears when the answer is complete. */
export const answered = (page: Page) =>
  expect(page.locator('app-how')).toBeVisible({ timeout: 40_000 });

export const mainHeading = (page: Page) => page.locator('main h1');
export const claims = (page: Page) => page.locator('.claim');
export const notesInList = (page: Page) => page.locator('app-notes .list li');

// The map: one cell per note, and the sentence it was quoted for.
export const cells = (page: Page) => page.locator('app-map path');
export const quotes = (page: Page) => page.locator('app-map q');

// The open note.
export const noteTitle = (page: Page) => page.locator('app-reader h2').first();
export const markedSentence = (page: Page) => page.locator('app-reader mark.main');

/** Wait until an opening note has unfolded. */
export const animationsDone = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));

/** Wait until the cells stop moving. */
export async function settled(page: Page) {
  await expect(cells(page).first()).toBeVisible();
  await page.evaluate(async () => {
    const shapes = () =>
      [...document.querySelectorAll('app-map path')].map((path) => path.getAttribute('d')).join();
    let before: string;
    do {
      before = shapes();
      await new Promise((done) => setTimeout(done, 500)); // the words get their final size last
    } while (before !== shapes());
  });
}

/** Click the middle of a cell, as a person would. Its text lets the click through to the shape. */
export async function clickCell(page: Page, title: string) {
  await settled(page);
  const label = page.locator('app-map .label').filter({ hasText: title });
  await label.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const box = (await label.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
