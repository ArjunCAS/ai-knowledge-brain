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
  await page.waitForURL(/\/notes\/\d+/);
  return Number(page.url().split('/').pop());
}

export async function ask(page: Page, question: string) {
  await page.getByLabel('Your question').fill(question);
  await page.getByLabel('Your question').press('Enter');
}

/** The drawer's button appears when the answer is complete. */
export const drawerButton = (page: Page) =>
  page.getByRole('button', { name: 'How it was answered' });
export const answered = (page: Page) => expect(drawerButton(page)).toBeVisible({ timeout: 40_000 });

export const claims = (page: Page) => page.locator('.claim');
export const sources = (page: Page) => page.locator('aside article');
export const notesInList = (page: Page) => page.locator('app-notes section li');
export const mainHeading = (page: Page) => page.getByRole('heading', { level: 1 });
