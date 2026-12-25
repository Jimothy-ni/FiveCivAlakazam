import { saveProblem } from './saveProblem';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { stillOpen, trackFile } from './exportsInFlight';
import { useSayIfGone } from './sayIfGone';
import { MAX_WAV_BYTES } from '../../core/art/wav';
import { SAMPLE_RATE, type Channels, type SoundEdit } from '../../core/art/soundEdit';
import { Checkbox, Field, NumberInput, RemoveButton } from './ui';
import { useAppState } from './state';
import { PutBackFile } from './editors/shared/choiceUndo';
import './audioPicker.css';
import { Terms } from './terms';
import { noteRecording, useOpenRecording, type OpenRecording, type Source } from './unusedWork';

interface Props {
  /** The part it is of: a recording open there stays open while another tab or part is on the page (unusedWork.ts). */
  owner?: string;
  fieldKey?: string;
  hint?: string;
  what: string;
  assetId: string | null;
  onChange: (id: string | null) => void;
}

class RecordingProblem extends Error {}

const secondary = 'rj-btn rj-secondary rj-small';
const seconds = (frames: number) => Number((frames / SAMPLE_RATE).toFixed(5));

export function AudioPicker(props: Props) {
  const { state } = useAppState();
  const at = JSON.stringify([state.session, props.owner, props.fieldKey ?? props.what]);
  // Each box of each part has its own editor: none is drawn again as another's.
  return <Picker key={at} at={at} {...props} />;
}

function Picker({ at, owner = '', fieldKey, hint, what, assetId, onChange }: Props & { at: string }) {
  const { state } = useAppState();
  const asset = state.project?.assets.find((a) => a.id === assetId);
  const [open, setOpen] = useOpenRecording(at);
  const start = (source: Source, chosen: boolean) => setOpen({ session: state.session, owner, what, source, chosen });
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(null);
    requestAnimationFrame(() => choose.current?.focus());
  };
  const load = (file?: File) => {
    if (!file) return;
    if (file.size > MAX_WAV_BYTES) return setError('Choose a recording under 100 MB.');
    setError('');
    start({ name: file.name, read: () => readRecording(file) }, true);
  };

  const reopen = () => {
    const dir = state.projectDir;
    if (!asset || !dir) return;
    setError('');
    start({
      name: asset.originalName,
      read: async () => {
        const url = await window.fiveCam.readAssetDataUrl(dir, asset.fileName);
        const data = atob(url.slice(url.indexOf(',') + 1));
        const bytes = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
        return bytes.buffer;
      },
    }, false);
  };

  return (
    <Field compound optional label={what} hint={hint} fieldKey={fieldKey}>
      <div>
      {open ? (
        <Editor at={at} open={open} source={open.source} what={what} onChange={(id) => { onChange(id); close(); }} cancel={close} />
      ) : (
        <div className="fc-sound-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer.files.length !== 1) return setError('Drop one recording at a time.');
          load(e.dataTransfer.files[0]);
        }}>
          <input hidden type="file" accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a" aria-label={`File for ${what}`} ref={input}
            onChange={(e) => { load(e.target.files?.[0]); e.target.value = ''; }} />
          {asset && <span className="fc-note"><Terms>{asset.originalName} {typeof asset.duration === 'number' ? `· ${asset.duration.toFixed(1)} s` : ''}</Terms></span>}
          <div className="fc-buttons">
            <button ref={choose} type="button" className={secondary} disabled={!state.projectDir} onClick={() => input.current?.click()}
              aria-label={`${assetId ? 'Replace' : 'Choose'} ${what}…`}>{assetId ? 'Replace…' : 'Choose audio…'}</button>
            {asset && <button type="button" className={secondary} aria-label={`Listen to or edit ${what}`} onClick={reopen}>Listen or edit</button>}
            {assetId && <RemoveButton what={what} onClick={() => { choose.current?.focus(); onChange(null); }} />}
            <span className="fc-note"><Terms>or drop a recording here</Terms></span>
          </div>
          <span role="status" className={error || (assetId && !asset) ? 'rj-error' : 'rj-visually-hidden'}>
            {error || (assetId && !asset && 'This recording is missing. Choose another file or remove it.')}
          </span>
        </div>
      )}
      <PutBackFile name={fieldKey ?? what} what="recording" files={{ id: assetId }} onPutBack={({ files }) => onChange(files.id ?? null)} />
      </div>
    </Field>
  );
}

interface Preview {
  edit: SoundEdit;
  bytes: Uint8Array<ArrayBuffer>;
  url: string;
}

// A small compressed file can hold hours of audio. Check playback metadata before
// asking Web Audio to allocate the entire recording as floating point samples.
async function readRecording(file: File) {
  const audio = new Audio();
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => resolve();
      audio.onerror = () => reject(new RecordingProblem('Cannot read this recording. Try a WAV or MP3 file.'));
      audio.src = url;
    });
    if (!Number.isFinite(audio.duration)) throw new RecordingProblem('The length of this recording could not be read. Save it again as WAV or MP3, then choose that file.');
    if (audio.duration > 15 * 60) throw new RecordingProblem('This recording is longer than 15 minutes. Choose a shorter one.');
  } finally {
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
  }
  return file.arrayBuffer();
}

async function decode(source: Source): Promise<Channels> {
  const data = await source.read();
  const audio = await new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(data);
  if (audio.numberOfChannels > 2) throw new RecordingProblem('Choose a mono or stereo recording.');
  // Transfer independent arrays to the worker. A decoder may own the underlying channel buffers.
  const left = audio.getChannelData(0).slice();
  return audio.numberOfChannels === 1 ? [left] : [left, audio.getChannelData(1).slice()];
}

function Editor({ at, open, source, what, onChange, cancel }: Omit<Props, 'assetId'> & { at: string; open: OpenRecording; source: Source; cancel: () => void }) {
  const { state, dispatch } = useAppState();
  const [worker, setWorker] = useState<Worker>();
  const [bars, setBars] = useState<number[]>([]);
  const [full, setFull] = useState<SoundEdit>();
  const [edit, setEdit] = useState<SoundEdit>();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const sayIfGone = useSayIfGone();
  const revision = useRef(0);
  // Another picker can change the same item's assets while the save is in flight.
  const latest = useRef(onChange);
  useLayoutEffect(() => { latest.current = onChange; });
  const mounted = useRef(false);
  const editor = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    mounted.current = true;
    // Drawn again with its tab, it leaves the focus where it is.
    if (!open.shown) editor.current?.focus();
    noteRecording(at, { shown: true });
    let closed = false;
    let w: Worker | undefined;
    // Defer opening the file until after React's development mount probe.
    void Promise.resolve().then(() => closed ? undefined : decode(source)).then((channels) => {
      if (closed || !channels) return;
      w = new Worker(new URL('./soundWorker.ts', import.meta.url), { type: 'module' });
      w.onerror = () => setError('The audio editor could not start. Cancel and try again.');
      w.onmessage = (e) => setBars(e.data.peaks);
      const initial = { start: 0, end: channels[0].length, fadeIn: 0, fadeOut: 0, normalize: false };
      w.postMessage({ channels }, channels.map((c) => c.buffer));
      setWorker(w);
      setFull(initial);
      setEdit(open.edit ?? initial);
    }).catch((err) => {
      if (closed) return;
      noteRecording(at, { failed: true });
      setError(err instanceof RecordingProblem ? err.message : 'Cannot read this recording. Try a WAV or MP3 file.');
    });
    return () => {
      mounted.current = false;
      closed = true;
      w?.terminate();
    };
    // What is open changes only with its source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  // Whether anything of the recording would be lost is asked at closing, and the cut so far is there again with the tab.
  useEffect(() => {
    if (edit && full) noteRecording(at, { edit, edited: (Object.keys(full) as (keyof SoundEdit)[]).some((k) => edit[k] !== full[k]) });
  }, [at, edit, full]);

  useEffect(() => {
    if (!worker || !edit) return;
    const id = ++revision.current;
    let url: string | undefined;
    worker.onmessage = ({ data }) => {
      if (data.peaks) setBars(data.peaks);
      else if (data.id === id) {
        if (data.error) return setError(
          edit.start >= edit.end ? 'Choose a start before the end of the recording.' :
          'Could not prepare this clip. Try trimming it to under 9 minutes 54 seconds.'
        );
        url = URL.createObjectURL(new Blob([data.bytes], { type: 'audio/wav' }));
        setPreview({ edit, bytes: data.bytes, url });
      }
    };
    const timer = setTimeout(() => worker.postMessage({ edit, id }), 140);
    return () => {
      clearTimeout(timer);
      worker.onmessage = null;
      if (url) URL.revokeObjectURL(url);
    };
  }, [worker, edit]);

  const ready = preview && preview.edit === edit ? preview : undefined;
  const save = async (): Promise<string | void> => {
    if (!ready || !state.projectDir || saving) return;
    setSaving(true);
    setError('');
    try {
      const asset = await window.fiveCam.saveMedia(state.projectDir, source.name, ready.bytes, 'wav');
      // Left meanwhile, it still goes where it was meant to; never into another project.
      if (!stillOpen(state.session)) return;
      flushSync(() => {
        dispatch({ type: 'addAsset', asset, session: state.session });
        latest.current(asset.id);
      });
    } catch (err) {
      const words = saveProblem(err, 'Could not save this recording. Check that you can write to the project folder, then try again.');
      setError(words);
      sayIfGone(`${source.name}: ${words}`);
      return `${source.name}: ${words}`;
    } finally {
      setSaving(false);
    }
  };
  const change = (next: SoundEdit) => {
    if (edit === next) return;
    setError('');
    setPreview(undefined);
    const length = next.end - next.start;
    setEdit(next.fadeIn <= length && next.fadeOut <= length ? next : {
      ...next, fadeIn: Math.min(next.fadeIn, length), fadeOut: Math.min(next.fadeOut, length),
    });
  };
  return (
    <fieldset ref={editor} tabIndex={-1} className="fc-sound-edit" disabled={saving} aria-label={`Edit ${what}`}>
      <span className="fc-note">{source.name}</span>
      {edit && full && (
        <>
          <Waveform bars={bars} edit={edit} frames={full.end} change={change} />
          <span className="fc-note"><Terms>Drag either edge or enter seconds. Keeping {seconds(edit.end - edit.start).toFixed(2)} of {seconds(full.end).toFixed(2)} s.</Terms></span>
          <div className="fc-sound-times">
            {(['start', 'end', 'fadeIn', 'fadeOut'] as const).map((key) => {
              const label = { start: 'Start', end: 'End', fadeIn: 'Fade in', fadeOut: 'Fade out' }[key];
              const max = key === 'start' ? edit.end - 1 : key === 'end' ? full.end : edit.end - edit.start;
              return (
                <label key={key} className="fc-note">{label}
                  <NumberInput label={`${what} ${label} in seconds`} value={seconds(edit[key])}
                    min={key === 'end' ? seconds(edit.start + 1) : 0} max={seconds(max)}
                    onChange={(n) => change({ ...edit, [key]: Math.round((n ?? 0) * SAMPLE_RATE) })} />
                </label>
              );
            })}
          </div>
          <Checkbox label="Even out the volume" ariaLabel={`Even out the volume for ${what}`} checked={edit.normalize} onChange={(normalize) => change({ ...edit, normalize })} />
          {ready && <audio aria-label={`Preview ${what}`} controls src={ready.url} />}
        </>
      )}
      <span role="status" className={error ? 'rj-error' : !ready ? 'fc-note' : 'rj-visually-hidden'}>
        {error || (!ready && 'Preparing audio…')}
      </span>
      <div className="fc-buttons">
        <button type="button" className="rj-btn rj-small" aria-label={`Use recording for ${what}`} disabled={!ready} onClick={() => trackFile(save())}>{saving ? 'Saving…' : 'Use recording'}</button>
        <button type="button" className={secondary} aria-label={`Reset edits to ${what}`} disabled={!full || full === edit} onClick={() => full && change(full)}>Reset</button>
        <button type="button" className="rj-btn rj-quiet rj-small" aria-label={`Cancel editing ${what}`} onClick={cancel}>Cancel</button>
      </div>
    </fieldset>
  );
}

function Waveform({ bars, edit, frames, change }: { bars: number[]; edit: SoundEdit; frames: number; change: (e: SoundEdit) => void }) {
  const edge = useRef<'start' | 'end'>('start');
  const drag = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const point = Math.max(0, Math.min(frames, Math.round((e.clientX - rect.left) / rect.width * frames)));
    if (e.type === 'pointerdown') {
      e.currentTarget.setPointerCapture(e.pointerId);
      edge.current = point < (edit.start + edit.end) / 2 ? 'start' : 'end';
    } else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const next = edge.current === 'start' ? Math.min(point, edit.end - 1) : Math.max(point, edit.start + 1);
    if (edit[edge.current] !== next) change({ ...edit, [edge.current]: next });
  };
  const x = (frame: number) => frame / frames * bars.length;
  return (
    <svg className="fc-sound-wave" aria-hidden="true" viewBox={`0 0 ${bars.length || 1} 64`} preserveAspectRatio="none" onPointerDown={drag} onPointerMove={drag}>
      <rect x={x(edit.start)} width={x(edit.end - edit.start)} height="64" fill="var(--accent-soft)" />
      <path d={bars.map((peak, i) => `M${i + 0.5} ${31.5 - 30 * peak}v${1 + 60 * peak}`).join('')} stroke="var(--muted)" strokeWidth=".8" />
      <path d={`M${x(edit.start)} 0v64 M${x(edit.end)} 0v64`} stroke="var(--accent)" strokeWidth="3" />
    </svg>
  );
}
