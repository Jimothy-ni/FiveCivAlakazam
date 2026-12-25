/** Whether a script was started itself (`node` and its path), not imported by another or by a test. */
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `url`: the script's import.meta.url. Node follows links for that but gives argv[1] as it was typed, so a script started
 * by a path through a linked folder would take itself for an import, do nothing and end as if all were well.
 */
export function calledDirectly(url) {
  if (!process.argv[1]) return false;
  const [started, self] = [resolve(process.argv[1]), fileURLToPath(url)];
  try {
    return realpathSync.native(started) === realpathSync.native(self);
  } catch {
    // Some mounted drives of Windows cannot say where a path leads.
    return started === self;
  }
}
