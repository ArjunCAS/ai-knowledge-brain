import { answered, ask, expect, settled, test } from './base';

for (const [width, height] of [
  [1440, 860],
  [1024, 768],
  [2200, 1200],
  [390, 844],
]) {
  test(`the words on the map stay in their own cells at ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');

    /** Text that is cut off, or that lies on top of the text of another cell. */
    const problems = () =>
      page.locator('app-map .label').evaluateAll((labels) => {
        const texts = labels.map((label) => {
          const range = document.createRange();
          range.selectNodeContents(label);
          const { left, right, top, bottom } = range.getBoundingClientRect();
          const cutOff =
            label.scrollHeight > label.clientHeight + 1 ||
            label.scrollWidth > label.clientWidth + 1;
          return { name: label.textContent!.trim(), left, right, top, bottom, cutOff };
        });
        const overlap = (a: (typeof texts)[0], b: (typeof texts)[0]) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
        return texts.flatMap((a, i) => [
          ...(a.cutOff ? [`cut off: ${a.name}`] : []),
          ...texts
            .slice(i + 1)
            .filter((b) => overlap(a, b))
            .map((b) => `${a.name} / ${b.name}`),
        ]);
      });

    await settled(page);
    expect.soft(await problems(), 'all notes').toEqual([]);
    const withTitle = page.locator('app-map .label:not(.only-icon)');
    expect.soft(await withTitle.count(), 'cells that show their title').toBeGreaterThan(29);
    await ask(page, 'How do I roll back a bad release?');
    await answered(page);
    await settled(page);
    expect.soft(await problems(), 'an answer').toEqual([]);
    await page.locator('app-how button').nth(1).click();
    await settled(page);
    expect.soft(await problems(), 'the shortlist').toEqual([]);
  });
}
