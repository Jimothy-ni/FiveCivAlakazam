/** Words that name a box, a list or a number's direction agree with what is on the screen. */
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { newBuilding, newGoodyHut, newHandicap, newProject, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { areaLayout } from '../src/core/schema/editorLayout';
import { fieldLabel } from '../src/core/schema/fieldLabels';
import { RELIGION_FOUNDING_WORDS } from '../src/core/schema/religions';
import { resolutionDoesWords } from '../src/core/modTexts';
import { columnLabel, columnWords } from '../src/core/schema/tableFields';
import { HELD_AT_0, WHOLE_HUNDREDS, wholeHundredsWords } from '../src/core/wholeHundreds';
import { areaWritesWords } from './support/writesWords';
import { renderOp } from '../src/core/emit/ops';
import { autoTweakName, tweakRowLabel, tweakTargetInfo } from '../src/core/schema/tweaks';
import { BUTTON_PICTURES } from '../src/core/schema/uiActions';
import { goodyHutDoesWords, handicapDoesWords } from '../src/core/schema/unitTypesAndRuins';
import { victoryAwardWords, victoryConditionWords } from '../src/core/schema/victories';
import type { ModComponent, NewComponent, TweakTarget } from '../src/core/types';

describe('a list has one name', () => {
  it('in the editor and in What this mod does', () => {
    const p = newProject('One name', 'T', { typePrefix: 'T' });
    const mill = { ...newBuilding('Mill'), lists: { Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_GRANARY' }] } } } as ModComponent;
    p.components.push(mill);
    const label = fieldLabel('building', 'Building_ClassesNeededInCity')!.label;
    const does = generateMod(p).explain.flatMap((e) => e.details).filter((d) => d.includes('Granary'));
    expect(does.some((d) => d.startsWith(`${label}: `))).toBe(true);
  });
});

describe('“Other languages”', () => {
  it.each(['naturalWonder', 'grandStrategy', 'citySpecialization', 'movementRate', 'tacticalMove', 'formation', 'specialUnit', 'turnTimer', 'cityStateStatus', 'postDefine'] satisfies TweakTarget[])(
    'is not on a change that can hold no words (%s)',
    (area) => {
      expect(areaLayout(area, 'change')).toBeDefined();
      expect(areaWritesWords(area, 'change')).toBe(false);
    }
  );
  it('is on one that can: a name, or a list of words', () => {
    expect(areaWritesWords('unit', 'change')).toBe(true);
    expect(areaWritesWords('leader', 'change')).toBe(true);
  });
});

describe('a resolution’s effects', () => {
  const says = (column: string, n: number) => resolutionDoesWords((c) => (c === column ? n : undefined)).join(' ');
  it('below 0 say the opposite, not a negative of the same', () => {
    expect(says('ScienceyGreatPersonRateMod', -25)).toMatch(/born 25% slower/);
    expect(says('ReligionSpreadStrengthMod', -10)).toMatch(/spreads 10% more weakly/);
    expect(says('MemberDiscoveredTechMod', -5)).toMatch(/researched 5% slower/);
    expect(says('GoldPerTurn', -3)).toBe('Every member loses 3 Gold each turn.');
    expect(says('ScienceyGreatPersonRateMod', 25)).toMatch(/born 25% faster/);
  });
});

describe('how many religions a game has', () => {
  it('names the box that sets it', () => {
    expect(RELIGION_FOUNDING_WORDS).toContain(`“${columnLabel('Worlds', 'MaxActiveReligions')}”`);
  });
});

describe('what is counted', () => {
  it('is right with one and with many', () => {
    expect(victoryAwardWords(1, 1, 0)[0]).toMatch(/^A team gets 1 victory point the first time one of its players has 1 city;/);
    expect(victoryAwardWords(5, 10, 0)[0]).toMatch(/gets 5 victory points .* has 10 cities;/);
    expect(victoryConditionWords((c) => (c === 'PopulationPercentLead' ? 1 : undefined))).toEqual([expect.stringContaining('1 point above')]);
  });
});

describe('two choices of a picker', () => {
  it('never have the same words: button pictures, leaders', () => {
    for (const labels of [BUTTON_PICTURES.map((b) => b.label), tweakTargetInfo('leader').groups.flatMap((g) => g.options).map((o) => o.label)]) {
      expect(labels.filter((l, i) => labels.indexOf(l) !== i)).toEqual([]);
    }
  });
  it('a leader is offered by civilization and leader, and a change to one is named so', () => {
    expect(tweakRowLabel('leader', 'LEADER_HARUN_AL_RASHID')).toBe('Arabia (Harun al-Rashid)');
    expect(autoTweakName('leader', 'LEADER_WASHINGTON')).not.toBe(autoTweakName('civilization', 'CIVILIZATION_AMERICA'));
  });
});

describe('ancient ruin rewards and difficulty levels', () => {
  it('name the game’s reward or level a change edits, not the change, and each once', () => {
    const p = newProject('Ruins', 'T', { typePrefix: 'T' });
    const level = { ...newHandicap('Nightmare') };
    const well = { ...newGoodyHut('Magic Well'), lists: { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_T_NIGHTMARE' }], removed: [{ HandicapType: 'HANDICAP_SETTLER' }] } } } as ModComponent;
    const gold = { ...newTweak('More gold'), area: 'goodyHut', row: { existing: 'GOODY_GOLD' }, lists: { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_T_NIGHTMARE' }] } } } as ModComponent;
    const settler = { ...newTweak('Easy start'), area: 'handicap', row: { existing: 'HANDICAP_SETTLER' }, lists: { HandicapInfo_Goodies: { added: [{ GoodyType: 'GOODY_T_MAGIC_WELL' }] } } } as ModComponent;
    level.lists = { HandicapInfo_Goodies: { added: [{ GoodyType: 'GOODY_T_MAGIC_WELL' }], removed: [{ GoodyType: 'GOODY_GOLD' }] } };
    p.components.push(level, well, gold, settler);
    const reward = goodyHutDoesWords(p, well as NewComponent, 'T').join(' ');
    expect(reward).toContain('“Settler”');
    expect(reward).not.toContain('Easy start');
    expect(reward.match(/Nightmare/g)).toHaveLength(1);
    const words = handicapDoesWords(p, level, 'T').join(' ');
    expect(words).toContain('“Gold”');
    expect(words).not.toMatch(/More gold|Magic Well/);
  });
});

describe('a table named by an SQL keyword', () => {
  it('is quoted when a row or its lists are copied', () => {
    const sql = [
      ...renderOp({ kind: 'cloneRow', table: 'Order', keyColumn: 'Type', sourceType: 'A', overrides: { Type: 'B' } }),
      ...renderOp({ kind: 'cloneChildRows', table: 'Order', parentColumn: 'Type', sourceType: 'A', newType: 'B' }),
    ].join('\n');
    expect(sql).not.toMatch(/(FROM|INTO) Order\b/);
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE "Order" (Type TEXT); INSERT INTO "Order" VALUES ('A'); ${sql}`);
    expect(db.prepare('SELECT COUNT(*) AS n FROM "Order" WHERE Type = \'B\'').get()).toEqual({ n: 2 });
  });
});

describe('a percentage the game counts in whole hundreds', () => {
  it('says the same in its hint, its check and the game: -1 to -199 leaves none, -200 or less is a loss', () => {
    // CvPlayer.cpp 1824-1825, CvUnit.cpp 13266: (100 + n) / 100 in whole numbers, times the gold.
    for (const n of [-1, -100, -199]) expect(wholeHundredsWords(n, false)).toBe('this takes all of it away');
    expect(wholeHundredsWords(-200, false)).toBe('this turns all of it into an equal loss');
    for (const [table, column] of [['Buildings', 'CapturePlunderModifier'], ['Traits', 'PlunderModifier']] as const) {
      const hint = columnWords(table, column)!.spec.hint!;
      expect(hint).toMatch(/-1 to -199 leaves none\.\n-200 or less costs (?:you|the enemy) gold instead\./);
    }
    for (const { table, columns } of Object.values(WHOLE_HUNDREDS)) for (const c of columns) {
      const hint = columnWords(table, c)!.spec.hint!;
      expect(hint, c).toMatch(/^Only whole hundreds count: /);
      // Held at 0 by the game, or the loss is said too.
      expect(HELD_AT_0.has(c) || /-200 or less/.test(hint), c).toBe(true);
    }
  });
});
