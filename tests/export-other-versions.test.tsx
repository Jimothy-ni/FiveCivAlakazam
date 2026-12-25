// @vitest-environment jsdom
/** The export report names another version of the mod lying in the same folder: the game lists both. */

import { afterEach, expect, it } from 'vitest';
import { act } from 'react';
import { newProject, newUnit } from '../src/core/factory';
import { firstStepAfterExport } from '../src/core/exportProfiles';
import type { ExportReport } from '../src/preload/api';
import { mountApp, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

it('says which to turn on, once, only when there is another', async () => {
  const project = newProject('Saga', 'T');
  project.components.push(newUnit('Tiger'));
  const done: ExportReport = { modDir: '/MODS/Saga (v 2)', fileCount: 3, warnings: [], explain: [] };
  const answers = [done, { ...done, otherVersions: ['Saga (v 1)'] }];
  const c = await mountApp(project, { exportMod: () => Promise.resolve(answers.shift()!) });
  const exportNow = () =>
    act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
  const message = () => c.querySelector('.rj-toast')!;
  await exportNow();
  expect(message().textContent).toContain('Export done.');
  expect(message().textContent).not.toContain('nother version');
  expect(message().className).toContain('rj-ok');
  await exportNow();
  // In the open, not under Details, in the colour of a warning, and read out.
  expect(message().className).toContain('rj-warn');
  expect(message().querySelector('.rj-words')!.textContent).toBe(
    'Export done. Another version of this mod is there too. The game lists both. Next, in Civilization V choose Mods, tick only “Saga (v. 2)”, choose Next, then set up the game from the Mods screen. 5CAM leaves the other alone: if you no longer need it, delete the folder “Saga (v 1)” in your MODS folder yourself.'
  );
  expect(c.querySelector('.fc-app > [role=status]')!.textContent).toBe('Export done. Another version of this mod is there too.');
  expect(firstStepAfterExport({ modName: 'Saga', modDir: 'C:\\MODS\\Saga (v 3)', otherVersions: ['Saga (v 1)', 'Saga (v 2)'] })).toMatch(
    /^The game lists them all\. .*tick only “Saga \(v\. 3\)”.*need them, delete the folders “Saga \(v 1\)” and “Saga \(v 2\)”/
  );
});

it('says nothing twice: Details hold what the message leaves out', async () => {
  const project = newProject('Saga', 'T');
  project.components.push(newUnit('Tiger'));
  const kinds: Partial<ExportReport>[] = [{}, { otherVersions: ['Saga (v 1)'] }, { notInMods: { modsFolder: '/docs/MODS' } }];
  const ways = [...kinds.map((k) => ['local-test', k] as const), ['build', {}] as const, ['zip-release', { zipPath: '/p/build/Saga (v 2).zip' }] as const];
  for (const [profile, more] of ways) {
    window.localStorage.setItem('fivecam.exportProfile', profile);
    const c = await mountApp(project, { exportMod: () => Promise.resolve({ modDir: '/MODS/Saga (v 2)', fileCount: 3, warnings: [], explain: [], ...more }) });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const sentences = [...c.querySelectorAll('.rj-toast .rj-words, .rj-toast section p')].flatMap((p) => p.textContent!.split(/(?<=[.:;])\s+/));
    expect(sentences.length, profile).toBeGreaterThan(3);
    expect(sentences.filter((s, i) => sentences.indexOf(s) !== i), profile).toEqual([]);
    await unmountAll();
  }
  window.localStorage.removeItem('fivecam.exportProfile');
});
