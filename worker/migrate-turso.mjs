import { readdir, readFile } from 'node:fs/promises';
import { createClient } from '@libsql/client/web';

const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN } = process.env;
if (!TURSO_DATABASE_URL || !TURSO_AUTH_TOKEN) {
  throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for the intended environment.');
}

const client = createClient({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN });
const migrations = new URL('../migrations/', import.meta.url);

try {
  await client.execute('CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY)');
  const applied = new Set((await client.execute('SELECT name FROM app_migrations')).rows.map((row) => row.name));
  const names = (await readdir(migrations)).filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name)).sort();

  for (const name of names) {
    if (applied.has(name)) continue;
    const sql = await readFile(new URL(name, migrations), 'utf8');
    await client.executeMultiple(`BEGIN IMMEDIATE;\n${sql}\nINSERT INTO app_migrations (name) VALUES ('${name}');\nCOMMIT;`);
    console.log(`Applied ${name}`);
  }
} finally {
  client.close();
}
