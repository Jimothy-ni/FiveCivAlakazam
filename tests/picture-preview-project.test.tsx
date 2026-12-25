// @vitest-environment jsdom
/**
 * A copy of a project keeps its pictures' ids: a picture replaced in the copy is previewed as itself, not as the first
 * project's.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { newCivilization, newProject } from '../src/core/factory';
import { buttonByText, click, mountApp, unmountAll, wait } from './support/renderer';

class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  terminate() {}
  postMessage(msg: { id: number; dataUrl: string }) {
    queueMicrotask(() => this.onmessage?.({ data: { id: msg.id, url: msg.dataUrl.replace('in', 'out') } } as MessageEvent));
  }
}
beforeAll(() => {
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('OffscreenCanvas', class {});
});
afterAll(() => vi.unstubAllGlobals());

async function shown(bytes: string) {
  const p = newProject('Copy', 'T');
  const civ = newCivilization('Atlantis');
  p.assets.push({ id: 'scene', fileName: 'scene.png', originalName: 'leader.png', width: 1600, height: 900 });
  civ.ext.leader.assets = { scene: 'scene' };
  p.components.push(civ);
  const c = await mountApp(p, { readAssetDataUrl: async () => `data:in/${bytes}` });
  await click(buttonByText(c.querySelector('.fc-side')!, /Atlantis/)!);
  await wait(20);
  const src = c.querySelector<HTMLImageElement>('.fc-picture-preview img')!.getAttribute('src');
  await unmountAll();
  return src;
}

it('shows each project’s own picture under one id and one size', async () => {
  expect(await shown('AAAA')).toBe('data:out/AAAA');
  expect(await shown('BBBB')).toBe('data:out/BBBB');
  expect(await shown('AAAA')).toBe('data:out/AAAA');
});
