// @vitest-environment jsdom
/** The window after an export into a folder that is not the game's MODS folder: said in the toast, beside the folder and to a screen reader. */

import { afterEach, expect, it } from 'vitest';
import { act } from 'react';
import { NOT_MODS_FOLDER } from '../src/core/exportProfiles';
import { newProject } from '../src/core/factory';
import type { ExportReport } from '../src/preload/api';
import { mountApp, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const MODS = '/docs/MODS';
async function exported(report: Partial<ExportReport>, place: { isMods: boolean; modsFolder?: string }) {
  const c = await mountApp(newProject('Bakeries', 'T'), {
    exportMod: () => Promise.resolve({ modDir: '/stick/MODS/Bakeries (v 1)', fileCount: 3, warnings: [], explain: [], ...report }),
    exportFolder: () => Promise.resolve('/stick/MODS'),
    exportFolderPlace: () => Promise.resolve(place),
  });
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return c;
}

it('says the game does not see it there, and what to do, though the folder is called MODS', async () => {
  const c = await exported({ notInMods: { modsFolder: MODS } }, { isMods: false, modsFolder: MODS });
  const toast = c.querySelector('.rj-toast.rj-warn')!;
  expect(toast.querySelector('.rj-words')!.textContent).toBe('Export done. Civilization V does not look for mods in the folder it went to. Choose “Change…” under Export options, pick its MODS folder, then export again.');
  expect(toast.querySelector('details')!.textContent).toMatch(/Without exporting again: copy the mod’s folder into “\/docs\/MODS” yourself; then in Civilization V choose Mods, tick Bakeries/);
  expect(c.querySelector('.rj-toast')!.textContent).not.toContain('Next, in Civilization V');
  expect(c.querySelector('.fc-app > [role=status]')!.textContent).toContain(NOT_MODS_FOLDER);
  expect(c.querySelector('.fc-export-folder .rj-warn')!.textContent).toBe(`${NOT_MODS_FOLDER} To play your mod, choose “Change…” and pick ${MODS}.`);
});

it('says nothing of it for the MODS folder', async () => {
  const c = await exported({}, { isMods: true });
  expect(c.querySelector('.rj-toast.rj-warn')).toBeNull();
  expect(c.querySelector('.fc-export-folder .rj-warn')).toBeNull();
  expect(c.querySelector('.rj-toast')!.textContent).toContain('Next, in Civilization V choose Mods');
});
