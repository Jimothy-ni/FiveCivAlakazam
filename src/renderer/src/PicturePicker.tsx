/**
 * A full picture's picker (art/pictures.ts: Dawn of Man, leader still, wonder, map, a Great Work's painting): the image
 * picker, then, once a picture is imported, how a picture of another shape is made to the kind's ("Fit inside (black
 * bars)" or "Fill (crop the edges)", with the part to keep), and a preview of exactly what export writes (made to shape,
 * resized, framed, and compressed as the project's Pictures setting says), which opens full size in a dialog. A
 * painting keeps its own shape: no fit choice, its preview at the size it is written at.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Over } from './pictureDrop';
import type { ArtAsset } from '../../core/types';
import { fitChoices, fitWords, PICTURE_FITS, pictureSize, pictureTooSmall, PICTURES, shapeOf, sizeWordsFor, type PictureFit, type PictureKind } from '../../core/art/pictures';
import type { PicturePreviewRequest } from '../../core/art/picturePreview';
import { largestDrawnSizes } from '../../core/generate/shared';
import { IconPicker, Select, useModalDialog } from './ui';
import { useAppState } from './state';
import { useAnalysis } from './analysis';
import { Terms } from './terms';

// ---------------------------------------------------------------- the preview's work: a worker, and a cache

/** One preview: asked for once per key, however many places show it. */
interface Job {
  id: number;
  key: string;
  dataUrl: string;
  req: PicturePreviewRequest;
  /** How many still wait for it. */
  wanted: number;
  made: Promise<string | null>;
  done: (url: string | null) => void;
}

/** The worker that makes previews, started on first use and again after it breaks; null where the page has none (a test page). */
let worker: Worker | null | undefined;
let nextId = 1;
/** The one job with the worker, and those after it: a decoded picture can take hundreds of MB, so never two at once. */
let running: Job | undefined;
const queue: Job[] = [];

function previewWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return (worker = null);
  try {
    const made = new Worker(new URL('./pictureWorker.ts', import.meta.url), { type: 'module' });
    made.onmessage = (e: MessageEvent<{ id: number; url?: string; error?: string }>) => {
      if (e.data.id === running?.id) finish(e.data.url ?? null);
    };
    // It could not start, or broke at its work: it will never answer, so the job it had fails and the next gets a new one.
    const broke = () => {
      if (worker !== made) return;
      made.terminate();
      worker = undefined;
      finish(null);
    };
    made.onerror = broke;
    made.onmessageerror = broke;
    worker = made;
  } catch {
    worker = null;
  }
  return worker;
}

function finish(url: string | null) {
  const job = running;
  running = undefined;
  job?.done(url);
  startNext();
}

function startNext() {
  while (!running && queue.length) {
    const job = queue.shift()!;
    const w = previewWorker();
    if (!w) {
      job.done(null);
      continue;
    }
    running = job;
    w.postMessage({ id: job.id, dataUrl: job.dataUrl, ...job.req });
    job.dataUrl = '';
  }
}

/**
 * Previews made, newest last, by everything they depend on (the image's own bytes, its kind, fit, the Pictures setting,
 * the largest size it is drawn at): a return to a tab shows them at once instead of making them again. At most
 * {@link CACHE_SIZE}; data URLs, so dropping one frees it.
 */
const CACHE_SIZE = 24;
const cache = new Map<string, Job>();

/**
 * The preview's data URL, made once per key (null where it cannot be made), and `release` for a place that no longer
 * shows it: a preview not started yet that nobody waits for is dropped.
 */
export function askPreview(key: string, dataUrl: string, req: PicturePreviewRequest): { made: Promise<string | null>; release: () => void } {
  let job = cache.get(key);
  if (job) {
    cache.delete(key);
    cache.set(key, job);
  } else {
    if (!previewWorker()) return { made: Promise.resolve(null), release: () => undefined };
    let done!: Job['done'];
    const made = new Promise<string | null>((resolve) => { done = resolve; });
    const fresh: Job = { id: nextId++, key, dataUrl, req, wanted: 0, made, done: (url) => {
      // A failed one is not kept, so the next look tries again.
      if (url === null && cache.get(key) === fresh) cache.delete(key);
      done(url);
    } };
    job = fresh;
    cache.set(key, job);
    queue.push(job);
    startNext();
    while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  }
  const asked = job;
  asked.wanted++;
  let released = false;
  return {
    made: asked.made,
    release: () => {
      if (released) return;
      released = true;
      const at = --asked.wanted === 0 ? queue.indexOf(asked) : -1;
      if (at < 0) return;
      queue.splice(at, 1);
      asked.done(null);
    },
  };
}

/**
 * A short stand-in for an image's bytes (a 53-bit string hash and its length). The asset's id is not enough: a
 * copy of a project keeps the ids, and its pictures may have been replaced.
 */
function contentMark(dataUrl: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < dataUrl.length; i++) {
    const c = dataUrl.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${dataUrl.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
}

/** What export writes for this picture, as a data URL, made off the page's thread (pictureWorker.ts) and kept (above). */
function useExported(asset: ArtAsset, dataUrl: string | null, kind: PictureKind, fit: PictureFit): { url: string | null; failed: boolean } {
  const { state } = useAppState();
  const setting = state.project?.properties.pictureFiles;
  // The largest size the image is drawn at in the whole mod, as the build shrinks it (generate/shared.ts).
  const generated = useAnalysis().analysis?.generated;
  const drawn = generated ? largestDrawnSizes(generated).get(asset.id) : undefined;
  const size = pictureSize(kind, asset.width, asset.height);
  const largest = drawn ?? { w: size.width, h: size.height };
  const mark = useMemo(() => (dataUrl ? contentMark(dataUrl) : ''), [dataUrl]);
  const key = [mark, kind, fit, setting ?? '', `${largest.w}x${largest.h}`].join('|');
  const [out, setOut] = useState<{ key: string; url: string | null; failed: boolean } | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!dataUrl) return;
    const { made, release } = askPreview(key, dataUrl, { kind, fit, setting, largest });
    void made.then((url) => {
      if (!cancelled) setOut({ key, url, failed: url === null && worker !== null });
    });
    return () => {
      cancelled = true;
      release();
    };
    // `largest` is a new object each render; its size is in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, dataUrl]);
  return out && out.key === key ? out : { url: null, failed: false };
}

export function PicturePicker({
  kind,
  what,
  assetId,
  fit,
  onChange,
  onFit,
}: {
  kind: PictureKind;
  /** Its box's label ("Map picture"): names its buttons, its fit box and its preview. */
  what: string;
  assetId: string | null;
  /** Its fit as stored (absent: fit inside); a value that is not a choice is shown so it can be reset. */
  fit: string | undefined;
  /** A new picture, or none. `keepFit`: the fit chosen still fits it (a picture of the same shape as the last). */
  onChange: (assetId: string | null, keepFit: boolean, over?: Over) => void;
  onFit: (fit: PictureFit) => void;
}) {
  const { state } = useAppState();
  const before = state.project?.assets.find((a) => a.id === assetId);
  const input = useRef<HTMLInputElement>(null);
  const change = (id: string | null, imported?: ArtAsset, over?: Over) => {
    // Keep the chosen side only when the new picture still needs cropping along the same axis.
    const shape = imported && shapeOf(imported.width, imported.height, kind);
    onChange(id, !!id && !!before && shape !== 'same' && shape === shapeOf(before.width, before.height, kind), over);
  };
  return (
    <IconPicker
      what={what}
      assetId={assetId}
      onChange={change}
      hint="Drop a picture here. To paste one, press Tab until a button here is outlined, then press Ctrl+V."
      importMore={(add, busy) => (
        <>
          <input hidden type="file" accept="image/jpeg,image/webp,image/png" ref={input} aria-label={`Picture file for ${what}`}
            onChange={(e) => {
              if (e.target.files?.length) add(e.target.files);
              e.target.value = '';
            }}
          />
          <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Choose JPEG or WebP for ${what}…`}
            disabled={busy} onClick={() => input.current?.click()}>
            JPEG or WebP…
          </button>
        </>
      )}
      extra={(asset, dataUrl) => <PictureMore kind={kind} what={what} asset={asset} dataUrl={dataUrl} stored={fit} onFit={onFit} />}
    />
  );
}

function PictureMore({ kind, what, asset, dataUrl, stored, onFit }: { kind: PictureKind; what: string; asset: ArtAsset; dataUrl: string | null; stored: string | undefined; onFit: (fit: PictureFit) => void }) {
  const shape = shapeOf(asset.width, asset.height, kind);
  const valid = (PICTURE_FITS as readonly string[]).includes(stored ?? 'fit');
  const fit: PictureFit = valid ? ((stored ?? 'fit') as PictureFit) : 'fit';
  const exported = useExported(asset, dataUrl, kind, fit);
  const [open, setOpen] = useState(false);
  const spec = PICTURES[kind];
  // The size it is written at: its kind's, or a painting's own (its shape kept).
  const size = pictureSize(kind, asset.width, asset.height);
  const sized = sizeWordsFor(kind, asset.width, asset.height);
  const how = fitWords(asset.width, asset.height, kind, fit);
  // Where the preview cannot be made (no worker), the imported picture is shown the way the fit places it.
  const approx = { objectFit: fit === 'fit' ? 'contain' : 'cover', objectPosition: fit === 'fill-start' ? 'left top' : fit === 'fill-end' ? 'right bottom' : 'center' } as const;
  // Its choice is shown whenever it matters (another shape) or a fit is stored (so it can always be reset).
  const showFit = shape !== 'same' || stored !== undefined;
  const choices = shape === 'same'
    ? [
        { value: 'fit', label: 'Fit inside (the picture has the right shape: nothing to fit)' },
        // Kept from a picture of another shape: shown as it is, so the other can be picked.
        ...(valid && fit !== 'fit' ? [{ value: fit, label: 'Crop to fill (the picture has the right shape: nothing to crop)' }] : []),
      ]
    : fitChoices(shape, !!PICTURES[kind].overlay);
  return (
    <div className="fc-picture">
      {showFit && (
        <label className="fc-picture-fit">
          <span>{shape === 'same' ? 'How it fills the picture' : `Not the ${sized} shape: how it fills the picture`}</span>
          <Select
            label={`How ${what} fills its shape`}
            value={valid ? fit : ''}
            options={choices}
            {...(valid ? {} : { allowEmpty: `“${stored}”, not a choice: pick one` })}
            onChange={(v) => v && onFit(v as PictureFit)}
          />
        </label>
      )}
      <span className="fc-note">
        <Terms>As exported: {sized}
        {how ? `, ${how}` : ''}
        {spec.frame ? ', in the game’s rounded frame' : ''}.
        {pictureTooSmall(asset.width, asset.height, kind, fit) ? ' Smaller than that, so it is enlarged and looks soft.' : ''}</Terms>
      </span>
      {(exported.url || dataUrl) && (
        <button type="button" className="fc-picture-preview rj-checker" style={{ aspectRatio: `${size.width} / ${size.height}` }} aria-label={`Enlarge ${what} as exported`} onClick={() => setOpen(true)}>
          {exported.url ? <img src={exported.url} alt="" /> : <img src={dataUrl ?? ''} alt="" style={approx} />}
        </button>
      )}
      <span role="status" className={exported.failed ? 'rj-notice rj-bad' : 'rj-visually-hidden'}>
        {exported.failed && 'The exported preview could not be made. Check the picture after export.'}
      </span>
      {open && <PictureDialog title={`${what} as exported, ${sized}`} url={exported.url ?? dataUrl ?? ''} approx={exported.url ? undefined : approx} size={size} onClose={() => setOpen(false)} />}
    </div>
  );
}

/**
 * The picture full size (up to the window), in a modal dialog: Close is focused first; Escape and Close close
 * it, and focus goes back to the preview that opened it (read before Close's autoFocus moves it, as ConfirmDialog does).
 */
function PictureDialog({ title, url, approx, size, onClose }: { title: string; url: string; approx?: React.CSSProperties | undefined; size: { width: number; height: number }; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useModalDialog(ref);
  return (
    <dialog
      ref={ref}
      className="rj-dialog fc-picture-dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2>{title}</h2>
      <div className="fc-picture-full rj-checker" style={{ '--picture-width': size.width, '--picture-height': size.height } as React.CSSProperties}>
        <img src={url} alt={title} style={approx} />
      </div>
      <div className="rj-actions">
        <button type="button" className="rj-btn rj-quiet" autoFocus onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
