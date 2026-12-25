// @vitest-environment jsdom
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { newProject } from '../src/core/factory';
import { encodeClip, type Channels, type SoundEdit } from '../src/core/art/soundEdit';
import { checkWav } from '../src/core/art/wav';
import { AudioPicker } from '../src/renderer/src/AudioPicker';
import { StateProvider, useAppState } from '../src/renderer/src/state';

function Harness() {
  const { dispatch } = useAppState();
  const [id, set] = useState<string | null>(null);
  useEffect(() => dispatch({ type: 'loadProject', projectDir: '/songs', project: newProject('Music', 'Test') }), [dispatch]);
  return <AudioPicker what="Theme" assetId={id} onChange={set} />;
}

it('previews the edited samples, saves only on acceptance, reopens the saved WAV and removes the link', async () => {
  vi.useFakeTimers();
  const box = document.createElement('div');
  const root = createRoot(box);
  const saveMedia = vi.fn(async (_dir: string, originalName: string, bytes: Uint8Array, kind: string) => ({
    id: 'one', fileName: 'one.' + kind, originalName, duration: checkWav(bytes), width: 0, height: 0,
  }));
  const readAssetDataUrl = vi.fn(async () => 'data:audio/wav;base64,AAAA');
  vi.stubGlobal('fiveCam', { saveMedia, readAssetDataUrl });
  vi.stubGlobal('Audio', class {
    duration = 1;
    onloadedmetadata?: () => void;
    set src(_url: string) { this.onloadedmetadata?.(); }
    removeAttribute() {}
    load() {}
  });
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() { return { numberOfChannels: 1, getChannelData: () => Float32Array.of(0.5, 0.25, 0) }; }
  });
  vi.stubGlobal('Worker', class {
    samples!: Channels;
    onmessage?: (event: object) => void;
    postMessage(data: { channels: Channels } | { edit: SoundEdit; id: number }) {
      if ('channels' in data) this.samples = data.channels;
      else this.onmessage?.({ data: { id: data.id, bytes: encodeClip(this.samples, data.edit) } });
    }
    terminate() {}
  });
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {
    static override createObjectURL = () => 'blob:sound';
    static override revokeObjectURL = revoke;
  });
  const click = async (s: string) => act(async () => box.querySelector<HTMLButtonElement>(s)!.click());
  const preview = async () => act(async () => { await vi.advanceTimersByTimeAsync(200); });
  try {
    await act(async () => root.render(<StateProvider><Harness /></StateProvider>));
    const drop = new Event('drop', { bubbles: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [{ name: 'song.mp3', size: 72, arrayBuffer: async () => new ArrayBuffer(72) }] } });
    await act(async () => { box.querySelector('.fc-sound-drop')!.dispatchEvent(drop); });
    await preview();
    expect(box.querySelector('audio')?.src).toBe('blob:sound');
    await click('input[type=checkbox]');
    expect(box.querySelector('audio')).toBeNull();
    expect(saveMedia).not.toHaveBeenCalled();
    await preview();
    await click('[aria-label="Use recording for Theme"]');
    expect(saveMedia).toHaveBeenCalledWith('/songs', 'song.mp3', expect.any(Uint8Array), 'wav');
    expect(new DataView(saveMedia.mock.calls[0]![2].buffer).getInt16(44, true)).toBe(31130);
    expect(revoke).toHaveBeenCalled();
    await click('[aria-label="Listen to or edit Theme"]');
    expect(readAssetDataUrl).toHaveBeenCalledWith('/songs', 'one.wav');
    await click('[aria-label="Cancel editing Theme"]');
    expect(saveMedia).toHaveBeenCalledTimes(1);
    await click('[aria-label="Remove Theme"]');
    expect(box.textContent).not.toContain('song.mp3');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
