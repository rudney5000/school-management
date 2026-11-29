import { hostname } from 'os';
import path from 'path';
import { parseArgs } from 'util';
import { client } from '@/db';
import { activate, importFromCloud } from '@/lib/school-server/setup';

/**
 * Sets up this PC as its campus's server (ADR-013 D4):
 *
 *   pnpm server:activate --cloud https://api.example.org --code K7QM4-XPA2N
 *   pnpm server:activate --import-only      (retry the import after a failure)
 *
 * The identity file holds the server's token: keep it out of backups.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      cloud: { type: 'string' },
      code: { type: 'string' },
      identity: { type: 'string' },
      'import-only': { type: 'boolean', default: false },
    },
  });

  const identityPath = path.resolve(
    values.identity ?? process.env.SERVER_IDENTITY_FILE ?? 'server-identity.json',
  );

  if (!values['import-only']) {
    if (!values.cloud || !values.code) {
      throw new Error('Usage: server:activate --cloud <url> --code <activation code>');
    }
    const identity = await activate({
      cloudUrl: values.cloud,
      code: values.code,
      identityPath,
      machineName: hostname(),
      // Set by pnpm when it runs the script. Not imported from package.json: that
      // file sits outside src/ and would move the whole build out of dist/.
      version: process.env.npm_package_version ?? 'unknown',
    });
    console.log(`✓ Activated as the server of campus ${identity.subSchoolId}`);
    console.log(`✓ Identity saved in ${identityPath} (keep it out of backups)`);
  }

  const report = await importFromCloud({ identityPath });
  const total = Object.values(report.imported).reduce((sum, n) => sum + n, 0);
  console.log(`✓ Imported ${total} rows:`);
  for (const [table, count] of Object.entries(report.imported)) {
    if (count > 0) console.log(`    ${table}: ${count}`);
  }
  for (const [column, count] of Object.entries(report.emptied)) {
    console.log(`  · ${column}: ${count} reference(s) to outside the campus emptied`);
  }
  for (const [table, count] of Object.entries(report.dropped)) {
    console.log(`  · ${table}: ${count} row(s) left out (what they need stayed in the cloud)`);
  }
}

main()
  .catch((error) => {
    console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => client.end());
