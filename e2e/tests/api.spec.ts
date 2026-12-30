// What a stranger with a script could try. No browser needed.
import { test, type APIRequestContext } from '@playwright/test';
import { APP, emptyPrivateBrain, expect, newVisitor, PASSCODE, SAMPLE_NOTES } from './base';

test.beforeEach(emptyPrivateBrain);

const signIn = (api: APIRequestContext, passcode = PASSCODE, headers = newVisitor()) =>
  api.post('/api/session', { data: { passcode }, headers });
const askAs = (api: APIRequestContext, data: unknown, headers = newVisitor()) =>
  api.post('/api/ask', { data, headers });
const saveNote = async (api: APIRequestContext, content: string) =>
  (await api.post('/api/items', { data: { content } })).json();

test('nothing private works without signing in', async ({ request }) => {
  const headers = newVisitor();
  const answers = {
    list: await request.get('/api/items?space=private'),
    read: await request.get('/api/items/1?space=private'),
    map: await request.get('/api/map?space=private'),
    ask: await request.post('/api/ask?space=private', { data: { q: 'hello' }, headers }),
    search: await request.post('/api/search?space=private', { data: { q: 'hello' }, headers }),
    save: await request.post('/api/items', { data: { content: 'x' } }),
    finish: await request.post('/api/items/1/finish'),
    delete: await request.delete('/api/items/1'),
    stats: await request.get('/api/stats'),
  };
  for (const [name, answer] of Object.entries(answers)) expect(answer.status(), name).toBe(401);
});

test('private notes never show up in the demo', async ({ request }) => {
  await signIn(request);
  const note = await saveNote(request, 'The zebra password hint is under the plant.');
  expect((await request.get(`/api/items/${note.id}`)).status()).toBe(404);
  const question = { q: 'where is the zebra password hint?' };
  const found = await request.post('/api/search', { data: question });
  expect(await found.text()).not.toContain('zebra');
  expect(await (await askAs(request, question)).text()).not.toContain('under the plant');
});

test('not even the owner can delete a sample note', async ({ request }) => {
  await signIn(request);
  const [sample] = await (await request.get('/api/items')).json();
  expect((await request.delete(`/api/items/${sample.id}`)).status()).toBe(404);
});

test('the session cookie is protected, and a forged one is refused', async ({
  request,
  playwright,
}) => {
  const cookie = (await signIn(request)).headers()['set-cookie'];
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=strict/i);
  const [expires, signature] = cookie.match(/brain_session="?([^;"]+)/)![1].split('.');
  const forged = [`${Number(expires) + 1}.${signature}`, `${expires}.${'0'.repeat(64)}`, 'x'];
  for (const value of forged) {
    const thief = await playwright.request.newContext({
      baseURL: APP,
      extraHTTPHeaders: { Cookie: `brain_session=${value}` },
    });
    expect((await thief.get('/api/items?space=private')).status(), value).toBe(401);
    await thief.dispose();
  }
});

test('after five wrong passcodes even the right one is refused', async ({ request }) => {
  const visitor = newVisitor();
  for (let n = 0; n < 5; n++) {
    expect((await signIn(request, 'wrong', visitor)).status()).toBe(401);
  }
  expect((await signIn(request, PASSCODE, visitor)).status()).toBe(429);
});

test('faking the address header does not get around the limit', async ({ request }) => {
  const real = newVisitor()['X-Forwarded-For']; // the last entry is the one our proxy adds
  const codes: number[] = [];
  for (let n = 0; n < 7; n++) {
    const headers = { 'X-Forwarded-For': `10.0.0.${n}, ${real}` };
    codes.push((await request.post('/api/search', { data: { q: 'caching' }, headers })).status());
  }
  expect(codes).toEqual([200, 200, 200, 200, 200, 200, 429]);
});

test('bad input is refused, not a crash', async ({ request }) => {
  const bodies = [{}, { q: '' }, { q: 'a' }, { q: 'x'.repeat(501) }, { q: 5 }, { q: null }];
  for (const body of bodies) {
    expect((await askAs(request, body)).status(), JSON.stringify(body)).toBe(422);
  }
  expect((await request.get('/api/items?space=other')).status()).toBe(422);
  expect((await request.get('/api/items/abc')).status()).toBe(422);
  expect((await request.get('/api/items/99999999999999999999')).status()).toBe(404);
  expect((await request.get('/api/nope')).status()).toBe(404);
});

const ODD_TEXTS = [
  "'; DROP TABLE item; --",
  '%%% ___ \\\\',
  '???',
  'null \u0000 inside',
  'half an emoji \ud83d',
  '🙂🙂🙂',
  'வணக்கம் எப்படி இருக்கிறீர்கள்',
  '[1][2][3]',
  'the and of to',
];

test('odd questions still get a complete answer', async ({ request }) => {
  for (const q of ODD_TEXTS) {
    const answer = await askAs(request, { q });
    expect.soft(await answer.text(), q).toContain('event: done');
  }
  expect(await (await request.get('/api/items')).json()).toHaveLength(SAMPLE_NOTES);
});

test('odd notes can be saved and read back', async ({ request }) => {
  await signIn(request);
  for (const content of ODD_TEXTS) {
    const saved = await request.post('/api/items', { data: { content } });
    expect.soft(saved.status(), content).toBe(201);
    const { id } = await saved.json();
    expect.soft((await request.get(`/api/items/${id}?space=private`)).status()).toBe(200);
  }
});

test('a note can have 100,000 characters, and not one more', async ({ request }) => {
  await signIn(request);
  const longest = 'All work and no play. '.repeat(5000).slice(0, 100_000);
  const save = (content: string) => request.post('/api/items', { data: { content } });
  expect((await save(longest)).status()).toBe(201);
  expect((await save(longest + 'x')).status()).toBe(422);
  expect((await save('  \n ')).status()).toBe(422);
});

test('links to private addresses are refused', async ({ request }) => {
  await signIn(request);
  for (const source of [
    'http://127.0.0.1/',
    'http://localhost/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://192.168.1.1/',
    'http://2130706433/',
    'http://0x7f.1/',
    'file:///etc/passwd',
    'javascript:alert(1)',
  ]) {
    const saved = await request.post('/api/items', { data: { type: 'url', source } });
    expect(saved.status(), source).toBe(422);
  }
});

test('security headers are set, and files outside the app cannot be read', async ({ request }) => {
  const headers = (await request.get('/')).headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  for (const path of ['/..%2f..%2f..%2f..%2f.env', '/..%5c..%5c..%5c..%5c.env']) {
    expect(await (await request.get(path)).text(), path).toContain('<app-root');
  }
});
