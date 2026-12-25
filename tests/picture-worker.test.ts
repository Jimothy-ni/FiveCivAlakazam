/** The preview worker lets go of each decoded picture, made or failed. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const posted: { id: number; url?: string; error?: string }[] = [];
const closed: string[] = [];
let failDrawing = false;
const scope = { onmessage: null as null | ((e: unknown) => Promise<void>), postMessage: (m: (typeof posted)[number]) => posted.push(m) };

beforeEach(async () => {
  posted.length = closed.length = 0;
  failDrawing = false;
  vi.stubGlobal('self', scope);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close: () => closed.push('bitmap') }));
  vi.stubGlobal('ImageData', class {});
  vi.stubGlobal('FileReaderSync', class { readAsDataURL() { return 'data:image/png;base64,ok'; } });
  vi.stubGlobal('OffscreenCanvas', class {
    constructor(readonly width: number, readonly height: number) {}
    getContext() {
      return {
        drawImage() { if (failDrawing) throw new Error('no room'); },
        getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
      };
    }
    async convertToBlob() { return new Blob([]); }
  });
  vi.resetModules();
  await import('../src/renderer/src/pictureWorker');
});
afterEach(() => vi.unstubAllGlobals());

const ask = (id: number) => scope.onmessage!({ data: { id, dataUrl: 'data:image/png;base64,AAAA', kind: 'map', fit: 'fit', setting: undefined, largest: { w: 360, h: 412 } } });

it('closes the decoded picture after a preview and after a failure, and answers both', async () => {
  await ask(1);
  expect(posted).toEqual([{ id: 1, url: 'data:image/png;base64,ok' }]);
  expect(closed).toHaveLength(1);
  failDrawing = true;
  await ask(2);
  expect(posted[1]).toEqual({ id: 2, error: 'no room' });
  expect(closed).toHaveLength(2);
});
