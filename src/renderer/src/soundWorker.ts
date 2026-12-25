/// <reference lib="webworker" />
import { encodeClip, peaks, type Channels, type SoundEdit } from '../../core/art/soundEdit';

// One worker for the open recording. Transfer its samples once, then send just the cut points.
const scope = self as DedicatedWorkerGlobalScope;
let channels: Channels;
scope.onmessage = ({ data }: MessageEvent<{ channels: Channels } | { edit: SoundEdit; id: number }>) => {
  if ('channels' in data) {
    channels = data.channels;
    scope.postMessage({ peaks: peaks(channels) });
    return;
  }
  const { id, edit } = data;
  try {
    const bytes = encodeClip(channels, edit);
    scope.postMessage({ id, bytes }, [bytes.buffer]);
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
