/** Reading a file of the user's own folder that may turn out to be no ordinary file. Electron-free. */

import { readFile, stat } from 'node:fs/promises';

/** The code of the error {@link readRegularFile} gives for a pipe, a socket or a device. */
export const NOT_A_FILE = 'NOT_A_FILE';

/**
 * A file's bytes. Reading a named pipe or a device would wait for ever, with nothing on the screen to say why, so those
 * are refused; a folder fails as `readFile` makes it fail. Links are followed: the folder is the user's.
 */
export async function readRegularFile(path: string): Promise<Buffer> {
  const info = await stat(path);
  if (!info.isFile() && !info.isDirectory()) throw Object.assign(new Error(`“${path}” is not an ordinary file, so 5CAM did not read it.`), { code: NOT_A_FILE });
  return readFile(path);
}
