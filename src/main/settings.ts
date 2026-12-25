/**
 * The app's one settings store, in Electron's userData folder. The logic (and
 * its tests) is in settingsStore.ts; this file only supplies the location.
 */

import { app } from 'electron';
import { join } from 'node:path';
import { SettingsStore } from './settingsStore';

let store: SettingsStore | null = null;

export function settings(): SettingsStore {
  store ??= new SettingsStore(join(app.getPath('userData'), 'settings.json'));
  return store;
}
