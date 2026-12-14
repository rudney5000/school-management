import { createInterface } from 'readline';
import { Writable } from 'stream';
import bcrypt from 'bcryptjs';
import { client, db } from '@/db';
import { users } from '@/db/schema';
import { createIdentifiers } from '@/modules/auth/user-identifiers.service';

/**
 * Creates the platform's super-admin, who accepts the requests to open a school.
 * No route creates one, so this is run by whoever holds the database:
 *
 *   pnpm platform:create-admin
 *
 * The password is typed, never passed as an argument, where it would stay in the
 * shell's history.
 */
const MIN_PASSWORD_LENGTH = 12;

function prompt() {
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  const ask = (question: string, secret = false) =>
    new Promise<string>((resolve) => {
      hidden = false;
      rl.question(question, (answer) => {
        if (secret) process.stdout.write('\n');
        resolve(answer);
      });
      hidden = secret;
    });
  return { ask, close: () => rl.close() };
}

async function main(): Promise<void> {
  const { ask, close } = prompt();
  try {
    const email = (await ask('Email: ')).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('This is not an email address');
    const password = await ask(`Password (${MIN_PASSWORD_LENGTH} characters or more): `, true);
    if (password.length < MIN_PASSWORD_LENGTH) throw new Error('The password is too short');
    if ((await ask('Password again: ', true)) !== password) {
      throw new Error('The two passwords differ');
    }

    const hash = await bcrypt.hash(password, 10);
    await db.transaction(async (tx) => {
      const [admin] = await tx
        .insert(users)
        .values({ password: hash, role: 'super_admin' })
        .returning({ id: users.id });
      await createIdentifiers(admin!.id, { email }, tx);
    });
    console.log(`✓ Platform administrator created: ${email}`);
  } finally {
    close();
    await client.end();
  }
}

main().catch((error) => {
  console.error('✗', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
