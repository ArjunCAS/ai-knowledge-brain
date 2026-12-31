// Starts what the tests need, and stops it when Playwright is done:
//   5434  a throwaway database with the sample notes
//   8001  the app, with a pretend model
//   8002  the same app and database, but its Gemini never answers
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const python =
  [`${repo}.venv/Scripts/python.exe`, `${repo}.venv/bin/python`].find(existsSync) ?? 'python';
if (!existsSync(`${repo}frontend/dist/frontend/browser/index.html`)) {
  console.error('Build the web app first: npm run build, in frontend/');
  process.exit(1);
}

const env = {
  ...process.env,
  PYTHONUTF8: '1',
  DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5434/postgres',
  LLM_PROVIDER: 'fake',
  BRAIN_PASSCODE: 'open sesame',
  SESSION_SECRET: 'test-secret',
  SECURE_COOKIES: 'false',
  CLIENT_IP_HEADER: 'X-Forwarded-For', // lets each test be a different visitor
  DEMO_ASKS_PER_MINUTE: '6',
  DEMO_ASKS_PER_DAY: '5000',
};
const noGemini = {
  LLM_PROVIDER: 'gemini',
  GEMINI_API_KEY: 'none',
  GOOGLE_GEMINI_BASE_URL: 'http://127.0.0.1:9', // nothing listens there
};

const children = [];
const start = (command, args, cwd, extra = {}) =>
  children.push(
    spawn(command, args, { cwd: repo + cwd, env: { ...env, ...extra }, stdio: 'inherit' }),
  );
const stop = () => {
  children.forEach((child) => child.kill());
  process.exit();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

start('node', ['server.mjs', 'memory://', '5434'], 'devdb');
const seed = () =>
  spawnSync(python, ['-m', 'demo.seed'], { cwd: `${repo}backend`, env, encoding: 'utf8' });
let seeded = seed();
for (let tries = 0; seeded.status !== 0 && tries < 10; tries++) {
  await new Promise((resolve) => setTimeout(resolve, 1000)); // the database is still starting
  seeded = seed();
}
if (seeded.status !== 0) {
  console.error(seeded.stderr);
  stop();
}

const app = (port) => ['-m', 'uvicorn', 'app.main:app', '--port', port, '--log-level', 'warning'];
start(python, app('8002'), 'backend', noGemini);
start(python, app('8001'), 'backend');
