// A real Postgres with pgvector, no Docker and no installer.
//   npm start                          data kept in devdb/data, port 5433
//   node server.mjs memory:// 5434     throwaway database, used by the tests
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const dataDir = process.argv[2] ?? fileURLToPath(new URL('./data', import.meta.url));
const port = Number(process.argv[3] ?? 5433);

const db = await PGlite.create({ dataDir, extensions: { vector } });
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 20 });
await server.start();
console.log(`ready: postgresql://postgres:postgres@127.0.0.1:${port}/postgres (${dataDir})`);

async function stop() {
  await server.stop();
  await db.close(); // flush, so devdb/data is not left half written
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
