import {
  answered,
  APP,
  ask,
  claims,
  drawerButton,
  expect,
  mainHeading,
  notesInList,
  SAMPLE_NOTES,
  sources,
  test,
} from './base';

const ERROR_CODE = 'What does error PG-4107 mean?';

test.describe('asking', () => {
  test.beforeEach(({ page }) => page.goto('/'));

  test('home explains itself and lists the sample notes', async ({ page }) => {
    await expect(page).toHaveTitle('Ask | Knowledge Brain');
    await expect(mainHeading(page)).toHaveText('Ask these notes anything');
    await expect(page.locator('.titles a')).toHaveCount(SAMPLE_NOTES);
    await expect(page.locator('nav a')).toHaveText(['Ask', 'Notes']);
  });

  for (const n of [0, 1, 2]) {
    test(`example question ${n + 1} gets a cited answer`, async ({ page }) => {
      await page.locator('.examples button').nth(n).click();
      await answered(page);
      await expect(claims(page).first()).toContainText('1');
      await expect(sources(page).first().locator('mark')).toBeVisible();
    });
  }

  test('a question needs two characters and stops at 500', async ({ page }) => {
    const box = page.getByLabel('Your question');
    const button = page.getByRole('button', { name: 'Ask', exact: true });
    await box.fill(' a ');
    await expect(button).toBeDisabled();
    await box.fill('ab');
    await expect(button).toBeEnabled();
    await box.fill('');
    await box.focus();
    await page.keyboard.insertText('x'.repeat(600));
    expect(await box.inputValue()).toHaveLength(500);
  });

  test('pointing at a claim marks its source, and the other way round', async ({ page }) => {
    await ask(page, ERROR_CODE);
    await answered(page);
    await claims(page).first().hover();
    await expect(sources(page).first()).toHaveClass(/focused/);
    await mainHeading(page).hover();
    await sources(page).first().hover();
    await expect(claims(page).first()).toHaveClass(/focused/);
  });

  test('a source opens its note at the quoted sentence', async ({ page }) => {
    await page.locator('.examples button').nth(1).click();
    await answered(page);
    const quote = (await sources(page).first().locator('mark').first().innerText()).trim();
    await sources(page).first().getByRole('link').click();
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    await expect(page.locator('mark')).toBeInViewport();
    expect((await page.locator('mark').innerText()).trim()).toBe(quote);
  });

  test('the answer is still there after opening a note and going back', async ({ page }) => {
    await ask(page, ERROR_CODE);
    await answered(page);
    const answer = await page.locator('.answer').innerText();
    await sources(page).first().getByRole('link').click();
    await expect(page.locator('article h1')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.answer')).toHaveText(answer, { useInnerText: true });
  });

  test('"How it was answered" opens, lists the passages, and closes', async ({ page }) => {
    await ask(page, ERROR_CODE);
    await answered(page);
    await drawerButton(page).click();
    await expect(page.locator('app-how tr.read')).toHaveCount(5);
    await expect(page.locator('app-how .steps .name')).toHaveCount(4);
    await drawerButton(page).click();
    await expect(page.locator('app-how table')).toHaveCount(0);
  });

  test('Stop cancels a question', async ({ page }) => {
    await page.route('**/api/ask*', () => {}); // never answered
    await ask(page, ERROR_CODE);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(mainHeading(page)).toHaveText('Ask these notes anything');
  });

  test('a second question replaces the first', async ({ page }) => {
    await ask(page, ERROR_CODE);
    await answered(page);
    await ask(page, 'How do refresh tokens work?');
    await expect(mainHeading(page)).toHaveText('How do refresh tokens work?');
    await answered(page);
    await expect(page.locator('.answer')).not.toBeEmpty();
  });

  test('HTML in a question is shown as text and never runs', async ({ page }) => {
    const html = '<img src=x onerror=alert(1)><b>bold</b>';
    await ask(page, html);
    await answered(page);
    await expect(mainHeading(page)).toHaveText(html);
    await expect(page.locator('h1 img, h1 b')).toHaveCount(0);
  });
});

test.describe('when something goes wrong', () => {
  test.use({ expectedErrors: /Failed to load resource/ });

  test('no connection: a clear message, and "Ask again" works', async ({ page }) => {
    await page.goto('/');
    await page.route('**/api/ask*', (route) => route.abort());
    await ask(page, ERROR_CODE);
    await expect(page.getByRole('alert')).toContainText("Can't reach the server");
    await page.unroute('**/api/ask*');
    await page.getByRole('button', { name: 'Ask again' }).click();
    await answered(page);
  });

  test('an answer that is cut off is reported', async ({ page }) => {
    await page.route('**/api/ask*', (route) =>
      route.fulfill({
        contentType: 'text/event-stream',
        body: 'event: text\ndata: {"text":"Half an ans"}\n\n',
      }),
    );
    await page.goto('/');
    await ask(page, ERROR_CODE);
    await expect(page.getByRole('alert')).toContainText('dropped before the answer finished');
  });

  test('the seventh question in a minute is refused politely', async ({ page }) => {
    await page.goto('/');
    for (let n = 1; n <= 6; n++) {
      await ask(page, `Question ${n} about caching`);
      await answered(page);
    }
    await ask(page, 'One too many');
    await expect(page.getByRole('alert')).toContainText('Wait a minute');
  });

  test('notes that fail to load can be tried again', async ({ page }) => {
    await page.route('**/api/items*', (route) => route.fulfill({ status: 500, body: '{}' }));
    await page.goto('/');
    await expect(page.getByText("The notes couldn't be loaded.")).toBeVisible();
    await page.unroute('**/api/items*');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('.titles a')).toHaveCount(SAMPLE_NOTES);
  });

  for (const id of ['999999', '99999999999999999999', 'abc']) {
    test(`/notes/${id} says the note isn't here`, async ({ page }) => {
      await page.goto(`/notes/${id}`);
      await expect(mainHeading(page)).toHaveText("That note isn't here");
      await page.getByRole('link', { name: 'See all notes' }).click();
      await expect(page).toHaveURL(/\/notes$/);
    });
  }
});

test.describe('browsing the notes', () => {
  test.beforeEach(({ page }) => page.goto('/notes'));

  test('the list and the chart show the same notes', async ({ page }) => {
    await expect(notesInList(page)).toHaveCount(SAMPLE_NOTES);
    await expect(page.locator('app-chart g.note')).toHaveCount(SAMPLE_NOTES);
  });

  test('typing filters the list, and clearing the box restores it', async ({ page }) => {
    await page.locator('#find').fill('kafka');
    await expect(notesInList(page)).toHaveCount(2);
    await page.locator('#find').fill('zzzz');
    await expect(notesInList(page)).toHaveCount(0);
    await page.locator('#find').fill('');
    await expect(notesInList(page)).toHaveCount(SAMPLE_NOTES);
  });

  test('a search drops a pin on the chart, and can be cleared', async ({ page }) => {
    await page.locator('#find').fill('database connections run out');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Closest in meaning')).toBeVisible();
    await expect(page.locator('.pin')).toBeVisible();
    expect(await notesInList(page).count()).toBeLessThanOrEqual(8);
    await page.getByRole('button', { name: 'Show all notes' }).click();
    await expect(page.locator('.pin')).toHaveCount(0);
    await expect(notesInList(page)).toHaveCount(SAMPLE_NOTES);
  });

  test('a dot on the chart opens its note', async ({ page }) => {
    await page.locator('app-chart g.note .dot').nth(3).click();
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    await expect(page.locator('article h1')).toBeVisible();
  });

  test('no two labels on the chart overlap', async ({ page }) => {
    await expect(page.locator('app-chart g.note text').first()).toBeVisible();
    const overlaps = await page.locator('app-chart g.note text').evaluateAll((labels) => {
      const boxes = labels.map((label) => ({
        name: label.textContent,
        ...label.getBoundingClientRect().toJSON(),
      }));
      return boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter(
            (b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4,
          )
          .map((b) => `${a.name} / ${b.name}`),
      );
    });
    expect(overlaps).toEqual([]);
  });

  test('a note survives a refresh, and visitors cannot delete it', async ({ page }) => {
    const link = notesInList(page).first().getByRole('link');
    const title = await link.innerText();
    await link.click();
    await expect(page.locator('article h1')).toHaveText(title);
    await page.reload();
    await expect(page.locator('article h1')).toHaveText(title);
    await expect(page.getByText('Delete this note')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });
});

test('owner pages and unknown addresses send a visitor home', async ({ page }) => {
  for (const path of ['/add', '/usage', '/no/such/page']) {
    await page.goto(path);
    await expect(page).toHaveURL(`${APP}/`);
  }
});
