/**
 * The game's own 3D sound names (AS3D_…), read from the front-coded list in ./gameSounds3d.generated.ts
 * (tools/extract-civ5-3d-sounds.mjs). A unit model's trigger file (.ftsxml) names the 3D sounds it plays; the game
 * loads its own from its sound XML, so a mod gives a recording only for a name of its own
 * (docs/reference/game-code/art-sounds-map-scripts.md "Audio_3DSounds").
 *
 * A trigger may name a family by terrain, `AS3D_UNIT_WARRIOR_FOOT_$(TERRAIN)`: the game fills in the terrain's word
 * when it plays it. Such a name is the game's when the game has the family for some terrain.
 *
 * Browser-safe; decoded once, on first use.
 */

import { GAME_SOUNDS_3D_PACKED } from './gameSounds3d.generated';
import { decodeFrontCoded } from './gameTextKeys';

let names: ReadonlySet<string> | undefined;
let families: ReadonlySet<string> | undefined;

export function gameSounds3d(): ReadonlySet<string> {
  return (names ??= new Set(decodeFrontCoded(GAME_SOUNDS_3D_PACKED, 'AS3D_')));
}

/** A name a trigger file plays that the game already has (a `$(…)` family: some member of it). */
export function isGameSound3d(name: string): boolean {
  if (!name.includes('$(')) return gameSounds3d().has(name);
  const stem = name.slice(0, name.indexOf('$('));
  families ??= new Set([...gameSounds3d()].map((n) => n.slice(0, n.lastIndexOf('_') + 1)));
  return families.has(stem);
}

/** The shape of a 3D sound name a mod may give: AS3D_ and capitals, digits, underscores. */
export const isSound3dName = (name: string) => /^AS3D_[A-Z0-9_]+$/.test(name);
