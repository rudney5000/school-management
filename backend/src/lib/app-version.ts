import { readFileSync } from 'fs';
import path from 'path';

/**
 * This API's version, from the package.json it runs next to (the backend
 * folder, or app\ in a school server's package). Not imported: a file outside
 * src/ would move the whole build out of dist/.
 */
export function appVersion(): string {
  try {
    const file = path.join(process.cwd(), 'package.json');
    return (JSON.parse(readFileSync(file, 'utf8')) as { version?: string }).version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
