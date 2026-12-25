/**
 * Electron rejects a failed `ipcRenderer.invoke` with the main process's
 * message wrapped as "Error invoking remote method 'project:open': Error: …".
 * The wrapper says nothing to the user; this strips it so the renderer gets the
 * main process's own words. Pure, for unit tests.
 */

const PREFIX = /^Error invoking remote method '[^']*':\s*/;
/** "Error: ", "TypeError: " and the like, which Electron puts before the message. */
const ERROR_NAME = /^(?:[A-Z][A-Za-z]*)?Error:\s*/;

export function ipcErrorMessage(message: string): string {
  if (!PREFIX.test(message)) return message;
  return message.replace(PREFIX, '').replace(ERROR_NAME, '');
}

/** A rejection from `invoke`, rethrown with the wrapper removed. */
export function cleanIpcError(err: unknown): Error {
  if (err instanceof Error) {
    const message = ipcErrorMessage(err.message);
    if (message === err.message) return err;
    return new Error(message, { cause: err });
  }
  return new Error(String(err));
}
