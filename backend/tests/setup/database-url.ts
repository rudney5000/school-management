/**
 * The database the tests wipe before every test. It is never the development
 * database: a `DATABASE_URL` left in the shell (the school's data) is ignored
 * unless its database name ends with `_test`.
 */
const DEFAULT_TEST_DATABASE_URL = 'postgres://test:test@localhost:5432/school_hub_test';

function databaseName(url: string): string | null {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, '')) || null;
  } catch {
    return null;
  }
}

const isTestDatabase = (url: string) => {
  const name = databaseName(url);
  return !!name && /(?:^|_)test$/i.test(name);
};

const configured = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (configured && !isTestDatabase(configured)) {
  console.warn(
    `Tests: ignoring ${databaseName(configured) ?? 'the configured database'}, ` +
      'which is not a test database. Tests only ever wipe a database whose name ends with _test.',
  );
}

export const TEST_DATABASE_URL =
  configured && isTestDatabase(configured) ? configured : DEFAULT_TEST_DATABASE_URL;
