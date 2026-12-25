// @vitest-environment jsdom
/**
 * The picture preview's cache and worker (renderer PicturePicker.tsx): a preview is made once per
 * image, kind, fit, Pictures setting and largest size, off the page's thread, and a return to the tab shows it at once;
 * the oldest go past 24; a failed one is tried again.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const posted: { id: number; dataUrl: string }[] = [];
let fail = false;
/** Whether a posted job is left unanswered, for the test to answer or break. */
let hold = false;
const workers: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  constructor() { workers.push(this); }
  terminate() { this.terminated = true; }
  postMessage(msg: { id: number; dataUrl: string }) {
    posted.push(msg);
    if (hold) return;
    queueMicrotask(() => this.onmessage?.({ data: fail ? { id: msg.id, error: 'no' } : { id: msg.id, url: `data:image/png;base64,${msg.id}` } } as MessageEvent));
  }
}

beforeAll(() => {
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('OffscreenCanvas', class {});
});
afterAll(() => vi.unstubAllGlobals());

describe('the preview cache', () => {
  it('makes each preview once; a new fit, setting or size is a new one; the 25th drops the oldest', async () => {
    vi.resetModules();
    const { askPreview } = await import('../src/renderer/src/PicturePicker');
    const cachedPreview = (...asked: Parameters<typeof askPreview>) => askPreview(...asked).made;
    const req = { kind: 'leaderScene' as const, fit: 'fit' as const, setting: undefined, largest: { w: 1600, h: 900 } };
    const a = await cachedPreview('a|fit', 'data:a', req);
    expect(a).toMatch(/^data:image\/png/);
    expect(await cachedPreview('a|fit', 'data:a', req)).toBe(a);
    expect(posted).toHaveLength(1);
    await cachedPreview('a|fill', 'data:a', { ...req, fit: 'fill' });
    expect(posted).toHaveLength(2);
    for (let i = 0; i < 24; i++) await cachedPreview(`k${i}`, 'data:k', req);
    expect(posted).toHaveLength(26);
    await cachedPreview('a|fit', 'data:a', req);
    expect(posted).toHaveLength(27);
    // The first import of the page's modules can take several seconds on a busy computer.
  }, 300_000);

  it('a preview that failed is made again next time', async () => {
    vi.resetModules();
    posted.length = 0;
    const { askPreview } = await import('../src/renderer/src/PicturePicker');
    const cachedPreview = (...asked: Parameters<typeof askPreview>) => askPreview(...asked).made;
    const req = { kind: 'map' as const, fit: 'fit' as const, setting: 'exact' as const };
    fail = true;
    expect(await cachedPreview('m', 'data:m', req)).toBeNull();
    fail = false;
    expect(await cachedPreview('m', 'data:m', req)).not.toBeNull();
    expect(posted).toHaveLength(2);
  });

  /** A fresh page module with a worker that answers only when the test says so. */
  async function held() {
    vi.resetModules();
    posted.length = 0;
    workers.length = 0;
    hold = true;
    return import('../src/renderer/src/PicturePicker');
  }
  const req = { kind: 'map' as const, fit: 'fit' as const, setting: undefined };
  const settled = () => new Promise((r) => setTimeout(r, 0));
  const broken = { preventDefault() {}, message: 'gone' } as unknown as ErrorEvent;

  it('a worker that breaks fails only the preview it was making, and a new one makes the rest', async () => {
    try {
      const { askPreview } = await held();
      const cachedPreview = (...asked: Parameters<typeof askPreview>) => askPreview(...asked).made;
      const first = cachedPreview('one', 'data:1', req);
      const second = cachedPreview('two', 'data:2', req);
      // Started, then failed: at start-up or mid-conversion, the page sees the same event.
      workers[0]!.onerror!(broken);
      expect(await first).toBeNull();
      expect(workers[0]!.terminated).toBe(true);
      expect(workers).toHaveLength(2);
      hold = false;
      workers[1]!.onmessage!({ data: { id: posted.at(-1)!.id, url: 'data:made' } } as MessageEvent);
      expect(await second).toBe('data:made');
      // The failed one is not kept: the next look tries again.
      expect(await cachedPreview('one', 'data:1', req)).toMatch(/^data:image/);
      // A late event from the broken worker changes nothing.
      workers[0]!.onerror!(broken);
      expect(workers).toHaveLength(2);
    } finally {
      hold = false;
    }
  });

  it('a worker that never starts answers every preview', async () => {
    try {
      const { askPreview } = await held();
      const cachedPreview = (...asked: Parameters<typeof askPreview>) => askPreview(...asked).made;
      const all = ['a', 'b', 'c'].map((k) => cachedPreview(k, 'data:' + k, req));
      for (let i = 0; i < 3; i++) workers.at(-1)!.onerror!(broken);
      expect(await Promise.all(all)).toEqual([null, null, null]);
    } finally {
      hold = false;
    }
  });

  it('makes one at a time and drops one nobody waits for any more', async () => {
    try {
      const { askPreview } = await held();
      const asks = ['a', 'b', 'c'].map((k) => askPreview(k, 'data:' + k, req));
      expect(posted.map((p) => p.dataUrl)).toEqual(['data:a']);
      asks[1]!.release();
      expect(await asks[1]!.made).toBeNull();
      workers[0]!.onmessage!({ data: { id: posted[0]!.id, url: 'data:made' } } as MessageEvent);
      await settled();
      expect(posted.map((p) => p.dataUrl)).toEqual(['data:a', 'data:c']);
      // Asked for again, it is made after all; one of two askers leaving does not drop it.
      const again = [askPreview('b', 'data:b', req), askPreview('b', 'data:b', req)];
      again[0]!.release();
      again[0]!.release();
      workers[0]!.onmessage!({ data: { id: posted[1]!.id, url: 'data:made' } } as MessageEvent);
      await settled();
      expect(posted.map((p) => p.dataUrl)).toEqual(['data:a', 'data:c', 'data:b']);
    } finally {
      hold = false;
    }
  });
});
