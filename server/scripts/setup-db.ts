/**
 * Creates the campus_library database from the four files in /database.
 * Uses the root account from server/.env. The web app never uses root.
 *
 *   npm run db:setup
 */
import { readSqlFile, requireEnv, rootConnection } from './sqlFiles.js';

const FILES = ['01_schema.sql', '02_views.sql', '03_routines.sql', '04_security.sql'];

async function main() {
  const conn = await rootConnection();
  const [[version]] = (await conn.query('SELECT VERSION() AS v')) as unknown as [{ v: string }[]];
  console.log(`Connected to MySQL ${version.v}`);

  const replacements = {
    LMS_AUTH_PASSWORD: requireEnv('LMS_AUTH_PASSWORD'),
    LMS_STAFF_PASSWORD: requireEnv('LMS_STAFF_PASSWORD'),
    LMS_PATRON_PASSWORD: requireEnv('LMS_PATRON_PASSWORD'),
    // Host part of the app's MySQL accounts; '%' when the app runs on another machine.
    DB_APP_HOST: process.env.DB_APP_HOST ?? 'localhost',
  };

  for (const file of FILES) {
    const statements = readSqlFile(file, replacements);
    process.stdout.write(`  ${file.padEnd(18)} ${String(statements.length).padStart(3)} statements ... `);
    for (const sql of statements) {
      try {
        await conn.query(sql);
      } catch (err) {
        console.error(`\nFailed in ${file}:\n${sql.slice(0, 400)}\n`);
        throw err;
      }
    }
    console.log('ok');
  }
  await conn.end();
  console.log('Database ready. Next: npm run db:seed');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
