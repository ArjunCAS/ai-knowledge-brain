import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  animationsDone,
  answered,
  cells,
  claims,
  emptyPrivateBrain,
  expect,
  markedSentence,
  notesInList,
  noteTitle,
  signIn,
  test,
} from './base';

test.beforeEach(emptyPrivateBrain);

/** axe checks the page against the WCAG 2.2 AA rules a program can check. */
async function expectAccessible(page: Page, where: string) {
  await animationsDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const problems = violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target).join()}`);
  expect.soft(problems, where).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`axe finds nothing on the visitor pages, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expect(cells(page).first()).toBeVisible();
    await expectAccessible(page, 'home');
    await page.locator('.examples button').nth(1).click();
    await answered(page);
    await expectAccessible(page, 'an answer');
    await claims(page).first().click();
    await expect(noteTitle(page)).toBeVisible();
    await expectAccessible(page, 'a note beside an answer');
    await page.goto('/notes');
    await expect(notesInList(page).first()).toBeVisible();
    await expectAccessible(page, 'notes');
    await page.getByRole('button', { name: 'Security' }).click();
    await expectAccessible(page, 'one subject');
  });

  test(`axe finds nothing on the owner pages, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expectAccessible(page, 'the sign-in box');
    await signIn(page);
    await expectAccessible(page, 'signed in');
    for (const path of ['/add', '/usage']) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await expectAccessible(page, path);
    }
  });
}

test('asking and reading the note behind a claim works with only the keyboard', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('.examples button').nth(1).focus();
  await page.keyboard.press('Enter');
  await answered(page);
  await claims(page).first().focus();
  await page.keyboard.press('Enter');
  await expect(markedSentence(page)).toBeInViewport();
  await expect(page.locator('app-reader article')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('app-reader')).toHaveCount(0);
  await expect(claims(page).first()).toBeFocused();
});

test('"/" goes to the question box, but not while typing', async ({ page }) => {
  await page.goto('/');
  const box = page.getByLabel('Your question');
  await expect(box).toBeVisible();
  await page.keyboard.press('/');
  await expect(box).toBeFocused();
  await page.keyboard.type('1/2');
  await expect(box).toHaveValue('1/2');
});

test('without motion, notes open and close at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/notes');
  await notesInList(page).first().getByRole('link').click();
  await expect(noteTitle(page)).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('app-reader')).toHaveCount(0);
});

test('each page has one main heading and its own title', async ({ page }) => {
  const titles = new Set<string>();
  for (const path of ['/', '/notes']) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    titles.add(await page.title());
  }
  await notesInList(page).first().getByRole('link').click();
  await expect(noteTitle(page)).toBeVisible();
  await expect(page).toHaveTitle(`${await noteTitle(page).innerText()} | Knowledge Brain`);
  await expect(page.locator('h1')).toHaveCount(1);
  titles.add(await page.title());
  expect(titles.size).toBe(3);
  await page.keyboard.press('Escape');
  await expect(page).toHaveTitle('Notes | Knowledge Brain');
});
