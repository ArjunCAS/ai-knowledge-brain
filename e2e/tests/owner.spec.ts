import {
  answered,
  APP,
  ask,
  cells,
  claims,
  emptyPrivateBrain,
  expect,
  mainHeading,
  notesInList,
  noteTitle,
  PASSCODE,
  quotes,
  SAMPLE_NOTES,
  save,
  signIn,
  test,
} from './base';

test.use({ expectedErrors: /status of 4(01|04|22)/ }); // the browser logs refused requests
test.beforeEach(emptyPrivateBrain);

test('signing in: cancel, a wrong passcode, then the right one', async ({ page }) => {
  await page.goto('/');
  const open = page.getByRole('button', { name: 'Sign in' });
  const dialog = page.getByRole('dialog');
  await open.click();
  await expect(page.getByLabel('Passcode')).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await open.click();
  await page.getByLabel('Passcode').fill('wrong');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText("That passcode isn't right.");
  await page.getByLabel('Passcode').fill(PASSCODE);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Nothing is saved yet')).toBeVisible();
  await expect(page.locator('nav a')).toHaveText(['Ask', 'Notes', 'Add']);
});

test.describe('signed in', () => {
  test.beforeEach(({ page }) => signIn(page));

  test('save a note, ask about it, and see it cited', async ({ page }) => {
    await save(page, 'The wifi router is behind the bookshelf. Reboot it on Sundays.', 'Home wifi');
    await expect(page.getByRole('status').getByRole('link')).toHaveText('Home wifi');
    await expect(cells(page)).toHaveCount(1);
    await page.goto('/');
    await ask(page, 'where is the wifi router?');
    await answered(page);
    await expect(page.locator('.answer')).toContainText('behind the bookshelf');
    await expect(quotes(page)).toContainText('behind the bookshelf');
    await claims(page).first().click();
    await expect(noteTitle(page)).toHaveText('Home wifi');
  });

  test('switching to the sample notes hides private answers', async ({ page }) => {
    await save(page, 'The spare key is with the neighbour in flat 4.');
    await page.goto('/');
    await ask(page, 'where is the spare key?');
    await answered(page);
    await claims(page).first().click();
    await page.getByRole('button', { name: 'Sample notes' }).click();
    await expect(cells(page)).toHaveCount(SAMPLE_NOTES);
    await expect(page.locator('app-reader')).toHaveCount(0);
    await expect(page.getByText('flat 4')).toHaveCount(0);
  });

  test('a refresh keeps you signed in, also on a private note', async ({ page }) => {
    const id = await save(page, 'The gym locker code changes in March.');
    await page.goto(`/notes?note=${id}`);
    await page.reload();
    await expect(noteTitle(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  });

  test('blank text cannot be saved, and a double click saves once', async ({ page }) => {
    await page.goto('/add');
    const button = page.getByRole('button', { name: 'Save note' });
    await page.locator('#text').fill('   \n ');
    await expect(button).toBeDisabled();
    await page.locator('#text').fill('Bins go out on Tuesday night.');
    await button.dblclick();
    await expect(page.getByRole('status').getByRole('link')).toBeVisible();
    await page.goto('/notes');
    await expect(notesInList(page)).toHaveCount(1);
  });

  test('HTML in a note is shown as text and never runs', async ({ page }) => {
    const text = '<script>alert(1)</script><img src=x onerror=alert(2)> plain words here.';
    const title = '<img src=x onerror=alert(3)>';
    const id = await save(page, text, title);
    await page.goto(`/notes?note=${id}`);
    await expect(noteTitle(page)).toHaveText(title);
    await expect(page.locator('.content')).toHaveText(text);
    await expect(notesInList(page)).toHaveCount(1);
    await expect(page.locator('app-root img')).toHaveCount(0);
    await page.goto('/');
    await ask(page, 'plain words here');
    await answered(page);
    await expect(page.locator('app-root img, app-root script')).toHaveCount(0);
  });

  test('quotes line up when emoji come first', async ({ page }) => {
    const sentence = 'The passport 🙂🎉 renewal costs 1500 rupees 💸 at the counter.';
    await save(page, `${sentence} Bring two photos.`, 'Passport');
    await page.goto('/');
    await ask(page, 'passport renewal costs');
    await answered(page);
    await expect(quotes(page)).toHaveText(sentence);
  });

  test('a claim in Tamil has its sentence highlighted', async ({ page }) => {
    const sentence = 'வீட்டு வாடகை மாதம் பதினைந்தாயிரம் ரூபாய்.';
    await save(page, `${sentence} மின்சார கட்டணம் தனியாக செலுத்த வேண்டும்.`, 'வாடகை');
    await page.goto('/');
    await ask(page, 'வீட்டு வாடகை மாதம்');
    await answered(page);
    await expect(claims(page).first()).toContainText('வாடகை');
    await expect(quotes(page)).toHaveText(sentence);
  });

  test('a web page is saved from its link (needs internet)', async ({ page }) => {
    const link = 'https://www.rfc-editor.org/rfc/rfc2119.txt';
    const id = await save(page, link);
    await page.goto(`/notes?note=${id}`);
    await expect(page.locator('.source a')).toHaveAttribute('href', link);
    await expect(page.locator('.content')).toContainText('MUST');
  });

  test('a link that cannot be saved says why and keeps the text (needs internet)', async ({
    page,
  }) => {
    await page.goto('/add');
    for (const [link, reason] of [
      ['http://127.0.0.1/admin', 'private network'],
      ['https://no-such-site.invalid/', "Couldn't find the site"],
      ['http://example.com:8080/', 'standard web ports'],
      ['https://example.com/', 'almost no readable text'],
    ]) {
      await page.locator('#text').fill(link);
      await page.getByRole('button', { name: 'Save page' }).click();
      await expect(page.getByRole('alert')).toContainText(reason, { timeout: 25_000 });
      await expect(page.locator('#text')).toHaveValue(link);
    }
  });

  test('deleting asks first, and takes the note off the map', async ({ page }) => {
    await save(page, 'Water the balcony plants every morning.');
    await save(page, 'Plants like the fern need shade.');
    await save(page, 'The dentist moved to Friday afternoon.');
    await page.goto('/notes');
    await expect(cells(page)).toHaveCount(3);
    await notesInList(page).getByRole('link', { name: 'dentist' }).click();
    await expect(noteTitle(page)).toBeVisible();
    const deleted = page.url();
    await page.getByRole('button', { name: 'Delete this note' }).click();
    await page.keyboard.press('Escape'); // closes the question, not the note
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(noteTitle(page)).toBeVisible();
    await page.getByRole('button', { name: 'Delete this note' }).click();
    await page.getByRole('button', { name: 'Keep it' }).click();
    await expect(noteTitle(page)).toBeVisible();
    await page.getByRole('button', { name: 'Delete this note' }).click();
    await page.getByRole('button', { name: 'Delete note' }).click();
    await expect(page).toHaveURL(/\/notes$/);
    await expect(notesInList(page)).toHaveCount(2);
    await expect(cells(page)).toHaveCount(2);
    await page.goto(deleted);
    await expect(noteTitle(page)).toHaveText("That note isn't here");
  });

  test('a session that ends in another tab keeps what was typed', async ({ page }) => {
    await page.goto('/add');
    await page.locator('#text').fill('typed after the session ended');
    await page.context().clearCookies();
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(page.getByRole('alert')).toContainText('Sign in');
    await expect(page.locator('#text')).toHaveValue('typed after the session ended');
  });

  test('Usage lists the model calls, and signing out closes it', async ({ page }) => {
    await page.getByRole('link', { name: 'Usage' }).click();
    await expect(mainHeading(page)).toHaveText('What Gemini did for you');
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(cells(page)).toHaveCount(SAMPLE_NOTES);
    await page.goto('/usage');
    await expect(page).toHaveURL(`${APP}/`);
  });
});
