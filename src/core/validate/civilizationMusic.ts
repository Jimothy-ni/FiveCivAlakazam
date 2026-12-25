/**
 * A civilization's "Music during play" (Civilizations.SoundtrackTag), a new one's and a change's: a set the game does not
 * have, and a choice its own recordings overrule. Its choices need no expansion or pack: the base game has each.
 */

import { ownMusicMoods } from '../civilizationMusic';
import { musicChoice } from '../schema/gameSounds2d';
import type { ModComponent } from '../types';
import type { componentChecks, V } from './shared';

export function checkMusic(v: V, c: ModComponent, { warn }: Pick<ReturnType<typeof componentChecks>, 'warn'>): void {
  const tag = c.columns.SoundtrackTag;
  if (tag === undefined || tag === null || tag === '') return;
  const own = ownMusicMoods(v.project, c.id);
  if (own.peace && own.war) {
    warn('“Music during play” is not used, because its own recordings under Maps and media play instead. Remove the choice, or the recordings.', 'SoundtrackTag');
  } else if (!musicChoice(tag)) {
    warn(`“Music during play” names music the game does not have (Modders: ${String(tag)}), so nothing plays unless another mod brings it. Choose one from the list.`, 'SoundtrackTag');
  }
}
