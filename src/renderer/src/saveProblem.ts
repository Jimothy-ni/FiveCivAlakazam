import { failureWords } from '../../core/failureWords';

/** A failed import's own words ("That image is 9000×9000 pixels…"), unless they are the system's (an error code): then `otherwise`. */
export function saveProblem(e: unknown, otherwise: string): string {
  // What the bridge puts before a main-process error's own words.
  const words = (e instanceof Error ? e.message : '').replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
  return failureWords(words).said ?? otherwise;
}
