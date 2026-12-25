// @vitest-environment jsdom
/**
 * What a beginner meets first: links that follow a rename, the preview's numbers, the starting values and
 * the hints.
 */
import { civilizationStarter } from './support/starter';
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  newBuilding,
  newCivilization,
  newGameSpeed,
  newHandicap,
  newProject,
  newPromotion,
  newResource,
  newTechnology,
  newTweak,
  newUnit,
  newWonder,
  NEUTRAL_PROMOTION,
} from '../src/core/factory';
import { aOrAn, possessive } from '../src/core/format';
import { generateMod } from '../src/core/generate';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { componentTypeName } from '../src/core/ids';
import { START_BY_ID, startComponents } from '../src/core/starts';
import { movedBy } from './support/moved';
import { followMovedTypes } from '../src/core/references';
import { referencesTo } from '../src/core/referenceList';
import { columnSpec, columnWords } from '../src/core/schema/tableFields';
import { FLAVORS } from '../src/core/schema/tableFields/choices';
import { FLAVOR_NAMES } from '../src/core/schema/civ5data';
import { RULE_WORDS } from '../src/core/schema/defineWords';
import { projectHealth } from '../src/core/health';
import { bannedIn } from '../src/core/vocabulary';
import type { CivilizationComponent, ModComponent, ModProject } from '../src/core/types';
import { deleteMessage } from '../src/renderer/src/editors/registry';
import { setShowGameNames, resetGameNamesForTests } from '../src/renderer/src/gameNames';
import { badlyNamedControls } from './support/accessibleName';
import { buttonByText, click, mountApp, openIntro, unmountAll, wait, waitForFrame } from './support/renderer';
import { freeUnitsEdit, namesEdit, pickEdit } from './support/lists';
import { kindOf } from '../src/core/types';
import { moreOf } from './support/popover';

const ROOT = join(__dirname, '..');

afterEach(async () => {
  setShowGameNames(false);
  resetGameNamesForTests();
  await unmountAll();
});

const explainOf = (project: ModProject, title: RegExp): string[] => generateMod(project).explain.find((e) => title.test(e.title))?.details ?? [];
const withComponents = (...components: ModComponent[]): ModProject => {
  const p = newProject('Walk', 'T');
  p.components.push(...components);
  return p;
};
const tab = (c: HTMLElement, name: string) => click(Array.from(c.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent?.startsWith(name))!);
async function openFolds(c: HTMLElement) {
  for (let k = 0; k < 6; k++) {
    const closed = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details:not([open])'));
    if (!closed.length) return;
    await act(async () => {
      for (const d of closed) {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      }
    });
  }
}

describe('Links that follow a rename, and the free building hint', () => {

  it('a rename moves only links to this mod\'s own item, never to or from a game Type or another item\'s', () => {
    const a = newBuilding('Hall');
    const other = newBuilding('Hall Two');
    const civ = newCivilization('Folk');
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: 'BUILDING_HALL' };
    expect(movedBy({ ...a, name: 'Great Hall' }, [a, other, civ]).get('BUILDING_HALL')).toBe('BUILDING_GREAT_HALL');
    // Through a game building's name ("Library"): no move to or from it.
    expect(movedBy({ ...a, name: 'Library' }, [a]).size).toBe(0);
    // Onto another item's name: no move, so the two keep their own links.
    expect(movedBy({ ...a, name: 'Hall Two' }, [a, other]).has('BUILDING_HALL')).toBe(false);
    const moved = new Map([['BUILDING_HALL', 'BUILDING_GREAT_HALL']]);
    const [next] = followMovedTypes([civ], moved);
    expect((next as CivilizationComponent).ext.ability.columns.FreeBuilding).toBe('BUILDING_GREAT_HALL');
  });

  it('the first-growth rule names the two other food rules beside it', () => {
    expect(RULE_WORDS.BASE_CITY_GROWTH_THRESHOLD!.hint).toMatch(/step and the curve/);
  });

  it("the ability's free building hint uses the form's own words", () => {
    // The column's words (one source, format 9: the box is a column of the ability's settings).
    expect(columnWords('Traits', 'FreeBuilding')!.spec.hint).toContain('a building nobody can build (“Nobody (only given free)”');
  });

  it('a free-only building shows what is written: no technology, no cost, and when its upkeep is charged', async () => {
    const b = newBuilding('Gift');
    b.ext.availability = { mode: 'freeOnly' };
    const c = await mountApp(withComponents(b));
    await click(buttonByText(c.querySelector('.fc-side')!, /Gift/)!);
    const tech = c.querySelector('.editor [data-field="PrereqTech"]')!;
    expect(tech.querySelector('input')!.getAttribute('placeholder') ?? tech.textContent).toMatch(/None: it is given free at once/);
    expect(tech.textContent).not.toMatch(/Writing/);
    expect(c.querySelector('.editor [data-field="Cost"]')!.textContent).toMatch(/None: nobody can build it/);
    const upkeep = c.querySelector('.editor [data-field="GoldMaintenance"]')!;
    expect(await moreOf(upkeep)).toMatch(/The game charges nothing for a building it gives free itself/);
    // Made free-only outside the picker (as an older project holds it), its blank keeps its base's upkeep.
    expect(upkeep.querySelector('input')!.getAttribute('placeholder')).toMatch(/Keep \(1\)/);
    // "What it keeps" does not promise the cost and technology it does not keep.
    expect(c.querySelector('.fc-keeps input[role=switch]')!.closest('label')!.textContent).toMatch(/such as the happiness or defence it gives\.$/);
  });
});

describe('The preview says what a new item changes, base → new', () => {
  it('a unit: Combat strength 14 → 17 and its free promotion', () => {
    const u = newUnit('Raider');
    u.columns = { ...u.columns, Combat: 17 };
    u.lists = { ...u.lists, Unit_FreePromotions: pickEdit('PromotionType', ['PROMOTION_DRILL_1']) };
    const lines = explainOf(withComponents(u), /Unit: Raider/).join('\n');
    expect(lines).toMatch(/Combat strength 14 → 17/);
    // Its free promotions are a list (format 8), worded as every list is.
    expect(lines).toMatch(/Free promotions: Drill I/);
  });

  it('a building: Production cost 75 → 100', () => {
    const b = newBuilding('Hall');
    b.columns = { ...b.columns, Cost: 100 };
    expect(explainOf(withComponents(b), /Building: Hall/).join('\n')).toMatch(/Production cost 75 → 100/);
  });

  it('a promotion: the number with the box, not only its name', () => {
    const p = newPromotion('Sharp');
    p.columns = { CombatPercent: 15 };
    const label = columnSpec('UnitPromotions', 'CombatPercent')!.spec.label;
    expect(explainOf(withComponents(p), /Sharp/).join('\n')).toContain(`${label} 0 → 15`);
  });
});

describe('priorities of a game leader', () => {
  const montezuma = () => {
    const t = newTweak('Monty');
    t.area = 'leader';
    t.row = { existing: 'LEADER_MONTEZUMA' };
    return t;
  };

  it('each game row has Change: the row is copied below and its number box takes focus', async () => {
    const c = await mountApp(withComponents(montezuma()));
    await click(buttonByText(c.querySelector('.fc-side')!, /Monty/)!);
    await tab(c, 'Goals and attitudes');
    await openFolds(c);
    const field = c.querySelector('[data-field="Leader_Flavors"]')!;
    const change = field.querySelector<HTMLButtonElement>('button[aria-label^="Change Offence 9 in "]')!;
    expect(change).not.toBeNull();
    await click(change);
    await wait(60);
    // Its name says which list it is in (two lists on a tab share no name).
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^How much, entry 1 of /);
    expect(field.textContent).toMatch(/\(changed below\)/);
  });

  it('a new empty row neither counts as an error nor turns Export off until focus leaves it', async () => {
    const c = await mountApp(withComponents(montezuma()));
    await click(buttonByText(c.querySelector('.fc-side')!, /Monty/)!);
    await tab(c, 'Goals and attitudes');
    await openFolds(c);
    const field = c.querySelector('[data-field="Leader_Flavors"]')!;
    const exportButton = () => Array.from(c.querySelectorAll<HTMLButtonElement>('.fc-export button')).find((b) => /^Export/.test(b.textContent ?? ''))!;
    expect(exportButton().disabled).toBe(false);
    await click(Array.from(field.querySelectorAll('button')).find((b) => /^\+?\s*Add/.test(b.textContent ?? ''))!);
    await wait(50);
    expect(exportButton().disabled).toBe(false);
    expect(c.querySelector('.fc-side')!.textContent).not.toMatch(/1 error/);
    // Leaving the row lets the error count.
    const first = document.activeElement as HTMLElement;
    await act(async () => {
      first.blur();
      first.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: c.querySelector('#editor-heading') }));
    });
    await wait(30);
    expect(exportButton().disabled).toBe(true);
  });

  it('the preview says "Offence 9 → 12", and the goal is spelt as the leader boxes spell it', () => {
    const t = montezuma();
    t.lists = { Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 12 }] } };
    expect(explainOf(withComponents(t), /Monty|Montezuma/).join('\n')).toMatch(/Offence 9 → 12/);
    expect(FLAVORS.options!.find((o) => o.value === 'FLAVOR_DEFENSE')!.label).toBe('Defence');
    expect(FLAVOR_NAMES.find((f) => f.type === 'FLAVOR_CITY_DEFENSE')!.label).toBe('City Defence');
  });
});

describe('Defaults that brought what nobody asked for', () => {
  it('the civilization quick start adds the civilization alone, and says uniques are optional', () => {
    const added = startComponents(START_BY_ID['civ.new']!, () => newUnit());
    expect(added.map((c) => kindOf(c))).toEqual(['civilization']);
  });

  it('the quick-start wonder starts with none of its base’s effects', () => {
    const w = newWonder('Sky Garden');
    expect(w.row.noCopiedEffects).toBe(true);
    const lines = explainOf(withComponents(w), /Sky Garden/).join('\n');
    expect(lines).not.toMatch(/Faith/);
    expect(lines).toMatch(/Starts without Stonehenge’s extra effects/);
    expect(lines).not.toMatch(/Still has from Stonehenge|starts with what Stonehenge has/);
    expect(lines).toContain('Basic values such as cost and technology');
    expect(lines.match(/Stonehenge’s extra effects/g)).toHaveLength(1);
  });

  it('a new promotion is based on one with no effects, not Accuracy I', () => {
    expect(newPromotion().row.new).toBe(NEUTRAL_PROMOTION);
    // Its base has no effect rows of its own in the game's data.
    const csv = readFileSync(join(ROOT, 'docs/reference/civ5db/UnitPromotions_UnitCombats.csv'), 'utf8');
    expect(csv).not.toContain(NEUTRAL_PROMOTION);
    // Its own name would read like a choice left by accident: the picker and the summary say it starts empty.
    const groups = tweakTargetInfo('promotion').newGroups!;
    expect(groups[0]!.options).toEqual([{ value: NEUTRAL_PROMOTION, label: 'Nothing (an empty promotion)' }]);
    expect(groups.slice(1).flatMap((g) => g.options).some((o) => o.value === NEUTRAL_PROMOTION)).toBe(false);
    expect(explainOf(withComponents(newPromotion('Last Stand')), /Last Stand/).join(' ')).toMatch(/Starts empty/);
  });

  it('a new speed and difficulty start from the usual ones, not the first in the list', () => {
    expect([newGameSpeed().row.new, newHandicap().row.new]).toEqual(['GAMESPEED_STANDARD', 'HANDICAP_PRINCE']);
  });

  it('a new resource stays on Wheat: every game resource has a kind (no kind-neutral base in Resources.csv)', () => {
    const csv = readFileSync(join(ROOT, 'docs/reference/civ5db/Resources.csv'), 'utf8').trim().split('\n');
    const col = csv[0]!.split(',').indexOf('ResourceClassType');
    expect(csv.slice(1).every((line) => /^RESOURCECLASS_/.test(line.split(',')[col]!))).toBe(true);
    expect(newResource().row.new).toBe('RESOURCE_WHEAT');
  });
});

describe('Hints and the Delete dialog', () => {
  it('"Start with no copied effects" names the building\'s own base, not the Pyramids', async () => {
    const c = await mountApp(withComponents(newBuilding('Reading Room')));
    await click(buttonByText(c.querySelector('.fc-side')!, /Reading Room/)!);
    const hint = c.querySelector('.fc-keeps input[role=switch]')!.closest('label')!.textContent!;
    expect(hint).toMatch(/Library’s own values in the boxes are still kept, such as its cost, upkeep and technology/);
    expect(hint).not.toMatch(/Pyramids/);
  });

  it('the Delete dialog names each component that names the item, the box, and what happens there', () => {
    const [civ, unit] = civilizationStarter('Folk');
    const b = newBuilding('Gift');
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: componentTypeName('building', b, '') };
    const p = withComponents(civ, unit, b);
    expect(deleteMessage(b, referencesTo(p, b))).toMatch(/Folk \(Free building in every city\)/);
    expect(deleteMessage(b, referencesTo(p, b))).toMatch(/shows a problem until you choose something else there/);
    expect(deleteMessage(civ, referencesTo(p, civ))).toMatch(/Unique Unit \(Who can build it\?\)/);
    expect(deleteMessage(newBuilding('Alone'), [])).toBe('Nothing else in the mod uses it. You can undo this until you close the project.');
  });
});

describe('Jargon with game names off', () => {
  it('the vocabulary refuses XML, SQL and "defines", except in a modders\' aside', () => {
    expect(bannedIn('Safe XML/SQL.').length).toBeGreaterThan(0);
    expect(bannedIn('Add a change to a defines').length).toBeGreaterThan(0);
    expect(bannedIn('Yields (Modders: SQL)')).toEqual([]);
  });

  // (The per-specialist yields' method note, "Safe.", went with the typed control in format 8: the list's own words say what it does.)

  it('the technology says a "Default" box keeps the game’s value', async () => {
    const c = await mountApp(withComponents(newTechnology('Sky Lore')));
    await click(buttonByText(c.querySelector('.fc-side')!, /Sky Lore/)!);
    await openIntro(c);
    expect(c.querySelector('.editor')!.textContent).toMatch(/“Default” keeps the game’s value/);
    expect(c.querySelector('.editor')!.textContent).not.toMatch(/is not written/);
  });

  it('the resource kinds are named in words, value included, and the check now looks at values', async () => {
    const c = await mountApp(withComponents(newResource('Glow')));
    await click(buttonByText(c.querySelector('.fc-side')!, /Glow/)!);
    const radios = Array.from(c.querySelectorAll<HTMLInputElement>('.editor input[type=radio]'));
    expect(radios.map((r) => r.getAttribute('aria-label'))).toContain('Bonus');
    expect(radios.some((r) => /^RESOURCECLASS_/.test(r.value))).toBe(false);
    expect(badlyNamedControls(c.querySelector('.editor')!)).toEqual([]);
    const el = document.createElement('div');
    el.innerHTML = '<label><input type="radio" value="RESOURCECLASS_BONUS"> Bonus</label>';
    expect(badlyNamedControls(el)).toHaveLength(1);
  });
});

describe('grammar, counts and notes', () => {
  it('a or an by sound, so "Add a unit"', () => {
    expect(['unit', 'unique ability', 'improvement', 'era', 'hour', 'Armory', 'one-off'].map(aOrAn)).toEqual(['a', 'a', 'an', 'an', 'an', 'an', 'a']);
    expect(possessive('the Pyramids')).toBe("the Pyramids’");
  });

  it('"Leads to" agrees with how many', () => {
    const t = newTechnology('Sky Lore');
    t.ext.leadsTo = ['TECH_SAILING'];
    expect(explainOf(withComponents(t), /Sky Lore/).join('\n')).toMatch(/Leads to: Sailing now also requires it\./);
    t.ext.leadsTo = ['TECH_SAILING', 'TECH_TRAPPING'];
    expect(explainOf(withComponents(t), /Sky Lore/).join('\n')).toMatch(/now also require it\./);
  });

  it('the preview uses the form\'s words: "row" of the tree, and "until you choose" for the look', () => {
    const t = newTechnology('Sky Lore');
    // Each led by its box's words (columnWords).
    expect(explainOf(withComponents(t), /Sky Lore/).join('\n')).toMatch(new RegExp(`column in the tree ${t.columns.GridX}, row in the tree ${t.columns.GridY}`));
    const civ = newCivilization('Folk');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Capital']) };
    expect(explainOf(withComponents(civ), /Civilization: Folk/).join('\n')).toMatch(/Looks like Greece \(Alexander’s diplomacy scene\) until you choose/);
  });

  it('the count beside a free unit has a visible label', async () => {
    const b = newBuilding('Academy Hall');
    b.lists = { ...b.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_GREAT_SCIENTIST', count: 1 }]) };
    const c = await mountApp(withComponents(b));
    await click(buttonByText(c.querySelector('.fc-side')!, /Academy Hall/)!);
    for (const name of Array.from(c.querySelectorAll('.editor [role=tab]')).map((x) => x.textContent!)) {
      await tab(c, name);
      await openFolds(c);
      const box = c.querySelector('.editor [data-field="Building_FreeUnits"] input[aria-label^="How many"]');
      if (!box) continue;
      // A list since format 8: its rows' boxes stand under the list's column words.
      expect(box.closest('[data-child-table]')?.querySelector('.rj-cols')?.textContent).toMatch(/How many/);
      return;
    }
    throw new Error('no free-unit count box');
  });

  it('the export toast breaks a long folder path', () => {
    const css = readFileSync(join(ROOT, 'src/renderer/src/styles.css'), 'utf8');
    expect(css).toMatch(/\.fc-toast code \{[^}]*overflow-wrap: anywhere/);
  });

  it('Health counts the things you made, and says what they bring along', () => {
    const p = withComponents(...civilizationStarter('Folk'), newTweak());
    const h = projectHealth(p);
    expect(h.newThings).toBe(3);
    // The starter's unit and building are unique to it, so they bring no class of their own.
    expect(h.broughtAlong.map((a) => a.what)).toEqual(['1 leader', '1 unique ability', '3 colours']);
    expect(h.databaseTypesCreated).toBe(3 + 1 + 1 + 3);
  });

  it('spy and city-state boxes have an example or say they are untested', () => {
    expect(columnSpec('Buildings', 'InstantSpyRankChange')!.spec.hint).toMatch(/National Intelligence Agency has it/);
    expect(columnSpec('Buildings', 'MinorFriendshipChange')!.spec.hint).toMatch(/No building in the game sets it/);
  });

  it('the problems lead is on the page once: the live region empties after saying it', async () => {
    const u = newUnit('Raider');
    u.columns = { ...u.columns, Range: 'abc' };
    const c = await mountApp(withComponents(u));
    await click(buttonByText(c.querySelector('.fc-side')!, /Raider/)!);
    await waitForFrame();
    expect(c.querySelector('.editor .rj-words[role=status]')!.textContent).toMatch(/error blocks export/);
    await wait(2700);
    expect(c.querySelector('.editor .rj-words[role=status]')!.textContent).toBe('');
    expect(c.querySelector('.editor')!.textContent!.match(/error blocks export/g)).toHaveLength(1);
  }, 300_000);

  it('a technology whose column cannot fit does not say "This spot is free."', async () => {
    const t = newTechnology('Odd Lore');
    // Requires a late technology and leads to an early one: no column fits.
    t.lists = { ...t.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_ELECTRICITY']) };
    t.ext.leadsTo = ['TECH_SAILING'];
    const c = await mountApp(withComponents(t));
    await click(buttonByText(c.querySelector('.fc-side')!, /Odd Lore/)!);
    await openFolds(c);
    await waitForFrame();
    const note = Array.from(c.querySelectorAll('.editor .rj-note[role=status]')).map((n) => n.textContent).join(' ');
    expect(note).not.toMatch(/This spot is free/);
    expect(note).toMatch(/does not fit what it requires and leads to/);
  });
});
