/** What a new technology, civilization or Civilopedia page takes from the game's own it is made from (src/core/startFrom.ts). */
import { describe, expect, it } from 'vitest';
import { newProject } from '../src/core/factory';
import { DB_CIVILIZATIONS } from '../src/core/schema/civ5db.generated';
import { onFreeSquares } from '../src/core/freeSquares';
import { baseChildRows, baseRow } from '../src/core/schema/baseRows';
import { BASE_CIVILIZATIONS, TECHNOLOGIES } from '../src/core/schema/civ5data';
import { ERA_TECH_SPANS, FIRST_FREE_COLUMN, TECHNOLOGIES_FIELDS } from '../src/core/schema/tableFields/technologies';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { freshFrom, startsWith } from '../src/core/startFrom';
import { validateProject } from '../src/core/validate';
import type { ChildRow, CivilizationComponent, ModProject } from '../src/core/types';
import { basedOnKind } from '../src/renderer/src/addChoices';

const area = (target: string) => TWEAK_TARGETS.find((t) => t.target === target)!;
const withIt = (c: ReturnType<typeof freshFrom>): ModProject => { const p = newProject('P', 'T'); return { ...p, components: onFreeSquares(p, [c!]) }; };

describe('a technology', () => {
  it('every one of the game’s can be started from: its era, cost, lists and what it requires, on a square to the right of that', () => {
    for (const t of TECHNOLOGIES) {
      expect(basedOnKind(area('technology'), t.type), t.type).toBe('technology');
      const p = withIt(freshFrom('technology', t.type));
      const c = p.components[0]!;
      const base = baseRow('Technologies', t.type)!;
      expect(c.columns, t.type).toMatchObject({ Era: base.Era, Cost: base.Cost });
      for (const list of ['Technology_ORPrereqTechs', 'Technology_FreePromotions', 'Technology_DomainExtraMoves', 'Technology_Flavors', 'Technology_TradeRouteDomainExtraRange'])
        expect(c.lists![list]?.added ?? [], `${t.type}: ${list}`).toEqual(baseChildRows(list, t.type));
      for (const needed of t.prereqs) expect(c.columns.GridX, `${t.type} after ${needed}`).toBeGreaterThan(TECHNOLOGIES.find((x) => x.type === needed)!.gridX);
      if (t.prereqs.length) expect((c.lists!.Technology_PrereqTechs!.added as ChildRow[]).map((r) => r.PrereqTech).sort()).toEqual([...t.prereqs].sort());
      expect(TECHNOLOGIES.some((x) => x.gridX === c.columns.GridX && x.gridY === c.columns.GridY), t.type).toBe(false);
      expect(validateProject(p).filter((i) => i.severity === 'error'), t.type).toEqual([]);
    }
  });
  it('Optics lets units embark, Compass gives its range, and neither speaks the other’s quote', () => {
    expect(freshFrom('technology', 'TECH_OPTICS')!.columns).toMatchObject({ AllowsEmbarking: 1 });
    expect(freshFrom('technology', 'TECH_OPTICS')!.columns).not.toHaveProperty('AudioIntro');
    expect(freshFrom('technology', 'TECH_COMPASS')!.lists!.Technology_TradeRouteDomainExtraRange!.added).toMatchObject([{ Range: 10 }]);
  });
});

describe('a civilization and a page', () => {
  it('a civilization: its look, its leader scene and its colours; nothing else that is not a civilization to play', () => {
    // The game's “secondary” colour is the one that shows most: 5CAM's main colour.
    const colours = (civ: string) => { const { primaryColor, secondaryColor } = DB_CIVILIZATIONS.find((x) => x.type === civ)!; return { primaryColor: secondaryColor, secondaryColor: primaryColor }; };
    expect(colours('CIVILIZATION_ROME').primaryColor).not.toEqual(colours('CIVILIZATION_ROME').secondaryColor);
    for (const { civ, leader } of BASE_CIVILIZATIONS) {
      const c = freshFrom('civilization', civ) as CivilizationComponent;
      expect(c.ext, civ).toMatchObject({ borrowArtFromCiv: civ, borrowSceneFromLeader: leader, ...colours(civ) });
      expect(validateProject(withIt(c)).filter((i) => i.severity === 'error'), civ).toEqual([]);
    }
    expect(freshFrom('civilization', 'CIVILIZATION_BARBARIAN')).toBeUndefined();
  });
  it('a page: its section', () => {
    expect(freshFrom('concept', 'CONCEPT_CITIES')!.columns).toMatchObject({ CivilopediaHeaderType: 'HEADER_CITIES', Advisor: 'ECONOMIC' });
  });
  it('a kind 5CAM cannot make offers nothing, and each that it can says what the new one starts with', () => {
    for (const t of ['specialist', 'terrain', 'leader', 'yield']) expect(basedOnKind(area(t), [...area(t).types][0]!)).toBeUndefined();
    expect(startsWith('unit')).toMatch(/as a copy/);
    expect(startsWith('civilization')).not.toMatch(/copy/);
  });
});

it('the column hint of a technology is worked out from the tree itself', () => {
  const hint = TECHNOLOGIES_FIELDS.words!.numbers!.find((f) => f.column === 'GridX')!.hint!;
  const [first, last] = [ERA_TECH_SPANS[0]!, ERA_TECH_SPANS.at(-1)!];
  expect(hint).toMatch(new RegExp(`^${first.label} ${first.minX}–${first.maxX} up to ${last.label} ${last.minX}–${last.maxX}\\. For a new era, ${FIRST_FREE_COLUMN} or more\\.\n`));
});
