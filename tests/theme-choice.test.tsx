// @vitest-environment jsdom
/** Light, dark, or as the computer: chosen on the start page or under Settings, at once, and remembered. */
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { newProject } from '../src/core/factory';
import { SettingsStore } from '../src/main/settingsStore';
import type { Theme } from '../src/preload/api';
import { buttonByText, click, mountApp } from './support/renderer';

describe('light or dark', () => {
  it.each([['the start page', null], ['Settings, with a project open', newProject('M', 'T')]])('is chosen on %s', async (_where, project) => {
    const setTheme = vi.fn<(theme: Theme) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(project, { theme: () => Promise.resolve('system'), setTheme });
    const group = c.querySelector('.fc-theme')!;
    const on = () => [...group.querySelectorAll('button')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
    expect(on()).toEqual(['As the computer']);
    await click(buttonByText(group, 'Dark')!);
    expect(setTheme).toHaveBeenLastCalledWith('dark');
    expect(on()).toEqual(['Dark']);
    await click(buttonByText(group, 'As the computer')!);
    expect(setTheme).toHaveBeenLastCalledWith('system');
  });

  it('is kept in the settings, also a damaged file; anything else is as the computer', () => {
    const dir = mkdtempSync(join(tmpdir(), '5cam-theme-'));
    try {
      const file = join(dir, 'settings.json');
      const store = new SettingsStore(file, () => undefined);
      expect(store.theme()).toBe('system');
      store.setTheme('dark');
      store.setProjectsDir('/m');
      expect(new SettingsStore(file).theme()).toBe('dark');
      writeFileSync(file, readFileSync(file, 'utf8').replace(/\}\s*$/, ', "recen'));
      expect(store.theme()).toBe('dark');
      store.setTheme('system');
      expect(store.theme()).toBe('system');
      writeFileSync(file, '{"theme":"blue"}');
      expect(store.theme()).toBe('system');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
