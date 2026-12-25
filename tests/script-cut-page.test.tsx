// @vitest-environment jsdom
/** A map script that is plainly cut short is told as it is added, on its row and in Health (script-cut.test.ts has the rule). */
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { newProject } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { buttonByText, click, mountApp, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);

const GOOD = 'function GetMapScriptInfo()\n  return { Name = "Banks" }\nend\n\nfunction GeneratePlotTypes()\n  print("plots")\nend\n\nfunction AddFeatures()\n  print("features")\nend\n';

describe('Maps and media', () => {
  it('one plainly cut is told as it is added: where the adding is, above the files and on its closed row', async () => {
    let saved: ModProject | undefined;
    const c = await mountApp(newProject('Rivers', 'A'), {
      saveProject: (async (_d: string, p: ModProject) => { saved = p; }) as never,
      saveMedia: async (_d, name) => ({ id: name, fileName: `${name}.pack`, originalName: name, width: 0, height: 0 }),
    });
    await click(buttonByText(c.querySelector('.fc-side')!, /^Maps and media/)!);
    const files = [['Banks.lua', GOOD.slice(0, -20)], ['Rivers.lua', GOOD.replace('Banks', 'Rivers')]].map(([name, text]) => {
      const bytes = new TextEncoder().encode(text);
      return { name, size: bytes.length, arrayBuffer: async () => bytes.slice().buffer };
    });
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files } });
    await act(async () => { c.querySelector('.fc-file-drop')!.dispatchEvent(event); await new Promise((r) => setTimeout(r, 30)); });
    const row = (name: string) => c.querySelector<HTMLElement>(`[data-file="${name}"]`)!;
    expect(row('Banks.lua').querySelector('button')!.getAttribute('aria-expanded')).toBe('false');
    expect(row('Banks.lua').textContent).toMatch(/May be cut short/);
    expect(row('Rivers.lua').textContent).not.toMatch(/May be cut short/);
    expect(c.querySelector('main [role=status]')).toBeTruthy();
    expect([...c.querySelectorAll('[role=status]')].map((e) => e.textContent).join(' ')).toMatch(/Banks\.lua: added, but may be cut short/);
    const warnings = () => [...c.querySelectorAll('main p.rj-notice.rj-warn')].filter((e) => /opens a part it never closes/.test(e.textContent!));
    expect(warnings()).toHaveLength(1);
    // Health does not call such a mod ready.
    await click([...c.querySelectorAll<HTMLElement>('#preview [role=tab]')].find((t) => /^Health/.test(t.textContent!))!);
    expect(c.querySelector('#preview')!.textContent).toMatch(/Not ready yet\. Banks\.lua may be cut short/);
    expect(c.querySelector('#preview')!.textContent).not.toMatch(/You can export\./);
    await click(row('Banks.lua').querySelector('button')!);
    // Said once on the page, above the files, open or closed.
    expect(c.querySelector('#main')!.textContent!.match(/opens a part it never closes/g)).toHaveLength(1);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(saved!.pack!.files.map((f) => f.mapInfo!.open)).toEqual([true, undefined]);
    expect(Object.keys(saved!.assets[0]!)).not.toContain('script');
    // Taken out again: nothing speaks of it, nor of a warning that is not there.
    await click([...row('Banks.lua').querySelectorAll('button')].find((b) => /^Remove from mod/.test(b.textContent!))!);
    const sure = [...document.querySelectorAll<HTMLElement>('dialog button')].find((b) => /^Remove/.test(b.textContent!));
    if (sure) await click(sure);
    expect(row('Banks.lua')).toBeNull();
    expect(warnings()).toHaveLength(0);
    expect(c.querySelector('.fc-file-drop + [role=status]')!.textContent).toBe('');
  });
});
