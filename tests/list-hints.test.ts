/** A list's hint has one source, its spec, so a corrected hint is the one on the screen; its blank amounts are the game's. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allChildTableSpecs, childTableSpec, rowAmount } from '../src/core/schema/childTables';
import { FIELD_LABELS } from '../src/core/schema/fieldLabels';
import { listWordsOf } from '../src/core/schema/listWords';
import { columnLabel } from '../src/core/schema/tableFields';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import type { NewKind } from '../src/core/types';

const GAME = (JSON.parse(readFileSync(join(__dirname, 'fixtures/civ5-schema.json'), 'utf8')) as { tables: Record<string, { columns: { name: string; default?: string }[] } | undefined> }).tables;

describe('the hint of a list', () => {
  it('is written once', () => {
    // A new civilization's names are typed one per line, not as rows: that box alone has a hint of its own.
    const twice = allChildTableSpecs()
      .filter((s) => !s.presentNewOnly)
      .flatMap((s) => Object.entries(FIELD_LABELS).filter(([, labels]) => labels?.[s.table]?.hint !== undefined).map(([kind]) => `${kind}: ${s.table}`));
    expect(twice).toEqual([]);
  });

  it('is the spec’s wherever the list is shown', () => {
    const other: string[] = [];
    for (const s of allChildTableSpecs()) {
      for (const kind of s.kinds) if (kind !== 'tweak' && !s.presentNewOnly && listWordsOf({ kind: kind as NewKind }, s).hint !== s.hint) other.push(`${kind}: ${s.table}`);
      for (const t of TWEAK_TARGETS) if (t.childTables.some((x) => x.table === s.table) && listWordsOf({ change: t.target }, s).hint !== s.hint) other.push(`${t.target}: ${s.table}`);
    }
    expect(other).toEqual([]);
  });

  it('names boxes by their labels, and every unit city-states lack', () => {
    expect(childTableSpec('Belief_BuildingClassFaithPurchase')!.hint).toContain(`“${columnLabel('Buildings', 'UnlockedByBelief')}”`);
    expect(childTableSpec('Belief_EraFaithUnitPurchase')!.hint).toContain(`“${columnLabel('Units', 'RequiresFaithPurchaseEnabled')}”`);
    for (const unit of ['Scout', 'Atomic Bomb', 'Nuclear Missile', 'Carrier', 'Cargo Ship', 'Caravan', 'Archaeologist']) expect(childTableSpec('Building_FreeUnits')!.hint).toContain(unit);
  });

  it('says which lists and settings only the last of several abilities gives (CvPlayerTraits::InitPlayerTraits assigns them)', () => {
    const hint = childTableSpec('Leader_Traits')!.hint!;
    for (const words of ['yields in every city', 'percent yields', 'trade partners', 'incoming trade routes', 'natural wonders', 'strategic resources, more of a resource', 'strategic resources by terrain', 'the improvement that gives a combat bonus', 'units it cannot train']) expect(hint).toContain(words);
  });
});

describe('a blank amount', () => {
  it('is the default of the game’s table wherever that gives something', () => {
    const wrong: string[] = [];
    for (const s of allChildTableSpecs()) {
      const values = s.columns.filter((c) => !s.key.includes(c.column));
      for (const c of values.filter((x) => x.kind === 'number' || x.kind === 'percent')) {
        const game = Number(GAME[s.table]?.columns.find((x) => x.name === c.column)?.default ?? 0);
        // A list of several columns may leave one to the game without a word; a list's only amount says it.
        if (c.gameDefault !== undefined ? c.gameDefault !== game : values.length === 1 && game > 0) wrong.push(`${s.table}.${c.column}: ${game}`);
        if (c.gameDefault !== undefined && c.required) wrong.push(`${s.table}.${c.column}: asked for`);
        if (values.length === 1 && c.gameDefault === undefined && s.present !== 'lines' && !c.required) wrong.push(`${s.table}.${c.column}: not asked for`);
      }
    }
    expect(wrong).toEqual([]);
    expect(rowAmount('Unit_ResourceQuantityRequirements', { ResourceType: 'RESOURCE_IRON' }, 'Cost')).toBe(1);
    expect(rowAmount('Building_ResourceQuantityRequirements', { ResourceType: 'RESOURCE_IRON' }, 'Cost')).toBe(0);
  });
});
