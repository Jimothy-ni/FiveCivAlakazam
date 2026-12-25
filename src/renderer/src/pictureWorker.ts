/// <reference lib="webworker" />
/**
 * The picture preview's work, off the page's thread (PicturePicker.tsx): decode the imported PNG, run the build's own
 * steps (core/art/picturePreview.ts), and answer with a PNG data URL of the result. The PNG is decoded with no colour
 * conversion, as the export's decoder (pngjs) reads it; it then goes through a canvas, which can round the colours of
 * half-clear pixels a little, so there the preview can differ slightly from the export. Data URLs both ways: the page's
 * content policy allows `data:` images and no fetch.
 */

import { picturePreview, type PicturePreviewRequest } from '../../core/art/picturePreview';

interface Ask extends PicturePreviewRequest {
  id: number;
  /** The imported PNG, as a data URL. */
  dataUrl: string;
}

const scope = self as DedicatedWorkerGlobalScope;

scope.onmessage = async (e: MessageEvent<Ask>) => {
  const { id, dataUrl, ...req } = e.data;
  try {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const { width, height } = bitmap;
    let data: Uint8ClampedArray;
    try {
      const read = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
      if (!read) throw new Error('no 2d canvas');
      read.drawImage(bitmap, 0, 0);
      data = read.getImageData(0, 0, width, height).data;
    } finally {
      // Let go of the decoded picture now, not when the browser next collects it.
      bitmap.close();
    }
    const out = picturePreview({ width, height, data: new Uint8Array(data.buffer) }, req);
    const canvas = new OffscreenCanvas(out.width, out.height);
    const draw = canvas.getContext('2d');
    if (!draw) throw new Error('no 2d canvas');
    draw.putImageData(new ImageData(Uint8ClampedArray.from(out.data), out.width, out.height), 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const url = new FileReaderSync().readAsDataURL(blob);
    scope.postMessage({ id, url });
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
