import { saveProblem } from './saveProblem';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { tooManyPixels, tooManyPixelsIn } from '../../core/art/pictureHeader';
import { UNNAMED, useUnusedPicture } from './unusedWork';
import { trackFile } from './exportsInFlight';
import { Checkbox, parseHex, toHex, ColorInput, useModalDialog } from './ui';
import { isNew, withAsset, type ModComponent, type RGBColor } from '../../core/types';
import { assessSymbolSource, deriveWhiteSymbol, iconSet } from '../../core/vendor/domains/civ5/alpha-icon';
import { useListSearch } from './listSearch';
import { useAppState, type ItemPatch } from './state';
import { drawEmblem, motifs, type EmblemOptions } from './emblem';
import './iconDesigner.css';
import { Terms } from './terms';
import { UndoNote, useReplaced } from './editors/shared/choiceUndo';

type Palette = { primaryColor: RGBColor; secondaryColor: RGBColor };
type Props = {
  pair: boolean;
  currentSymbol?: string | undefined;
  portrait: boolean;
  symbol: boolean;
  label: string;
  colours: Palette | undefined;
  assetId: string | undefined;
  onApply: (id: string, alpha?: string, palette?: Palette) => void;
};
const defaults = { x: 0, y: 0, scale: 1 };
const secondary = 'rj-btn rj-secondary rj-small';

function png(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) =>
    blob ? resolve(blob) : reject(new Error('Could not make the icon.')), 'image/png'))
    .then(async (blob) => new Uint8Array(await blob.arrayBuffer()));
}

function extract(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  const height = canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  const rgba = { width, height, data: new Uint8Array(pixels.data.buffer) };
  const remove = assessSymbolSource(rgba).recommended === 'contrast';
  pixels.data.set(deriveWhiteSymbol(rgba, { mode: 'contrast' }).image.data);
  ctx.putImageData(pixels, 0, 0);
  return { image, cutout: canvas, remove };
}

const SYMBOL_REMOVED = Symbol('separate map symbol');

/** Apply the civilization artwork and palette in one edit. An omitted mask keeps the existing one. */
export function CivilizationIcon({ civ, label, update }: {
  civ: ModComponent;
  label: string;
  update: (patch: ItemPatch<ModComponent>) => void;
}) {
  const { state } = useAppState();
  const alpha = civ.assets.alphaIcon;
  const currentSymbol = alpha ? state.project?.assets.find(a => a.id === alpha)?.originalName ?? 'Saved map symbol' : undefined;
  const fresh = isNew(civ, 'civilization');
  // Offered here, where it was pressed: the symbol's own box is in a fold below that may be closed.
  const removed = useReplaced<{ alphaIcon?: string | undefined }>(SYMBOL_REMOVED, { alphaIcon: alpha });
  return <>
    <IconDesigner pair portrait={false} symbol={false} label={label} assetId={civ.assets.icon}
      colours={fresh ? civ.ext : undefined} currentSymbol={currentSymbol}
      onApply={(id, symbol, palette) => {
        update((now) => {
          const assets = withAsset(now.assets, 'icon', id);
          if (symbol) assets.alphaIcon = symbol;
          return isNew(now, 'civilization') && palette ? { assets, ext: { ...now.ext, ...palette } } : { assets };
        });
      }} />
    {currentSymbol && <div className="fc-note fc-symbol-note" aria-live="polite">
      <span>Map symbol · {currentSymbol}. Replacing the colour image alone keeps this symbol.</span>
      {civ.assets.icon && <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => {
        removed.replace({ alphaIcon: undefined }, 'The separate map symbol was removed.');
        update({ assets: withAsset(civ.assets, 'alphaIcon', null) });
      }}>Remove separate symbol and use a white version of this icon</button>}
    </div>}
    <UndoNote said={removed.said} button="Undo: put back the map symbol" onUndo={(button) => {
      button.closest('.rj-field')?.querySelector<HTMLElement>('button:not(.rj-help)')?.focus();
      const back = removed.back().alphaIcon;
      if (back) update((now) => ({ assets: withAsset(now.assets, 'alphaIcon', back) }));
    }} />
  </>;
}

export function IconDesigner(props: Props) {
  const [open, setOpen] = useState(false);
  const title = props.pair ? 'Design civilization icon' : props.symbol ? 'Design symbol' : props.portrait ? 'Frame portrait' : 'Design icon';
  return (
    <div className="fc-design">
      <button type="button" className={secondary} aria-label={title + ' for ' + props.label} onClick={() => setOpen(true)}>{title}…</button>
      {open && <Studio {...props} title={title} close={() => setOpen(false)} />}
    </div>
  );
}

function Studio({ pair, currentSymbol, symbol, portrait, assetId, colours, onApply, title, label, close }: Props & { title: string; close: () => void }) {
  const { state, dispatch } = useAppState();
  const dialog = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLCanvasElement>(null);
  const small = useRef<HTMLCanvasElement>(null);
  const white = useRef<HTMLCanvasElement>(null);
  const choose = useRef<HTMLInputElement>(null);
  const existing = state.project?.assets.find((a) => a.id === assetId);
  const draft = existing?.emblem;
  const saved = draft && Object.hasOwn(motifs, draft.motif) &&
    [draft.x, draft.y, draft.scale].every(Number.isFinite) &&
    Math.abs(draft.x) <= 0.5 && Math.abs(draft.y) <= 0.5 && draft.scale >= 0.25 && draft.scale <= 2.5 &&
    [draft.background, draft.foreground].every((c) => /^#[0-9a-f]{6}$/i.test(c)) &&
    (symbol ? draft.style === 'symbol' : !portrait && (['medallion', 'flat'].includes(draft.style) ||
      (!pair && ['portrait', 'square'].includes(draft.style)))) ? draft : undefined;
  const [keepSymbol, setKeepSymbol] = useState(false);
  const { shown: visible, search } = useListSearch(Object.entries(motifs), 'Find a symbol', ([name]) => name);
  const [motif, setMotif] = useState(saved?.motif ?? 'Sun');
  const [source, setSource] = useState<ReturnType<typeof extract>>();
  const [style, setStyle] = useState<EmblemOptions['style']>(saved?.style ?? (symbol ? 'symbol' : portrait ? 'portrait' : 'medallion'));
  const [placement, setPlacement] = useState(saved ? { x: saved.x, y: saved.y, scale: saved.scale } : defaults);
  const [background, setBackground] = useState(colours ? toHex(colours.primaryColor) : saved?.background ?? '#153f65');
  const [foreground, setForeground] = useState(colours ? toHex(colours.secondaryColor) : saved?.foreground ?? '#ffdb83');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [blank, setBlank] = useState(false);
  const photo = style === 'portrait' || style === 'square';
  const drag = useRef<{ x: number; y: number } | null>(null);
  const options = useMemo<EmblemOptions>(() => ({
    ...placement, style, motif, background, foreground,
    source: source && !photo && source.remove ? source.cutout : source?.image,
  }), [placement, style, motif, background, foreground, source, photo]);

  // The window can be closed with this open: it is asked about when something was drawn.
  const drawn = JSON.stringify([motif, style, placement, background, foreground]);
  const [start] = useState(drawn);
  const part = state.project?.components.find((c) => c.id === state.selection);
  useUnusedPicture(state.selection, source || drawn !== start ? `The picture for “${label}” of “${part?.name.trim() || UNNAMED}” is open in “${title}” and not used yet.` : null);

  useModalDialog(dialog);

  useEffect(() => {
    const canvas = main.current!;
    if (!canvas.getContext('2d')) return;
    drawEmblem(canvas, options);
    // Shrunk as the export shrinks it: a canvas does it in one step, which broke thin rays and the rim.
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const icon = iconSet({ width: canvas.width, height: canvas.height, data: new Uint8Array(pixels.data.buffer) }, [32]).get(32)!;
    small.current!.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(icon.data), 32, 32), 0, 0);
    const mask = white.current!;
    drawEmblem(mask, options, true);
    const data = mask.getContext('2d')!.getImageData(0, 0, mask.width, mask.height).data;
    setBlank(!data.some((v, i) => i % 4 === 3 && v > 32));
  }, [options]);

  async function load(file?: File) {
    if (busy || !state.projectDir) return;
    setError('');
    setBusy(true);
    let url: string | undefined;
    try {
      if (file && (file.size > 32 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))) {
        return setError('Choose a PNG, JPEG or WebP up to 32 MB.');
      }
      const large = file && (await tooManyPixelsIn(file));
      if (large) return setError(large);
      const image = new Image();
      image.src = file ? (url = URL.createObjectURL(file)) : await window.fiveCam.readAssetDataUrl(state.projectDir, existing!.fileName);
      await image.decode();
      const larger = tooManyPixels({ width: image.naturalWidth, height: image.naturalHeight });
      if (larger) return setError(larger);
      setSource(extract(image));
      setPlacement(defaults);
    } catch {
      setError('Could not read this image. Choose another PNG, JPEG or WebP.');
    } finally {
      if (url) URL.revokeObjectURL(url);
      setBusy(false);
    }
  }

  async function apply(): Promise<string | void> {
    const dir = state.projectDir;
    if (!dir || busy || blank) return;
    setBusy(true);
    setError('');
    try {
      const name = source ? 'Custom' : motif;
      const save = async (canvas: HTMLCanvasElement, role: string) =>
        window.fiveCam.saveMedia(dir, name + ' ' + role + '.png', await png(canvas), 'png');
      const icon = await save(main.current!, style);
      const alpha = pair && !keepSymbol ? await save(white.current!, 'map symbol') : undefined;
      if (!dialog.current) return;
      const emblem = { motif, style, foreground, background, ...placement };
      flushSync(() => {
        dispatch({ type: 'addAsset', asset: source ? icon : { ...icon, emblem }, session: state.session });
        if (alpha) dispatch({ type: 'addAsset', asset: alpha, session: state.session });
        onApply(icon.id, alpha?.id, pair && colours ? { primaryColor: parseHex(background)!, secondaryColor: parseHex(foreground)! } : undefined);
      });
      close();
    } catch (err) {
      const words = saveProblem(err, 'Could not save this artwork. Check that you can write to the project folder, then try again.');
      setError(words);
      setBusy(false);
      return words;
    }
  }

  const move = (x: number, y: number) => {
    const limit = (n: number) => Math.max(-0.5, Math.min(0.5, n));
    setPlacement({ ...placement, x: limit(x), y: limit(y) });
  };
  return (
    <dialog ref={dialog} className="rj-dialog fc-studio" aria-label={title}
      onCancel={(e) => { e.preventDefault(); if (!busy) close(); }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) void load(file); }}
      onPaste={(e) => { const file = e.clipboardData.files[0]; if (file) { e.preventDefault(); void load(file); } }}>
      <h2>{title}</h2>
      <fieldset className="fc-studio-grid" disabled={busy}>
        <div className="fc-studio-view">
          <canvas width={512} height={512} ref={main} className="rj-checker" aria-label="Icon preview" tabIndex={0}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX - placement.x * e.currentTarget.clientWidth, y: e.clientY - placement.y * e.currentTarget.clientHeight };
            }}
            onLostPointerCapture={() => { drag.current = null; }}
            onPointerMove={(e) => {
              if (drag.current && !busy) move((e.clientX - drag.current.x) / e.currentTarget.clientWidth, (e.clientY - drag.current.y) / e.currentTarget.clientHeight);
            }}
            onKeyDown={(e) => {
              if (!e.key.startsWith('Arrow') || busy) return;
              e.preventDefault();
              move(placement.x + (e.key === 'ArrowLeft' ? -0.01 : e.key === 'ArrowRight' ? 0.01 : 0),
                placement.y + (e.key === 'ArrowUp' ? -0.01 : e.key === 'ArrowDown' ? 0.01 : 0));
            }} />
          <span className="rj-note"><Terms>Drag or use arrow keys to position</Terms></span>
          <div className="fc-buttons">
            <canvas width={32} height={32} ref={small} /> 32 px
            <canvas width={512} height={512} ref={white} hidden={!pair || keepSymbol} style={{ background }} />
            {pair && !keepSymbol && 'Map symbol'}
          </div>
        </div>
        <div className="fc-studio-tools">
          {!portrait && search}
          {!portrait && <div className="fc-motifs">
            {visible.map(([name, path]) => (
              <button key={name} type="button" title={name} aria-label={name} aria-pressed={!source && motif === name}
                className={secondary} onClick={() => { setMotif(name); setSource(undefined); setPlacement(defaults); setError(''); }}>
                <svg viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d={path} /></svg>
              </button>
            ))}
          </div>}
          <div className="fc-buttons">
            <input hidden type="file" accept="image/png,image/jpeg,image/webp" ref={choose}
              onChange={(e) => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = ''; }} />
            <button type="button" className={secondary} onClick={() => choose.current?.click()}>Choose image…</button>
            {existing && !saved && <button type="button" className={secondary} onClick={() => void load()}>Use current image</button>}
          </div>
          <span className="rj-note"><Terms>Or drop or paste a PNG, JPEG or WebP here.</Terms></span>
          {source && !photo && <Checkbox label="Remove plain background" checked={source.remove} onChange={() => setSource({ ...source, remove: !source.remove })} />}
          <div className="fc-studio-form">
          {!symbol && <label><span className="rj-name">Finish</span>
            <select className="rj-input" value={style} onChange={(e) => setStyle(e.target.value as EmblemOptions['style'])}>
              {!portrait && <><option value="medallion">Raised medallion</option><option value="flat">Flat disc</option></>}
              {!pair && <><option value="portrait">Framed portrait</option><option value="square">Full square</option></>}
            </select>
          </label>}
          {!symbol && style !== 'square' && <>
            <div><span className="rj-name">Field</span><ColorInput label="Field colour" value={parseHex(background)!} onChange={(v) => setBackground(toHex(v))} /></div>
            {!photo && <div><span className="rj-name">Symbol</span><span className="fc-buttons">
              <ColorInput label="Symbol colour" value={parseHex(foreground)!} onChange={(v) => setForeground(toHex(v))} />
              <button type="button" className={secondary} onClick={() => { setBackground(foreground); setForeground(background); }}>Swap</button>
            </span></div>}
          </>}
          <label><span className="rj-name">Size</span><span className="fc-studio-size"><input type="range" min={25} max={250} value={Math.round(placement.scale * 100)}
            onChange={(e) => setPlacement({ ...placement, scale: Number(e.target.value) / 100 })} /> {Math.round(placement.scale * 100)}%</span></label>
          </div>
          <button type="button" className={secondary} onClick={() => setPlacement(defaults)}>Reset size and position</button>
        </div>
      </fieldset>
      {currentSymbol && <Checkbox label={`Keep current map symbol (${currentSymbol})`} disabled={busy} checked={keepSymbol} onChange={setKeepSymbol} />}
      {pair && <p className="fc-note">{keepSymbol ? 'Keeps the current map symbol and replaces the colour icon.' : currentSymbol ? 'Replaces the icon and current map symbol.' : 'Applies the icon and its white map symbol.'}
        {colours && ' Also applies the two civilization colours.'}</p>}
      <p role="status" className={error || blank ? 'rj-error' : 'rj-visually-hidden'}>
        {error || (blank && `Nothing of the symbol shows. Press “Reset size and position”${source && !photo && source.remove ? ', untick “Remove plain background”' : ''} or try another ${source ? 'image' : 'symbol'}.`)}
      </p>
      <div className="rj-actions">
        <button type="button" className="rj-btn rj-quiet" disabled={busy} onClick={close}>Cancel</button>
        <button type="button" className="rj-btn" disabled={busy || blank || (portrait && !source)} onClick={() => trackFile(apply())}>{keepSymbol ? 'Use icon and keep symbol' : pair ? 'Use icon and symbol' : 'Use image'}</button>
      </div>
    </dialog>
  );
}
