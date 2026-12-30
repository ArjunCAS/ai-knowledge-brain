import {
  answered,
  APP,
  ask,
  cells,
  claims,
  clickCell,
  expect,
  mainHeading,
  markedSentence,
  notesInList,
  noteTitle,
  quotes,
  SAMPLE_NOTES,
  test,
} from './base';

const ERROR_CODE = 'What does error PG-4107 mean?';

test.describe('asking', () => {
  test.beforeEach(({ page }) => page.goto('/'));

  test('home explains itself and shows the sample notes', async ({ page }) => {
    await expect(page).toHaveTitle('Ask | Knowledge Brain');
    await expect(mainHeading(page)).toHaveText('Answers you can check');
    await expect(cells(page)).toHaveCount(SAMPLE_NOTES);
    await expect(page.locator('nav a')).toHaveText(['Ask', 'Notes']);
  });

  for (const n of [0, 1, 2]) {
    test(`example question ${n + 1} gets an answer with quotes`, async ({ page }) => {
      await page.locator('.examples button').nth(n).click();
      await answered(page);
      await expect(claims(page).first().locator('sup').first()).toHaveText('1');
      await expect(quotes(page).first()).toBeVisible();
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

  test('typing a question lights up the notes that share its words', async ({ page }) => {
    await page.getByLabel('Your question').fill('kafka');
    await expect(page.locator('app-map path:not(.dim)')).toHaveCount(2);
    await page.getByLabel('Your question').fill('');
    await expect(page.locator('app-map path.dim')).toHaveCount(0);
  });

  test('pointing at a claim brings out its note', async ({ page }) => {
    await page.locator('.examples button').nth(1).click();
    await answered(page);
    const number = await claims(page).first().locator('sup').first().innerText();
    await claims(page).first().hover();
    const pointedAt = page.locator('app-map .label.quoted');
    await expect(pointedAt.first().locator('i')).toHaveText(number);
    await expect(page.locator('app-map .label.aside').first()).toBeAttached();
    await page.locator('.brand').hover();
    await expect(page.locator('app-map .label.aside')).toHaveCount(0);
  });

  test('a claim opens its note at the quoted sentence', async ({ page }) => {
    await page.locator('.examples button').nth(1).click();
    await answered(page);
    await claims(page).first().hover();
    const quote = await page.locator('app-map .label.quoted q').first().textContent();
    await claims(page).first().click();
    await expect(page).toHaveURL(/\/\?note=\d+$/);
    await expect(markedSentence(page)).toHaveText(quote!);
    await expect(markedSentence(page)).toBeInViewport();
  });

  test('the answer stays beside an open note, and Back closes the note', async ({ page }) => {
    await ask(page, ERROR_CODE);
    await answered(page);
    const answer = (await page.locator('.answer').textContent())!;
    await claims(page).first().click();
    await expect(noteTitle(page)).toBeVisible();
    await expect(page.locator('.answer')).toHaveText(answer);
    await page.goBack();
    await expect(page.locator('app-reader')).toHaveCount(0);
    await expect(page.locator('.answer')).toHaveText(answer);
  });

  test('"How it got there" shows each step on the map', async ({ page }) => {
    await ask(page, ERROR_CODE);
    await answered(page);
    const step = (name: string) => page.locator('app-how').getByRole('button', { name });
    const lit = page.locator('app-map path:not(.dim)');
    await expect(step('quoted')).toHaveAttribute('aria-pressed', 'true');
    await step('compared').click();
    await expect(lit).toHaveCount(SAMPLE_NOTES);
    for (const name of ['shortlisted', 'read']) {
      await step(name).click();
      await expect(lit).toHaveCount(Number(await step(name).locator('b').innerText()));
    }
    await step('shortlisted').click();
    await expect(page.locator('app-map small').first()).toContainText(/by (meaning|words)/);
  });

  test('Stop cancels a question and gives it back', async ({ page }) => {
    await page.route('**/api/ask*', () => {}); // never answered
    await ask(page, ERROR_CODE);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(mainHeading(page)).toHaveText('Answers you can check');
    await expect(page.getByLabel('Your question')).toHaveValue(ERROR_CODE);
  });

  test('an earlier question comes back without asking again', async ({ page }) => {
    await ask(page, ERROR_CODE);
    await answered(page);
    const answer = (await page.locator('.answer').textContent())!;
    await ask(page, 'How do refresh tokens work?');
    await expect(mainHeading(page)).toHaveText('How do refresh tokens work?');
    await answered(page);
    await expect(page.locator('.answer')).not.toBeEmpty();
    await page.route('**/api/ask*', (route) => route.abort());
    await page.getByRole('button', { name: ERROR_CODE }).click();
    await expect(page.locator('.answer')).toHaveText(answer);
    await page.getByRole('button', { name: 'Ask something else' }).click();
    await expect(page.getByLabel('Your question')).toBeFocused();
    await expect(page.locator('.past li')).toHaveCount(2);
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
      await expect(mainHeading(page)).toHaveText(`Question ${n} about caching`);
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
    await expect(cells(page)).toHaveCount(SAMPLE_NOTES);
  });

  for (const id of ['999999', '99999999999999999999', 'abc']) {
    test(`the address of note ${id} says it isn't here`, async ({ page }) => {
      await page.goto(`/notes?note=${id}`);
      await expect(noteTitle(page)).toHaveText("That note isn't here");
      await page.getByRole('link', { name: 'See all notes' }).click();
      await expect(page).toHaveURL(/\/notes$/);
      await expect(page.locator('app-reader')).toHaveCount(0);
    });
  }
});

test.describe('browsing the notes', () => {
  test.beforeEach(({ page }) => page.goto('/notes'));

  test('the list and the map show the same notes', async ({ page }) => {
    await expect(notesInList(page)).toHaveCount(SAMPLE_NOTES);
    await expect(cells(page)).toHaveCount(SAMPLE_NOTES);
  });

  test('typing filters the list and the map, and clearing restores them', async ({ page }) => {
    const lit = page.locator('app-map path:not(.dim)');
    await page.locator('#find').fill('kafka');
    await expect(notesInList(page)).toHaveCount(2);
    await expect(lit).toHaveCount(2);
    await page.locator('#find').fill('zzzz');
    await expect(notesInList(page)).toHaveCount(0);
    await page.locator('#find').fill('');
    await expect(notesInList(page)).toHaveCount(SAMPLE_NOTES);
    await expect(lit).toHaveCount(SAMPLE_NOTES);
  });

  test('a search by meaning opens the passage it found, and can be cleared', async ({ page }) => {
    await page.locator('#find').fill('database connections run out');
    await page.keyboard.press('Enter');
    await expect(page.getByText('closest in meaning')).toBeVisible();
    const found = await notesInList(page).count();
    expect(found).toBeLessThanOrEqual(8);
    await expect(page.locator('app-map path:not(.dim)')).toHaveCount(found);
    await notesInList(page).first().click();
    await expect(markedSentence(page)).toBeInViewport();
    await page.getByRole('button', { name: 'Back to the map' }).click();
    await page.getByRole('button', { name: 'Show all notes' }).click();
    await expect(notesInList(page)).toHaveCount(SAMPLE_NOTES);
  });

  test('a subject shows only its notes, also from the Ask page', async ({ page }) => {
    await page.goto('/');
    const subject = page.getByRole('button', { name: 'Databases' });
    await subject.click();
    await expect(page).toHaveURL(/\/notes$/);
    await expect(subject).toHaveAttribute('aria-pressed', 'true');
    const count = await notesInList(page).count();
    expect(count).toBeLessThan(10);
    await expect(page.locator('.list .s-databases')).toHaveCount(count);
    await subject.click();
    await expect(notesInList(page)).toHaveCount(SAMPLE_NOTES);
  });

  test('a cell on the map opens its note', async ({ page }) => {
    await clickCell(page, 'On-call handbook');
    await expect(page).toHaveURL(/\/notes\?note=\d+$/);
    await expect(noteTitle(page)).toHaveText('On-call handbook');
  });

  test('one click closes the note, however many were opened on the way', async ({ page }) => {
    await notesInList(page).first().getByRole('link').click();
    const first = await noteTitle(page).innerText();
    await page.locator('app-reader .near').first().click();
    await expect(noteTitle(page)).not.toHaveText(first);
    await page.locator('app-reader .near').nth(1).click();
    await page.getByRole('button', { name: 'Back to the map' }).click();
    await expect(page).toHaveURL(/\/notes$/);
    await expect(page.locator('app-reader')).toHaveCount(0);
  });

  test('a note survives a refresh, and visitors cannot delete it', async ({ page }) => {
    const link = notesInList(page).first().getByRole('link');
    const title = await link.locator('b').innerText();
    await link.click();
    await expect(noteTitle(page)).toHaveText(title);
    await page.reload();
    await expect(noteTitle(page)).toHaveText(title);
    await expect(page.getByText('Delete this note')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes$/);
  });

  test('the old address of a note still works', async ({ page }) => {
    const href = await notesInList(page).first().getByRole('link').getAttribute('href');
    const id = href!.split('note=')[1];
    await page.goto(`/notes/${id}`);
    await expect(page).toHaveURL(new RegExp(`/notes\\?note=${id}$`));
    await expect(noteTitle(page)).toBeVisible();
  });
});

test('the colours follow the system until you choose, and the choice is kept', async ({ page }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  expect(await background()).toBe('rgb(20, 23, 31)');
  await page.getByRole('button', { name: 'Use light colours' }).click();
  expect(await background()).toBe('rgb(255, 255, 255)');
  await page.reload();
  expect(await background()).toBe('rgb(255, 255, 255)');
  await expect(page.getByRole('button', { name: 'Use dark colours' })).toBeVisible();
});

test('owner pages and unknown addresses send a visitor home', async ({ page }) => {
  for (const path of ['/add', '/usage', '/no/such/page']) {
    await page.goto(path);
    await expect(page).toHaveURL(`${APP}/`);
  }
});
