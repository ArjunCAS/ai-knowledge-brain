import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  answered,
  claims,
  drawerButton,
  emptyPrivateBrain,
  expect,
  notesInList,
  signIn,
  sources,
  test,
} from './base';

test.beforeEach(emptyPrivateBrain);

/** axe checks the page against the WCAG 2.2 AA rules a program can check. */
async function expectAccessible(page: Page, where: string) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const problems = violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target).join()}`);
  expect.soft(problems, where).toEqual([]);
}

test('axe finds nothing on the visitor pages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.titles a').first()).toBeVisible();
  await expectAccessible(page, 'home');
  await page.locator('.examples button').nth(1).click();
  await answered(page);
  await expectAccessible(page, 'an answer');
  await drawerButton(page).click();
  await expectAccessible(page, 'the open drawer');
  await page.goto('/notes');
  await expect(notesInList(page).first()).toBeVisible();
  await expectAccessible(page, 'notes');
  await notesInList(page).first().click();
  await expect(page.locator('article h1')).toBeVisible();
  await expectAccessible(page, 'one note');
});

test('axe finds nothing on the owner pages', async ({ page }) => {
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

test('asking and reading the sources works with only the keyboard', async ({ page }) => {
  await page.goto('/');
  await page.locator('.examples button').nth(1).focus();
  await page.keyboard.press('Enter');
  await answered(page);
  await claims(page).first().focus();
  await page.keyboard.press('Enter');
  await expect(sources(page).first()).toHaveClass(/focused/);
});

test('the drawer can be opened and scrolled with only the keyboard', async ({ page }) => {
  await page.goto('/');
  await page.locator('.examples button').nth(1).click();
  await answered(page);
  await drawerButton(page).focus();
  await page.keyboard.press('Space');
  const panel = page.getByRole('region', { name: 'How it was answered' });
  await expect(panel).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(panel).toBeFocused();
  await page.keyboard.press('End');
  await expect.poll(() => panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
});

test('each page has one main heading and its own title', async ({ page }) => {
  const titles = new Set<string>();
  for (const path of ['/', '/notes']) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    titles.add(await page.title());
  }
  await notesInList(page).first().click();
  await expect(page).toHaveTitle(/ \| Knowledge Brain$/);
  await expect(page.locator('article h1')).toBeVisible();
  titles.add(await page.title());
  expect(titles.size).toBe(3);
});
