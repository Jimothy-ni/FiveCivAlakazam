/**
 * A picture dropped or pasted on any picture box (an icon, a portrait, a full picture): it is made a PNG, saved in the
 * project and put in the box, or the box says why not.
 */

import { useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { flushSync } from 'react-dom';
import type { ArtAsset } from '../../core/types';
import { tooManyPixels, tooManyPixelsIn } from '../../core/art/pictureHeader';
import { stillOpen, trackFile } from './exportsInFlight';
import { saveProblem } from './saveProblem';
import { useSayIfGone } from './sayIfGone';
import { useAppState } from './state';
import { quotedName } from '../../core/format';

class PictureProblem extends Error {}

/** For a picture that was read meanwhile: put in place only over the one that was there (`was`); `done` says whether it was. */
export interface Over {
  was: string | null;
  done?: boolean;
}

/** Keep PNG pixels intact. For camera pictures, use the browser's orientation-aware decoder. */
async function picturePng(file: File): Promise<Uint8Array> {
  if (file.size > 64 * 1024 * 1024) throw new PictureProblem('Choose a picture under 64 MB.');
  // Before it is decoded: too large a one would take the page down with it.
  const large = await tooManyPixelsIn(file);
  if (large) throw new PictureProblem(large);
  if (file.type === 'image/png') return new Uint8Array(await file.arrayBuffer());
  if (file.type !== 'image/jpeg' && file.type !== 'image/webp') throw new PictureProblem('Choose a PNG, JPEG or WebP picture.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new PictureProblem('This picture could not be opened. Try another JPEG, WebP or PNG.');
  });
  try {
    const larger = tooManyPixels(bitmap);
    if (larger) throw new PictureProblem(larger);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PictureProblem('Could not convert this picture. Try a smaller one.');
    ctx.drawImage(bitmap, 0, 0);
    const png = await canvas.convertToBlob({ type: 'image/png' });
    return new Uint8Array(await png.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

/** The box's handlers, what it is doing and what went wrong. `name`: the box, in words; `onStart`: a picture is on its way, so what was said of the one before goes. */
export function usePictureDrop(name: string, assetId: string | null, onChange: (id: string, asset: ArtAsset, over: Over) => void, onStart: () => void) {
  const { state, dispatch } = useAppState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sayIfGone = useSayIfGone();

  // A slow picture lands where it was meant to, though its tab or item was left meanwhile, but never over another
  // picture chosen there since, and never in another project.
  const request = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    setBusy(false);
    setError('');
    return () => { request.current = null; };
  }, [state.session, name, assetId]);

  async function add(files: FileList): Promise<string | void> {
    if (!state.projectDir) return;
    onStart();
    if (busy) return void setError('The picture before is still being added. Add this one when it is done.');
    const file = files[0];
    if (!files.length) return void setError('No picture file came with that. Save the picture on your computer first, then drop the file here.');
    if (!file || files.length !== 1) return void setError('Choose one picture at a time.');
    const current = Symbol();
    request.current = current;
    setError('');
    setBusy(true);
    try {
      const bytes = await picturePng(file);
      const asset = await window.fiveCam.saveMedia(state.projectDir, file.name, bytes, 'png');
      if (!stillOpen(state.session)) return;
      const over: Over = { was: assetId };
      flushSync(() => {
        dispatch({ type: 'addAsset', asset, session: state.session });
        onChange(asset.id, asset, over);
      });
      if (over.done === false) throw new PictureProblem(`It was not added to ${quotedName(name)}: another picture was chosen there meanwhile, or the item was deleted.`);
    } catch (err) {
      const words = err instanceof PictureProblem ? err.message :
        saveProblem(err, 'Could not import this picture. Check the picture and the project folder, then try again.');
      if (current === request.current) setError(words);
      else setError(`${file.name}: ${words}`);
      sayIfGone(`${file.name}: ${words}`);
      return `${file.name}: ${words}`;
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  const take = (files: FileList) => trackFile(add(files));
  return {
    busy,
    error,
    add: take,
    on: {
      onDragOver: (e: DragEvent) => e.preventDefault(),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        // Text or a link dragged from elsewhere holds no file: said, never passed over.
        take(e.dataTransfer.files);
      },
      onPaste: (e: ClipboardEvent) => {
        if (!e.clipboardData.files.length) return;
        e.preventDefault();
        take(e.clipboardData.files);
      },
    },
  };
}
