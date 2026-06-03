const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const { loadLocalEnv } = require('./load-env');

async function main() {
  loadLocalEnv();

  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) {
    throw new Error('缺少 DATABASE_URL 或 POSTGRES_URL。');
  }

  const sqlPath = path.resolve(__dirname, '../../poetize-server/sql/poetry-pgsql.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  const client = new Client({
    connectionString,
    ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false }
  });

  await client.connect();
  try {
    await client.query(sql);
    console.log('[db:init] PostgreSQL schema imported successfully.');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  if (String(error && error.message).includes('Connection terminated unexpectedly')) {
    console.error('[db:init] PostgreSQL 握手被远端中断。当前 Codex 运行环境很可能无法直连该外部数据库，请在你自己的本机终端重新执行 `npm run db:init`。');
  }
  console.error('[db:init]', error);
  process.exit(1);
});
