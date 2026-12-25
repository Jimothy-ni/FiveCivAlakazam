/**
 * The expansions and packs a new item needs for what it is based on and for the game things its own parts name (who
 * builds an improvement, what an effect during play works with). Its columns and lists are checked where they are
 * checked for everything else (./shared.ts, ./childRows.ts), a civilization's borrowed looks in validateCivilization.
 */

import { inputField } from '../gameplay';
import { gameNameOf } from '../generate/shared';
import { typePackage } from '../schema/catalog';
import { TWEAK_TARGETS } from '../schema/tweaks';
import { isTweak, type ModComponent } from '../types';
import type { V } from './shared';

/** Parts checked elsewhere: a civilization's leader and ability are rows of their own, its looks have words of their own, and its leader's music has a stand-in for players without the pack. */
const CHECKED_ELSEWHERE = new Set(['leader', 'ability', 'borrowArtFromCiv', 'borrowSceneFromLeader', 'leaderMusic']);

function* namesIn(value: unknown, field: string): Generator<[field: string, name: string]> {
  if (typeof value === 'string') yield [field, value];
  else if (Array.isArray(value)) for (const x of value) yield* namesIn(x, field);
  else if (value && typeof value === 'object') for (const x of Object.values(value)) yield* namesIn(x, field);
}

function* namesInParts(ext: object): Generator<[field: string, name: string]> {
  for (const [part, value] of Object.entries(ext)) {
    if (CHECKED_ELSEWHERE.has(part)) continue;
    if (part !== 'gameplayRules') yield* namesIn(value, `ext.${part}`);
    else if (Array.isArray(value)) {
      for (const rule of value as unknown[]) {
        if (rule && typeof rule === 'object') for (const [key, x] of Object.entries(rule)) yield* namesIn(x, inputField(String((rule as { kind?: unknown }).kind), key));
      }
    }
  }
}

export function validateNeededPackages(v: V, c: ModComponent): void {
  if (!isTweak(c) && c.row.new) {
    const info = TWEAK_TARGETS.find((t) => t.target === c.area);
    if (info?.types.has(c.row.new)) v.checkPackage(c.id, c.name, `its base ${info.noun} (${gameNameOf(c.row.new)})`, info.requiresPackage(c.row.new), 'row');
  }
  const said = new Set<string>();
  for (const [field, name] of namesInParts(c.ext)) {
    const from = typePackage(undefined, name);
    if (!from || said.has(name)) continue;
    said.add(name);
    v.checkPackage(c.id, c.name, `what it uses (${from.label})`, from.pkg, field);
  }
}
