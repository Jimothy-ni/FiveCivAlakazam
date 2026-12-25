/**
 * The sender check every IPC handler runs first: only the app's own page (the
 * URL the window loaded) may call into the main process. A frame that
 * navigated elsewhere, or an embedded one, is refused.
 */

import type { IpcMainInvokeEvent } from 'electron';
import { isAppUrl } from './windowPolicy';

let appUrl: string | null = null;

/** Record the URL the app window loads; called once when the window is created. */
export function setAppUrl(url: string): void {
  appUrl = url;
}

/** The calling window's id, after checking the call came from the app's own page. */
export function trustedSender(e: IpcMainInvokeEvent): number {
  const frameUrl = e.senderFrame?.url;
  if (!appUrl || !isAppUrl(frameUrl, appUrl)) {
    throw new Error('Refused a request from a page that is not 5CAM.');
  }
  return e.sender.id;
}
