// @vitest-environment jsdom
/**
 * What the app announces, and the export's toast: its words, its warnings, the next step in the game,
 * a failed Open folder, and the export profile remembered between launches.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newProject } from '../src/core/factory';
import type { ExportReport } from '../src/preload/api';
import { buttonByText, unmountAll, click, mountApp, typeInto } from './support/renderer';

afterEach(async () => {
  vi.useRealTimers();
  window.localStorage.clear();
});

const report = (over: Partial<ExportReport> = {}): ExportReport => ({
  modDir: '/MODS/Wave Riders (v 1)',
  fileCount: 12,
  profile: 'Into the game, to play',
  warnings: [],
  explain: [],
  ...over,
});

const settle = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

const exportNow = async (c: HTMLElement) => {
  await click(buttonByText(c.querySelector('.fc-export')!, /^Export/)!);
  await settle();
};

describe('announcements', () => {
  it('save stages use a persistent polite region without interrupting speech', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let finish: () => void = () => {};
    const c = await mountApp(newProject('M', 'T'), { saveProject: () => new Promise<void>((r) => (finish = r)) });
    await typeInto(c.querySelector('main input[type=text]') as HTMLInputElement, 'Changed');
    const progress = c.querySelector('.rj-save [role=status]')!;
    expect(progress.textContent).toBe('Unsaved changes');
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(c.querySelector('.rj-save')!.textContent).toContain('Saving…');
    expect(c.querySelector('.rj-save [role=status]')).toBe(progress);
    expect(progress.textContent).toBe('Saving…');
    expect(c.querySelector('[role=alert]')!.textContent).toBe('');
    await act(async () => finish());
  });

  it('a failed save is announced from a region that was already on the page', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const c = await mountApp(newProject('M', 'T'), { saveProject: () => Promise.reject(new Error('EACCES')) });
    const region = c.querySelector('.rj-save [role=alert]');
    expect(region).not.toBeNull();
    expect(region!.textContent).toBe('');
    await typeInto(c.querySelector('main input[type=text]') as HTMLInputElement, 'Changed');
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(c.querySelector('.rj-save [role=alert]')).toBe(region);
    expect(region!.textContent).toMatch(/^Not saved/);
    expect(buttonByText(c.querySelector('.rj-save')!, 'Try again')).toBeDefined();
  });

  it('a save that failed for a reason the user can put right says that reason', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const why = 'Not saved: the disk is full. Make some room on it, then try again. Your changes are kept while this window stays open.';
    const c = await mountApp(newProject('M', 'T'), { saveProject: () => Promise.reject(new Error(why)) });
    await typeInto(c.querySelector('main input[type=text]') as HTMLInputElement, 'Changed');
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    await settle();
    expect(c.querySelector('.rj-save [role=alert]')!.textContent).toBe(why);
  });

  it('the export toast is announced from a region mounted before it', async () => {
    const c = await mountApp(newProject('M', 'T'), { exportMod: () => Promise.resolve(report()) });
    const region = c.querySelector('.fc-app > [role=status]');
    expect(region).not.toBeNull();
    expect(region!.textContent).toBe('');
    await exportNow(c);
    expect(c.querySelector('.fc-app > [role=status]')).toBe(region);
    expect(region!.textContent).toBe('Export done.');
    // The toast itself is not a second region saying the same: its one region is for a folder that will not open.
    expect([...c.querySelectorAll('.rj-toast [role=status]')].map((r) => r.textContent)).toEqual(['']);
  });
});

describe('the export toast', () => {
  it('says the job ended in one sentence, and the next step in the game', async () => {
    const c = await mountApp(newProject('Wave Riders', 'T'), { exportMod: () => Promise.resolve(report()) });
    await exportNow(c);
    const toast = c.querySelector('.rj-toast.rj-ok')!;
    expect(toast.classList.contains('rj-warn')).toBe(false);
    expect(toast.querySelector('strong')!.textContent).toBe('Export done.');
    expect(toast.textContent).toContain('12 files');
    expect(toast.textContent).toMatch(/Next, in Civilization V choose Mods, tick Wave Riders to enable it, choose Next, then set up the game from the Mods screen\./);
  });

  it('tells what is still to do apart from warnings, as Health does', async () => {
    const warnings = [
      { severity: 'warning' as const, componentId: null, message: 'Give the leader a name.', todo: true as const },
      { severity: 'warning' as const, componentId: null, message: 'Its description is empty.', todo: true as const },
    ];
    const c = await mountApp(newProject('M', 'T'), { exportMod: () => Promise.resolve(report({ warnings })) });
    await exportNow(c);
    const toast = c.querySelector('.rj-toast')!;
    expect(toast.classList.contains('rj-warn')).toBe(false);
    expect(toast.querySelector('strong')!.textContent).toBe('Export done. Still to do: 2 things.');
    expect([...toast.querySelectorAll('summary')].map((s) => s.textContent)).toEqual(['Details']);
    expect([...toast.querySelectorAll('details h3')].map((s) => s.textContent)).toEqual(['Still to do', 'Where it went', 'To play it']);
  });

  it('a build-folder export says to copy it into MODS first, and what the build folder is', async () => {
    window.localStorage.setItem('fivecam.exportProfile', 'build');
    const c = await mountApp(newProject('Wave Riders', 'T'), { exportMod: () => Promise.resolve(report({ modDir: '/p/build/Wave Riders (v 1)' })) });
    await exportNow(c);
    const text = c.querySelector('.rj-toast')!.textContent!;
    expect(text).toMatch(/copy the mod’s folder into your Civilization V MODS folder/);
    expect(text).toContain("That is the build folder: a folder named build inside your project’s folder.");
  });

  it('names the profile as the export menu does, whatever the report calls it', async () => {
    window.localStorage.setItem('fivecam.exportProfile', 'no-art-test');
    const c = await mountApp(newProject('Wave Riders', 'T'), { exportMod: () => Promise.resolve(report({ profile: 'Local test' })) });
    await exportNow(c);
    const text = c.querySelector('.rj-toast')!.textContent!;
    expect(text).toContain('(Into the game, without pictures (faster))');
    expect(text).not.toContain('Local test');
  });

  it('a saved choice of the removed Workshop profile exports as Zip to share', async () => {
    window.localStorage.setItem('fivecam.exportProfile', 'workshop-prep');
    let usedProfile = '';
    const c = await mountApp(newProject('Wave Riders', 'T'), {
      exportMod: (_dir: string, _project: unknown, profileId: string) => {
        usedProfile = profileId;
        return Promise.resolve(report({ modDir: '/p/build/Wave Riders (v 1)' }));
      },
    });
    await exportNow(c);
    expect(usedProfile).toBe('zip-release');
    const text = c.querySelector('.rj-toast')!.textContent!;
    expect(text).toContain('(Zip to share)');
    expect(text).toContain('Tell them to unpack it into their own Civilization V MODS folder');
    expect(text).not.toMatch(/Workshop/);
  });

  it('lists the warnings under a fold instead of pointing at the preview', async () => {
    const warnings = [
      { severity: 'warning' as const, componentId: null, message: 'The unit icon was not found; a placeholder was made.' },
      { severity: 'warning' as const, componentId: null, message: 'The alpha icon is not square.' },
    ];
    const c = await mountApp(newProject('M', 'T'), { exportMod: () => Promise.resolve(report({ warnings })) });
    await exportNow(c);
    const toast = c.querySelector('.rj-toast')!;
    expect(toast.classList.contains('rj-warn')).toBe(true);
    expect(toast.querySelector('strong')!.textContent).toBe('Export done, with 2 warnings.');
    expect(toast.textContent).not.toMatch(/listed in the preview/);
    const fold = toast.querySelector<HTMLDetailsElement>('details.rj-disclosure')!;
    expect(fold.querySelector('summary')!.textContent).toBe('Details');
    expect(fold.open).toBe(false);
    expect(fold.querySelector('h3')!.textContent).toBe('The warnings');
    expect(Array.from(fold.querySelectorAll('li')).map((l) => l.textContent)).toEqual(warnings.map((w) => w.message));
  });

  it('says so when Open folder fails', async () => {
    const c = await mountApp(newProject('M', 'T'), {
      exportMod: () => Promise.resolve(report()),
      showFolder: () => Promise.reject(new Error('no file manager')),
    });
    await exportNow(c);
    await click(buttonByText(c.querySelector('.rj-toast')!, 'Open folder')!);
    await settle();
    expect(c.querySelector('.rj-toast [role=status]')!.textContent).toMatch(/^The folder could not be opened\. Open it from your file manager: \S/);
  });

  it('remembers the export profile for the next launch', async () => {
    const exportMod = vi.fn(() => Promise.resolve(null));
    const first = await mountApp(newProject('M', 'T'), { exportMod });
    const select = first.querySelector('.fc-export select') as HTMLSelectElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'no-art-test');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await unmountAll();
    const again = await mountApp(newProject('M', 'T'), { exportMod });
    expect((again.querySelector('.fc-export select') as HTMLSelectElement).value).toBe('no-art-test');
    await exportNow(again);
    expect((exportMod.mock.calls[0] as unknown[])[2]).toBe('no-art-test');
  });
});
