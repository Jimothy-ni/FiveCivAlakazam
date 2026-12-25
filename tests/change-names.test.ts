/**
 * A change is named by 5CAM until its author names it, and that name follows what it changes. When the words for an item
 * change, the names given before stay known as 5CAM's own: all of them are in formerChangeNames.generated.ts. The names
 * given now are pinned in tests/fixtures/change-names.txt; after a change of words, write both again with
 *   UPDATE_CHANGE_NAMES=1 npx vitest run tests/change-names.test.ts
 * which moves each name no longer given to the former ones.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { FORMER_CHANGE_NAMES } from '../src/core/schema/formerChangeNames.generated';
import { autoTweakName, isAutoTweakName, TWEAK_TARGETS, tweakTargetInfo } from '../src/core/schema/tweaks';
import type { TweakTarget } from '../src/core/types';

const PINNED = 'tests/fixtures/change-names.txt';
const FORMER = 'src/core/schema/formerChangeNames.generated.ts';
const given = [...new Set(TWEAK_TARGETS.flatMap(({ target }) =>
  target === 'defines' ? [] : tweakTargetInfo(target).groups.flatMap((g) => g.options).map((o) => `${target}|${o.value}|${autoTweakName(target, o.value)}`)))].sort();
const parts = (line: string) => line.split('|') as [TweakTarget, string, string];

if (process.env.UPDATE_CHANGE_NAMES === '1' && !process.env.CI) {
  const now = new Set(given);
  const former: Record<string, Record<string, string[]>> = JSON.parse(JSON.stringify(FORMER_CHANGE_NAMES));
  for (const line of readFileSync(PINNED, 'utf8').trim().split('\n').filter((l) => !now.has(l))) {
    const [area, type, name] = parts(line);
    const of = ((former[area] ??= {})[type] ??= []);
    if (!of.includes(name)) of.push(name);
  }
  const quoted = (s: string) => (/^\w+$/.test(s) ? s : JSON.stringify(s));
  const rows = Object.keys(former).sort().map((area) => `  ${area}: {\n${Object.keys(former[area]!).sort().map((type) => `    ${quoted(type)}: ${JSON.stringify(former[area]![type])},`).join('\n')}\n  },`);
  const text = readFileSync(FORMER, 'utf8');
  writeFileSync(FORMER, `${text.slice(0, text.indexOf('= {\n') + 4)}${rows.join('\n')}\n};\n`);
  writeFileSync(PINNED, given.join('\n') + '\n');
}

describe('the name 5CAM gives a change', () => {
  it('stays known as its own when the words for an item change', () => {
    const now = new Set(given);
    const lost = readFileSync(PINNED, 'utf8').trim().split('\n').filter((l) => !now.has(l)).map(parts).filter(([area, type, name]) => !isAutoTweakName(area, type, name));
    expect(lost, 'write them down: see the head of this file').toEqual([]);
    expect(given.filter((l) => !readFileSync(PINNED, 'utf8').split('\n').includes(l)), 'pin them: see the head of this file').toEqual([]);
  });

  it.each([
    ['building', 'BUILDING_SATRAPS_COURT', 'Satrap’s Court changes'],
    ['building', 'BUILDING_SATRAPS_COURT', "Satrap's Court — Persia's unique Bank changes"],
    ['building', 'BUILDING_AIRPORT', 'Airport (Brave New World) changes'],
    ['concept', 'CONCEPT_ADVISORS_TURNINGOFF', 'Advisors turning off changes'],
    ['leader', 'LEADER_THEODORA', 'Byzantium changes'],
    ['defines', '', 'Game rules'],
    ['defines', '', 'Rule changes'],
  ] as const)('%s %s: “%s” is one', (area, type, name) => {
    expect(isAutoTweakName(area, type, name)).toBe(true);
  });

  it('is not one its author typed, nor another item’s', () => {
    expect(isAutoTweakName('building', 'BUILDING_AIRPORT', 'Bigger airports')).toBe(false);
    expect(isAutoTweakName('building', 'BUILDING_GRANARY', 'Airport changes')).toBe(false);
    expect(isAutoTweakName('unit', 'UNIT_WARRIOR', 'toString')).toBe(false);
  });

  it('has a former name only for an item there is, and never the name given now', () => {
    const now = new Map(given.map((l) => { const [a, t, n] = parts(l); return [`${a}|${t}`, n]; }));
    const wrong = Object.entries(FORMER_CHANGE_NAMES).flatMap(([a, of]) => Object.entries(of).filter(([t]) => !now.has(`${a}|${t}`)).map(([t]) => `${a}|${t}`));
    expect(wrong).toEqual([]);
  });
});
