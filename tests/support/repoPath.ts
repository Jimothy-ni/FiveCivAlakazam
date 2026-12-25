/**
 * A file's path from the top of the project, written with `/` on every system, so a test can compare it with a path in
 * its own text (`relative` alone gives `src\core\ids.ts` on Windows).
 */
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '../..');

export const repoPath = (file: string): string => relative(ROOT, file).replaceAll('\\', '/');
