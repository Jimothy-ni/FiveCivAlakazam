// @vitest-environment jsdom
/**
 * In the window: an export that finds something in the way asks in plain words, Cancel changes
 * nothing, and agreeing exports again with the conflict's fingerprint (what is in the way goes to the bin).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newProject, newUnit } from '../src/core/factory';
import type { ExportConflictInfo, ExportReport } from '../src/preload/api';
import { conflictQuestion } from '../src/renderer/src/useProjectExport';
import { buttonByText, click, mountApp, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const conflict: ExportConflictInfo = {
  conflict: { items: [{ kind: 'foreign', path: '/MODS/Saga (v 1)' }], fingerprint: 'f'.repeat(64) },
};

async function exportOnce(answers: (ExportReport | ExportConflictInfo)[]) {
  const project = newProject('Saga', 'T');
  project.components.push(newUnit('Tiger'));
  const exportMod = vi.fn(() => Promise.resolve(answers.shift() ?? null));
  const c = await mountApp(project, { exportMod });
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return { c, exportMod };
}

describe('the export asks before anything in the way is replaced', () => {
  it('Cancel changes nothing', async () => {
    const { c, exportMod } = await exportOnce([conflict]);
    const dialog = document.querySelector('dialog[open]')!;
    expect(dialog.textContent).toMatch(/The folder “Saga \(v 1\)” in “\/MODS” is already there, and 5CAM did not make it: it may be another mod, or files of your own/);
    expect(dialog.textContent).toMatch(/Nothing has been changed yet/);
    await click(buttonByText(dialog, 'Cancel')!);
    expect(document.querySelector('dialog[open]')).toBeNull();
    expect(exportMod).toHaveBeenCalledTimes(1);
    expect(c.textContent).not.toMatch(/Export done/);
  });

  it('agreeing exports again, naming the conflict it agreed to', async () => {
    const done: ExportReport = { modDir: '/MODS/Saga (v 1)', fileCount: 3, warnings: [], explain: [] };
    const { exportMod } = await exportOnce([conflict, done]);
    const dialog = document.querySelector('dialog[open]')!;
    await click(buttonByText(dialog, 'Move to the bin and export')!);
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(exportMod).toHaveBeenCalledTimes(2);
    expect((exportMod.mock.calls[1] as unknown[])[3]).toEqual({ replace: 'f'.repeat(64) });
    expect(document.body.textContent).toMatch(/Export done/);
  });

  it('names the zip beside the mod folder as a zip, with its whole place', async () => {
    await exportOnce([{ conflict: { items: [{ kind: 'edited', path: '/p/build/Saga (v 1).zip', changed: ['GameTests.txt'] }], fingerprint: 'f'.repeat(64) } }]);
    expect(document.querySelector('dialog[open]')!.textContent).toMatch(/The zip file “Saga \(v 1\)\.zip” in “\/p\/build” is this mod’s earlier export, but files in it were added or changed since \(GameTests\.txt\)/);
  });

  it('says of each thing in the way where it is and what it is, on every system', () => {
    const said = (item: Partial<ExportConflictInfo['conflict']['items'][0]> & { path: string }) => conflictQuestion({ items: [{ kind: 'foreign', ...item }], fingerprint: '' }).message;
    expect(said({ path: 'C:\\Users\\me\\Desktop\\Saga (v 1).zip' })).toMatch(/^The zip file “Saga \(v 1\)\.zip” in “C:\\Users\\me\\Desktop” is already there, .* or a file of your own\./);
    expect(said({ path: '/Saga (v 1)', is: 'file' })).toMatch(/^The file “Saga \(v 1\)” in “\/” is already there/);
    expect(said({ path: '/d/Saga (v 1).zip', is: 'folder' })).toMatch(/^The folder “Saga \(v 1\)\.zip” in “\/d”/);
    expect(said({ kind: 'otherCopy', path: '/d/Saga (v 1).zip', otherFolder: '/old' })).toMatch(/^The zip file “Saga \(v 1\)\.zip” in “\/d” was exported from another copy of this project, in “\/old”/);
  });
});
