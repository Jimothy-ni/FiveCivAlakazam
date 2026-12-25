/**
 * No label made by a machine from the game's code names where a player reads a name: a label is the game's own name for
 * the thing, or words written for it. The lists are read from the app's data, so a new list, picker or setting is covered.
 */
import { describe, expect, it } from 'vitest';
import { newCivilization, newProject, newPromotion, newUnit } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import { columnKind, gameTypeLabel, hasTypeLabel, typePackage } from '../src/core/schema/catalog';
import { DB_GREAT_WORKS, DB_POLICIES, DB_TRAITS } from '../src/core/schema/civ5db.generated';
import { allChildTableSpecs, choiceLabel, choiceValues } from '../src/core/schema/childTables';
import { TABLE_FIELDS } from '../src/core/schema/tableFields';
import type { ColumnChoices } from '../src/core/schema/tableFields/types';
import { allSettings } from '../src/core/settings';
import { validateProject } from '../src/core/validate';

/** Every picker over the game's things: a list's column, or a box of an item's own row. */
const pickers: { where: string; table: string | undefined; choices: ColumnChoices }[] = [
  ...allChildTableSpecs().flatMap((s) => s.columns.flatMap((c) => (c.ref ? [{ where: `${s.table}.${c.column}`, table: c.refTable, choices: c.ref }] : []))),
  ...Object.entries(TABLE_FIELDS).flatMap(([table, spec]) =>
    spec.groups.flatMap((g) => [
      ...(g.selects ?? []).map((x) => ({ column: x.column, choices: x as ColumnChoices })),
      ...(g.texts ?? []).flatMap((x) => (x.choices ? [{ column: x.column, choices: x.choices }] : [])),
    ]).map((x) => ({ where: `${table}.${x.column}`, table: columnKind(table, x.column)?.replace(/^ref:/, ''), choices: x.choices }))
  ),
];

/** A code's look: words joined by _ or run together (YIELD_GOLD, GoldYield), or a number stuck to a word (ability2). */
const CODE = /[A-Za-z]_[A-Za-z]|\b[A-Z]?[a-z]+[A-Z][a-z]+[A-Z]?[a-z]*\b|\b[a-z]{3,}\d+\b/;
/** Names that only look like a code. */
const NAMES = /\b(?:MacArthur|McKinley|DirectX|FiveCivAlakazam|YouTube)\b/g;

describe('labels in plain words', () => {
  it('no choice of any picker reads as a code', () => {
    expect(pickers.length).toBeGreaterThan(100);
    const bad = pickers.flatMap((p) => [...choiceValues(p.choices)].flatMap((v) => {
      const label = choiceLabel(p.choices, v) ?? '';
      return !label.trim() || CODE.test(label.replace(NAMES, '')) ? [`${p.where}: ${v} is “${label}”`] : [];
    }));
    expect(bad).toEqual([]);
  });

  it('no setting’s label reads as a code', () => {
    expect(allSettings().filter((s) => CODE.test(s.label.replace(NAMES, ''))).map((s) => `${s.id}: ${s.label}`)).toEqual([]);
  });

  it('what a mod needs a download for is named, never spelled from its code', () => {
    const bad = pickers.flatMap((p) => [...choiceValues(p.choices)].flatMap((v) => {
      const from = typePackage(p.table, v);
      return from && !hasTypeLabel(v) ? [`${p.where}: ${v} is “${from.label}”`] : [];
    }));
    expect(bad).toEqual([]);
    expect(gameTypeLabel('MINOR_CIV_APPROACH_BULLY')).toBe('Bully');
    expect(typePackage('GoodyHuts', 'GOODY_PANTHEON_FAITH')?.label).toBe('Faith for a pantheon');
  });

  it('abilities, policies and Great Works have the names the game shows', () => {
    const label = (rows: readonly { type: string; label: string }[], type: string) => rows.find((r) => r.type === type)?.label;
    expect(label(DB_TRAITS, 'TRAIT_DIPLOMACY_GREAT_PEOPLE')).toBe('Nobel Prize');
    expect(label(DB_TRAITS, 'TRAIT_FIGHT_WELL_DAMAGED')).toBe('Bushido');
    expect(label(DB_POLICIES, 'POLICY_TRADE_UNIONS')).toBe('Mercenary Army');
    expect(label(DB_GREAT_WORKS, 'GREAT_WORK_EL_INGENIOSO')).toBe('Don Quixote');
    for (const rows of [DB_TRAITS, DB_POLICIES, DB_GREAT_WORKS]) expect(new Set(rows.map((r) => r.label)).size).toBe(rows.length);
  });

  it('a message about a likeness names this mod’s promotion by its name', () => {
    const p = newProject('Likeness', 'T', { typePrefix: 'QXZ' });
    const promotion = newPromotion('Final Stand');
    promotion.columns = { HPHealedIfDestroyEnemy: 20 };
    promotion.row = { new: 'PROMOTION_HEAL_IF_DESTROY_ENEMY' };
    const unit = newUnit('Footman');
    unit.row = { ...unit.row, new: 'UNIT_PIKEMAN' };
    const civ = newCivilization('Clan');
    unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    unit.lists = { Unit_FreePromotions: { added: [{ PromotionType: componentTypeName('promotion', promotion, 'QXZ') }] } };
    p.components = [civ, unit, promotion];
    const said = validateProject(p).map((i) => i.message).join('\n');
    expect(said).toMatch(/close to Ottomans’ Janissary.*Final Stand/);
    expect(said).not.toMatch(/Qxz final/);
  });
});
