import type { Page } from '@playwright/test';
import {
  animationsDone,
  answered,
  cells,
  claims,
  emptyPrivateBrain,
  expect,
  mainHeading,
  markedSentence,
  notesInList,
  noteTitle,
  save,
  signIn,
  test,
} from './base';

async function expectNoSidewaysScroll(page: Page, where: string) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect.soft(extra, `sideways scroll on ${where}`).toBeLessThanOrEqual(0);
}

test('no page scrolls sideways, even with very long words', async ({ page }) => {
  await emptyPrivateBrain();
  await signIn(page);
  const id = await save(
    page,
    `A ${'long'.repeat(40)} word and https://example.com/${'path/'.repeat(30)}`,
  );
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/notes', `/notes?note=${id}`, '/add', '/usage']) {
      await page.goto(path);
      await expect(mainHeading(page)).toBeAttached();
      await expectNoSidewaysScroll(page, `${path} at ${width}`);
    }
  }
});

test('asking works by touch, and a claim opens its note', async ({ page }) => {
  await page.goto('/');
  await page.locator('.examples button').nth(1).tap();
  await answered(page);
  await claims(page).first().tap();
  await expect(markedSentence(page)).toBeInViewport();
  await expectNoSidewaysScroll(page, 'the open note');
  await page.getByRole('button', { name: 'Back to the map' }).tap();
  await expect(page.locator('app-reader')).toHaveCount(0);
  await page.locator('app-how button').nth(1).tap();
  await expect(page.locator('app-map small').first()).toBeAttached();
});

test('finding and opening a note works by touch', async ({ page }) => {
  await page.goto('/notes');
  await page.locator('#find').fill('kafka');
  await notesInList(page).first().tap();
  await expect(noteTitle(page)).toContainText('Kafka');
});

test('the sign-in box fits, and the question box stays in view', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Your question')).toBeInViewport();
  await page.getByRole('button', { name: 'Sign in' }).tap();
  await expect(page.getByRole('dialog')).toBeInViewport({ ratio: 1 });
});

test('everything you tap is at least 24 pixels tall', async ({ page }) => {
  /** Probes 11px above and below the middle, so an enlarged tap area around a link counts too. */
  const tooSmall = () =>
    page.locator(':is(a, button):not([inert] *):visible').evaluateAll((targets) =>
      targets
        .filter((target) => {
          target.scrollIntoView({ block: 'center' });
          const line = target.getClientRects()[0];
          const x = line.left + line.width / 2;
          const y = line.top + line.height / 2;
          return [-11, 11].some((d) => !target.contains(document.elementFromPoint(x, y + d)));
        })
        .map((target) => target.textContent!.trim()),
    );

  await page.goto('/');
  await expect(cells(page).first()).toBeVisible();
  expect.soft(await tooSmall(), 'home').toEqual([]);
  await page.locator('.examples button').nth(1).tap();
  await answered(page);
  expect.soft(await tooSmall(), 'an answer').toEqual([]);
  await page.goto('/notes');
  await expect(notesInList(page).first()).toBeVisible();
  expect.soft(await tooSmall(), 'notes').toEqual([]);
  await notesInList(page).first().tap();
  await expect(noteTitle(page)).toBeVisible();
  await animationsDone(page);
  expect.soft(await tooSmall(), 'one note').toEqual([]);
});
