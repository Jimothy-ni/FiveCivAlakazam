/**
 * Exactly the pixels export writes for a picture, for the editor's preview: the build's own steps in its order (shrink
 * a big image once to the largest size it is drawn at, keeping its shape; fit or crop, resize, frame: art/pictures.ts;
 * then encode as the project's Pictures setting says and decode: art/artFormat.ts, ddsCompressed.ts). Browser-safe:
 * the renderer runs it in a Web Worker (renderer/src/pictureWorker.ts). tests/art-pictures.test.ts checks it against
 * the file the build writes, byte for byte.
 */

import type { RgbaImage } from '../vendor/modules/image';
import { encodeArt, type PictureFiles } from './artFormat';
import { decodeDds } from './ddsCompressed';
import { exportPicture, pictureSize, shrinkKeepingShape, type PictureFit, type PictureKind } from './pictures';

export interface PicturePreviewRequest {
  kind: PictureKind;
  fit: PictureFit;
  setting: PictureFiles | undefined;
  /** The largest size the image is drawn at in the whole mod (generate/shared.ts largestDrawnSizes); its kind's size when unknown. */
  largest?: { w: number; h: number } | undefined;
}

export function picturePreview(src: RgbaImage, req: PicturePreviewRequest): RgbaImage {
  // Its size from the picture as imported (a painting's own shape; every other kind's fixed size), as the generators say it.
  const size = pictureSize(req.kind, src.width, src.height);
  const made = exportPicture(shrinkKeepingShape(src, req.largest ?? { w: size.width, h: size.height }), req.kind, req.fit, size);
  return decodeDds(encodeArt(made, req.kind, req.setting));
}
