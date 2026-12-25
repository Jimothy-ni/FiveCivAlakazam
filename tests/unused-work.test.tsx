// @vitest-environment jsdom
/**
 * A recording open in its editor and not used yet is kept when its tab, its part or the page is left, and closing the
 * window or the project asks before it is lost (src/renderer/src/unusedWork.ts); so is a picture being drawn asked about.
 */
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FailedMeanwhile } from '../src/core/failureWords';
import { newProject, newUnit } from '../src/core/factory';
import { encodeClip, type Channels, type SoundEdit } from '../src/core/art/soundEdit';
import { closeQuestionText } from '../src/main/closeGuard';
import { tab } from './support/clonedEditor';
import { buttonByText, click, mountApp, typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const tick = (ms = 220) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

beforeEach(() => {
  vi.stubGlobal('Audio', class {
    duration = 1;
    onloadedmetadata?: () => void;
    set src(_url: string) { this.onloadedmetadata?.(); }
    removeAttribute() {}
    load() {}
  });
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() { return { numberOfChannels: 1, getChannelData: () => new Float32Array(44100).fill(0.5) }; }
  });
  vi.stubGlobal('Worker', class {
    samples!: Channels;
    onmessage?: (event: object) => void;
    postMessage(data: { channels: Channels } | { edit: SoundEdit; id: number }) {
      if ('channels' in data) this.samples = data.channels;
      else if ('edit' in data && this.samples) this.onmessage?.({ data: { id: data.id, bytes: encodeClip(this.samples, data.edit) } });
    }
    terminate() {}
  });
  vi.stubGlobal('URL', class extends URL {
    static override createObjectURL = () => 'blob:sound';
    static override revokeObjectURL = () => undefined;
  });
});
afterEach(async () => { await unmountAll(); vi.unstubAllGlobals(); });

async function open() {
  let onClose!: () => Promise<boolean | FailedMeanwhile>;
  const closeProject = vi.fn(() => Promise.resolve());
  const project = newProject('Rivers', 'T');
  project.components.push(newUnit('Tiger'), newUnit('Otter'));
  const saveMedia = vi.fn(async (_d: string, originalName: string) => ({ id: 'one', fileName: 'one.wav', originalName, duration: 1, width: 0, height: 0 }));
  const c = await mountApp(project, { closeProject, saveMedia: saveMedia as never, onCloseRequest: (h) => { onClose = h; return () => undefined; } });
  const side = c.querySelector<HTMLElement>('#side')!;
  const go = (name: RegExp) => click(buttonByText(side, name)!);
  await go(/^Tiger/);
  const tabs = [...c.querySelectorAll<HTMLElement>('#main [role=tab]')].map((t) => t.textContent!.trim());
  const sounds = async () => {
    for (const t of tabs) {
      await tab(c, t);
      if (c.querySelector('#main .fc-sound-drop, #main .fc-sound-edit')) return;
    }
    throw new Error('no box for a recording');
  };
  await sounds();
  const drop = async () => {
    const e = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'dataTransfer', { value: { files: [{ name: 'howl.wav', size: 72, arrayBuffer: async () => new ArrayBuffer(72) }] } });
    await act(async () => { c.querySelector('#main .fc-sound-drop')!.dispatchEvent(e); });
    await tick();
  };
  const closeWindow = async () => { let said: unknown; await act(async () => { said = await onClose(); }); return said; };
  const start = () => c.querySelector<HTMLInputElement>('#main .fc-sound-edit input[aria-label*="Start in seconds"]')!;
  return { c, go, tabs, sounds, drop, closeWindow, start, closeProject, saveMedia };
}
const WORDS = /^The recording “howl\.wav”, for “.+” of “Tiger”, is open in its editor and not used yet\.$/;

it('is there again, as it was cut, after another tab, another part and a page', async () => {
  const { c, go, tabs, sounds, drop, start } = await open();
  await drop();
  await typeInto(start(), '0.25');
  await tick();
  await tab(c, tabs[0]!);
  expect(c.querySelector('.fc-sound-edit')).toBeNull();
  for (const away of [async () => undefined, () => go(/^Otter/), () => go(/^Game rules/)]) {
    await away();
    await go(/^Tiger/);
    await sounds();
    await tick();
    expect(start().value).toBe('0.25');
    // Drawn again, it does not take the focus from the tab.
    expect(document.activeElement?.className).not.toContain('fc-sound-edit');
  }
  // The other unit's box has none of it.
  await go(/^Otter/);
  await sounds();
  expect(c.querySelector('#main .fc-sound-edit')).toBeNull();
});

it('closing asks: the window, and the project, which closes without it only when told to', async () => {
  const { c, tabs, drop, closeWindow, closeProject } = await open();
  await drop();
  const words = { words: expect.stringMatching(WORDS) as string, exported: false, unused: true };
  expect(await closeWindow()).toEqual(words);
  await tab(c, tabs[0]!);
  expect(await closeWindow()).toEqual(words);
  await click(buttonByText(c, 'Close project')!);
  await tick(60);
  expect(closeProject).not.toHaveBeenCalled();
  const dialog = () => document.querySelector<HTMLElement>('dialog[open]')!;
  expect(dialog().textContent).toMatch(/^Close the project anyway\?The recording “howl\.wav”.* not used yet\. Everything else is saved\. Keep the project open to go back to it\./);
  await click(buttonByText(dialog(), 'Keep the project open')!);
  await click(buttonByText(c, 'Close project')!);
  await tick(60);
  await click(buttonByText(dialog(), 'Close the project')!);
  await tick(60);
  expect(closeProject).toHaveBeenCalledTimes(1);
});

it('nothing is asked once it is used, cancelled, only listened to, or its part is deleted', async () => {
  const { c, drop, closeWindow, start } = await open();
  await drop();
  await click(c.querySelector('[aria-label^="Use recording for"]')!);
  await tick();
  expect(await closeWindow()).toBe(true);
  vi.stubGlobal('fiveCam', { ...window.fiveCam, readAssetDataUrl: async () => 'data:audio/wav;base64,AAAA' });
  Object.assign(window.fiveCam, { readAssetDataUrl: async () => 'data:audio/wav;base64,AAAA' });
  await click(c.querySelector('[aria-label^="Listen to or edit"]')!);
  await tick();
  expect(await closeWindow()).toBe(true);
  await typeInto(start(), '0.25');
  await tick();
  expect(await closeWindow()).toMatchObject({ unused: true, words: expect.stringMatching(WORDS) as string });
  await click(c.querySelector('[aria-label^="Cancel editing"]')!);
  expect(await closeWindow()).toBe(true);
  // Its part deleted, there is no box to go back to; with Undo there is.
  await drop();
  await click(buttonByText(c.querySelector('#main')!, /^Delete/)!);
  const sure = document.querySelector<HTMLElement>('dialog[open]');
  if (sure) await click(buttonByText(sure, /^Delete/)!);
  expect(await closeWindow()).toBe(true);
  await click(buttonByText(c.querySelector('#main')!, /^Undo/)!);
  expect(await closeWindow()).toMatchObject({ unused: true });
});

it('the window’s question says what is open and how to go back to it', () => {
  const { message, detail, buttons } = closeQuestionText('file', false, { words: 'The recording “howl.wav” is open.', exported: false, unused: true });
  expect([message, detail, buttons]).toEqual(['Not everything is in your mod yet.', 'The recording “howl.wav” is open. Everything else is saved. Keep the window open to go back to it.', ['Keep the window open', 'Close the window']]);
});

it('a picture being drawn is asked about once something of it was chosen', async () => {
  const { c, tabs, closeWindow } = await open();
  await tab(c, tabs.find((t) => /pictures|icon|art/i.test(t)) ?? tabs[0]!);
  for (const t of tabs) {
    if (c.querySelector('#main .fc-design button')) break;
    await tab(c, t);
  }
  const design = c.querySelector<HTMLButtonElement>('#main .fc-design button')!;
  await click(design);
  expect(await closeWindow()).toBe(true);
  await click(document.querySelector('.fc-studio .fc-motifs button[aria-pressed="false"]')!);
  expect(await closeWindow()).toMatchObject({ unused: true, words: expect.stringMatching(/^The picture for “.+” of “Tiger” is open in “Design .+” and not used yet\.$/) as string });
  await click(buttonByText(document.querySelector('.fc-studio')!, 'Cancel')!);
  expect(await closeWindow()).toBe(true);
});
