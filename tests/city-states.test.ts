/**
 * A new kind of item, the city-state (table
 * MinorCivilizations), and changes to the game's own 58. What the game's code
 * does with each setting is in docs/reference/game-code/city-states.md.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CITY_STATE_BASE, newCityState, newCivilization, newProject, newTweak } from '../src/core/factory';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { cloneChildTables, cloneRelationship } from '../src/core/schema/cloneCoverage';
import { childTablesFor, describeChildRow, keptBaseRowsOf, childTableSpec, OWN_NAME } from '../src/core/schema/childTables';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import { DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import { CITY_STATE_KINDS, cityStateColourOptions } from '../src/core/schema/cityStateKinds';
import { kindPriorities, usualPriorities, zeroForAll } from '../src/core/schema/cityStates';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import { loadProject } from '../src/core/migrate';
import type { CityStateComponent, ModComponent, ModProject, TweakComponent } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { namesEdit } from './support/lists';

const PATTERN = /^(MinorCivilizations|MinorCivilization_.*)$/;
const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('City-states', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const on = (p: ModProject, c: ModComponent, field: string) => issuesOf(p, c.id).filter((i) => i.field === field);
const cityState = (name: string, patch: Partial<CityStateComponent> = {}): CityStateComponent => ({ ...newCityState(name), ...patch });
const change = (target: string, patch: Partial<TweakComponent> = {}): TweakComponent => {
  const t = newTweak(`${target} changes`);
  t.area = 'cityState';
  t.row = { existing: target };
  return { ...t, ...patch };
};
const gameText = (p: ModProject) => generateMod(p).files.find((f) => f.path === 'XML/GameText.xml')!.content;
const textOf = (xml: string, key: string) => new RegExp(`<Row Tag="${key}">\\s*<Text>([^<]*)</Text>`).exec(xml)?.[1];

describe('the city-state kind', () => {
  it('is a kind of item everywhere: registry, Add menu, change area, method catalogue', () => {
    expect(COMPONENT_KINDS).toContain('cityState');
    expect(COMPONENT_DEFS.cityState.label).toBe('City-state');
    expect(tweakTargetInfo('cityState').table).toBe('MinorCivilizations');
    expect(tweakTargetInfo('cityState').types.size).toBe(58);
    expect(tweakTargetInfo('cityState').groups.map((g) => g.label)).toEqual(CITY_STATE_KINDS.map((k) => `${k.label} city-states`));
    expect(componentTypeName('cityState', cityState('Atlantis'), '')).toBe('MINOR_CIV_ATLANTIS');
    expect(componentMethodsUsed(cityState('Atlantis')).map((m) => m.id)).toContain('cloned.clone');
  });

  it('a new one is based on Riga, a Maritime city-state with the usual Maritime priorities', () => {
    expect(DEFAULT_CITY_STATE_BASE).toBe('MINOR_CIV_RIGA');
    const c = newCityState();
    expect(c.row.new).toBe('MINOR_CIV_RIGA');
    expect(c.texts.Adjective ?? '').toBe('');
    expect(kindPriorities('MINOR_TRAIT_MARITIME')).toEqual([
      { FlavorType: 'FLAVOR_NAVAL', Flavor: 8 },
      { FlavorType: 'FLAVOR_GROWTH', Flavor: 8 },
    ]);
  });

  it('keeps its base\'s priorities, never its city names', () => {
    expect(cloneChildTables('cityState').map((t) => t.table)).toEqual(['MinorCivilization_Flavors']);
    expect(cloneRelationship('cityState')!.omitted.map((o) => o.table)).toEqual(['MinorCivilization_CityNames']);
    expect(childTablesFor('cityState').map((s) => s.table).sort()).toEqual(['MinorCivilization_CityNames', 'MinorCivilization_Flavors']);
  });

  it('every column is a box or left out with a reason, for a new one and a change to the game', () => {
    const all = DB_TABLE_COLUMNS.MinorCivilizations!;
    const f = TABLE_FIELDS.MinorCivilizations!;
    const covered = [...f.featured, ...(f.hidden ?? []).map((h) => h.column), ...columnGroupColumns(f.groups)];
    expect([...covered].sort()).toEqual([...all].sort());
    const info = tweakTargetInfo('cityState');
    const managed = ['ID', 'Type', 'ShortDescription'];
    const texts = (info.textColumns ?? []).map((t) => t.column);
    expect([...info.columns, ...texts, ...info.hidden.map((h) => h.column), ...managed].sort()).toEqual([...all].sort());
    // The adjective and history are the same boxes as a new city-state's (texts.Adjective, texts.Civilopedia).
    expect(info.textColumns).toEqual([{ column: 'Adjective' }, { column: 'Civilopedia', long: true }]);
  });

  it('the usual priorities of each kind come from the game’s rows, by majority', () => {
    // Bratislava's extra City defence is not part of the Cultured set.
    expect(usualPriorities('MINOR_TRAIT_CULTURED').map((r) => r.FlavorType)).not.toContain('FLAVOR_CITY_DEFENSE');
    expect(kindPriorities('MINOR_TRAIT_MERCANTILE')).toEqual([{ FlavorType: 'FLAVOR_GOLD', Flavor: 10 }]);
    expect(kindPriorities('MINOR_TRAIT_MILITARISTIC')).toHaveLength(4);
    expect(zeroForAll().sort()).toEqual(['FLAVOR_EXPANSION', 'FLAVOR_NUKE', 'FLAVOR_WONDER']);
  });

  it('offers the 18 city-state colours, saying how many of the game’s share each', () => {
    const options = cityStateColourOptions();
    expect(options).toHaveLength(18);
    expect(options.find((o) => o.value === 'PLAYERCOLOR_MINOR_CYAN')!.label).toBe('Cyan (5 city-states of the game use it)');
    expect(options.find((o) => o.value === 'PLAYERCOLOR_MINOR_GOLDENROD')!.label).toMatch(/no city-state of the game uses it/);
  });
});

describe('a new city-state on the real database', () => {
  it('based on the default, it validates clean and its rows are right: names, adjective, city names, priorities, look', () => {
    const c = cityState('Atlantis', { texts: { Adjective: 'Atlantean', Civilopedia: 'Sunk long ago.' } });
    const p = loadProject(JSON.parse(JSON.stringify(projectOf(c))));
    const loaded = p.components[0] as CityStateComponent;
    expect(issuesOf(p, loaded.id)).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    const [row] = rows(db, 'SELECT * FROM MinorCivilizations WHERE Type = ?', 'MINOR_CIV_ATLANTIS');
    const [riga] = rows(db, "SELECT * FROM MinorCivilizations WHERE Type = 'MINOR_CIV_RIGA'");
    expect(row!.ID).toBe(59);
    // The look of its cities is Riga's, exactly (the game's own copy of it, trailing space and all, is what the game copies).
    for (const col of ['ArtDefineTag', 'ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix', 'MinorCivTrait', 'DefaultPlayerColor']) expect(row![col], col).toBe(riga![col]);
    expect(row!.ShortDescription).toBe(row!.Description);
    const xml = gameText(p);
    expect(textOf(xml, String(row!.Description))).toBe('Atlantis');
    expect(textOf(xml, String(row!.Adjective))).toBe('Atlantean');
    expect(textOf(xml, String(row!.Civilopedia))).toBe('Sunk long ago.');
    // Its capital is named after it.
    const names = rows(db, 'SELECT CityName FROM MinorCivilization_CityNames WHERE MinorCivType = ?', 'MINOR_CIV_ATLANTIS');
    expect(names.map((r) => textOf(xml, String(r.CityName)))).toEqual(['Atlantis']);
    // Riga's AI priorities, all of them.
    const flavours = (type: string) => rows(db, 'SELECT FlavorType, Flavor FROM MinorCivilization_Flavors WHERE MinorCivType = ? ORDER BY FlavorType', type);
    expect(flavours('MINOR_CIV_ATLANTIS')).toEqual(flavours('MINOR_CIV_RIGA'));
    db.close();
  });

  it('the copy keeps a trailing space in the look exactly, as the game\'s own files have it', () => {
    const c = cityState('Atlantis');
    const db = runOnRealDb(projectOf(c), PATTERN);
    // The export trimmed the space; put it back as the game's files have it, then copy.
    db.exec("UPDATE MinorCivilizations SET ArtStylePrefix = 'EUROPEAN ' WHERE Type = 'MINOR_CIV_RIGA'");
    db.exec("DELETE FROM MinorCivilizations WHERE Type = 'MINOR_CIV_ATLANTIS'");
    db.exec(generateMod(projectOf(c)).files.find((f) => f.path.startsWith('SQL/CityState_'))!.content);
    expect(rows(db, "SELECT ArtStylePrefix FROM MinorCivilizations WHERE Type = 'MINOR_CIV_ATLANTIS'")).toEqual([{ ArtStylePrefix: 'EUROPEAN ' }]);
    db.close();
  });

  it('no history writes none (its page shows none), not the base\'s or its name', () => {
    const c = cityState('Atlantis');
    const db = runOnRealDb(projectOf(c), PATTERN);
    expect(rows(db, "SELECT Civilopedia FROM MinorCivilizations WHERE Type = 'MINOR_CIV_ATLANTIS'")).toEqual([{ Civilopedia: null }]);
    db.close();
    // An empty adjective writes its name.
    expect(textOf(gameText(projectOf(c)), 'TXT_KEY_MINOR_CIV_ATLANTIS_ADJ')).toBe('Atlantis');
  });

  it('a new kind, colour, more city names and the usual priorities of its kind', () => {
    const c = cityState('Atlantis', {
      columns: { MinorCivTrait: 'MINOR_TRAIT_MERCANTILE', DefaultPlayerColor: 'PLAYERCOLOR_MINOR_GOLDENROD' },
      lists: {
        MinorCivilization_CityNames: { added: [{ CityName: 'Poseidonia' }] },
        MinorCivilization_Flavors: { added: [{ FlavorType: 'FLAVOR_GOLD', Flavor: 10 }], removed: [{ FlavorType: 'FLAVOR_NAVAL' }, { FlavorType: 'FLAVOR_GROWTH' }] },
      },
    });
    const p = projectOf(c);
    expect(issuesOf(p, c.id)).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    expect(rows(db, "SELECT MinorCivTrait, DefaultPlayerColor FROM MinorCivilizations WHERE Type = 'MINOR_CIV_ATLANTIS'")).toEqual([
      { MinorCivTrait: 'MINOR_TRAIT_MERCANTILE', DefaultPlayerColor: 'PLAYERCOLOR_MINOR_GOLDENROD' },
    ]);
    const xml = gameText(p);
    expect(rows(db, "SELECT CityName FROM MinorCivilization_CityNames WHERE MinorCivType = 'MINOR_CIV_ATLANTIS'").map((r) => textOf(xml, String(r.CityName)))).toEqual(['Atlantis', 'Poseidonia']);
    expect(rows(db, "SELECT FlavorType, Flavor FROM MinorCivilization_Flavors WHERE MinorCivType = 'MINOR_CIV_ATLANTIS' ORDER BY FlavorType")).toEqual([
      { FlavorType: 'FLAVOR_EXPANSION', Flavor: 0 },
      { FlavorType: 'FLAVOR_GOLD', Flavor: 10 },
      { FlavorType: 'FLAVOR_NUKE', Flavor: 0 },
      { FlavorType: 'FLAVOR_WONDER', Flavor: 0 },
    ]);
    db.close();
    const details = generateMod(p).explain.find((e) => e.title === 'City-state: Atlantis')!.details.join(' ');
    expect(details).toMatch(/Mercantile: it gives happiness/);
    expect(details).toMatch(/capital is named “Atlantis”/);
    expect(details).toMatch(/in some games, not every one/);
  });

  it('a new city-state based on another of this mod\'s keeps its priorities, after its edits', () => {
    const a = cityState('Atlantis', { lists: { MinorCivilization_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: 12 }] } } });
    const b = cityState('Lemuria', { row: { new: 'MINOR_CIV_ATLANTIS' } });
    const p = projectOf(a, b);
    expect(issuesOf(p, b.id)).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    expect(rows(db, "SELECT Flavor FROM MinorCivilization_Flavors WHERE MinorCivType = 'MINOR_CIV_LEMURIA' AND FlavorType = 'FLAVOR_NAVAL'")).toEqual([{ Flavor: 12 }]);
    expect(rows(db, "SELECT COUNT(*) AS n FROM MinorCivilization_CityNames WHERE MinorCivType = 'MINOR_CIV_LEMURIA'")).toEqual([{ n: 1 }]);
    db.close();
  });
});

describe('checks', () => {
  it('a missing or unknown kind or colour is an error', () => {
    for (const [col, value] of [
      ['MinorCivTrait', null],
      ['MinorCivTrait', 'MINOR_TRAIT_PIRATE'],
      ['DefaultPlayerColor', null],
      ['DefaultPlayerColor', 'PLAYERCOLOR_MINOR_PLAID'],
    ] as const) {
      const c = cityState('Atlantis', { columns: { [col]: value } });
      expect(on(projectOf(c), c, col).map((i) => i.severity), `${col} ${value}`).toContain('error');
      const t = change('MINOR_CIV_GENEVA', { columns: { [col]: value } });
      expect(on(projectOf(t), t, col).map((i) => i.severity), `change ${col} ${value}`).toContain('error');
    }
    // The reason says what follows in the game.
    const c = cityState('Atlantis', { columns: { MinorCivTrait: null } });
    expect(on(projectOf(c), c, 'MinorCivTrait')[0]!.message).toMatch(/gives nothing, and the game shows errors/);
  });

  it('a civilization’s colour is a warning: it looks like that civilization', () => {
    const c = cityState('Atlantis', { columns: { DefaultPlayerColor: 'PLAYERCOLOR_AMERICA' } });
    expect(on(projectOf(c), c, 'DefaultPlayerColor').map((i) => i.severity)).toEqual(['warning']);
  });

  it('no city names is a warning: its capital takes a civilization\'s city name', () => {
    const c = cityState('Atlantis', { lists: { MinorCivilization_CityNames: { removed: [{ CityName: OWN_NAME }] } } });
    expect(on(projectOf(c), c, 'MinorCivilization_CityNames').map((i) => i.message).join(' ')).toMatch(/no city names, so its capital takes the name of a city from a civilization/);
    const t = change('MINOR_CIV_GENEVA', { lists: { MinorCivilization_CityNames: { removed: [{ CityName: 'TXT_KEY_CITYSTATE_GENEVA' }] } } });
    expect(on(projectOf(t), t, 'MinorCivilization_CityNames').map((i) => i.severity)).toEqual(['warning']);
  });

  it('a capital named like a game civilization\'s city, a game city-state, or a city of this mod is a warning', () => {
    // Kabul is a city of Persia in the game.
    const kabul = cityState('Kabul Two', { lists: { MinorCivilization_CityNames: { removed: [{ CityName: OWN_NAME }], added: [{ CityName: 'Kabul' }] } } });
    expect(on(projectOf(kabul), kabul, 'MinorCivilization_CityNames').map((i) => i.message).join(' ')).toMatch(/“Kabul”, is also a city name of the game’s Persia/);
    const paris = cityState('Paris');
    expect(on(projectOf(paris), paris, 'MinorCivilization_CityNames').map((i) => i.message).join(' ')).toMatch(/the game’s France/);
    const geneva = cityState('New Geneva', { lists: { MinorCivilization_CityNames: { removed: [{ CityName: OWN_NAME }], added: [{ CityName: 'Geneva' }] } } });
    expect(on(projectOf(geneva), geneva, 'MinorCivilization_CityNames').map((i) => i.message).join(' ')).toMatch(/city-state Geneva/);
    const civ = newCivilization('Atlantis Empire');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonia']) };
    const own = cityState('Poseidonia');
    expect(on(projectOf(civ, own), own, 'MinorCivilization_CityNames').map((i) => i.message).join(' ')).toMatch(/this mod’s civilization “Atlantis Empire”/);
    // A name of its own is quiet; a change renaming Geneva to a city of Persia warns on its new name.
    expect(on(projectOf(cityState('Atlantis')), cityState('Atlantis'), 'MinorCivilization_CityNames')).toEqual([]);
    const renamed = change('MINOR_CIV_GENEVA', { texts: { Description: 'Kabul' } });
    expect(on(projectOf(renamed), renamed, 'texts.Description').map((i) => i.severity)).toEqual(['warning']);
    // The game's own Kabul (a clash in the game itself) is not this mod's doing.
    const kept = change('MINOR_CIV_KABUL', { columns: { DefaultPlayerColor: 'PLAYERCOLOR_MINOR_WHITE' } });
    expect(on(projectOf(kept), kept, 'texts.Description')).toEqual([]);
  });

  it('a new kind with the old kind\'s priorities is a warning naming the usual ones', () => {
    const c = cityState('Atlantis', { columns: { MinorCivTrait: 'MINOR_TRAIT_MERCANTILE' } });
    const msg = on(projectOf(c), c, 'MinorCivilization_Flavors').map((i) => i.message).join(' ');
    expect(msg).toMatch(/now Mercantile, but its goals are still the Maritime ones \(Naval 8, Growth 8\)/);
    expect(msg).toMatch(/Mercantile city-states have Gold 10/);
    const t = change('MINOR_CIV_GENEVA', { columns: { MinorCivTrait: 'MINOR_TRAIT_MARITIME' } });
    expect(on(projectOf(t), t, 'MinorCivilization_Flavors').map((i) => i.message).join(' ')).toMatch(/now Maritime, but its goals are still the Religious ones \(Religion 10\)/);
    // With the new kind's priorities set, it is quiet.
    const fixed = change('MINOR_CIV_GENEVA', {
      columns: { MinorCivTrait: 'MINOR_TRAIT_MARITIME' },
      lists: { MinorCivilization_Flavors: { removed: [{ FlavorType: 'FLAVOR_RELIGION' }], added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: 8 }, { FlavorType: 'FLAVOR_GROWTH', Flavor: 8 }] } },
    });
    expect(on(projectOf(fixed), fixed, 'MinorCivilization_Flavors')).toEqual([]);
  });

  it('leaving out a goal every game city-state sets to 0 is a warning: missing counts as 5', () => {
    const c = cityState('Atlantis', { lists: { MinorCivilization_Flavors: { removed: [{ FlavorType: 'FLAVOR_WONDER' }] } } });
    expect(on(projectOf(c), c, 'MinorCivilization_Flavors').map((i) => i.message).join(' ')).toMatch(/leave out Wonders, which every city-state of the game has at 0. A goal left out counts as 5, not 0/);
    const none = change('MINOR_CIV_RIGA', {
      lists: { MinorCivilization_Flavors: { removed: ['FLAVOR_EXPANSION', 'FLAVOR_NUKE', 'FLAVOR_WONDER', 'FLAVOR_NAVAL', 'FLAVOR_GROWTH'].map((f) => ({ FlavorType: f })) } },
    });
    expect(on(projectOf(none), none, 'MinorCivilization_Flavors').map((i) => i.message).join(' ')).toMatch(/no goals, so every one counts as 5/);
  });
});

describe('a change to a game city-state', () => {
  it('a new kind and colour run on the real database; its lists are the game\'s', () => {
    const t = change('MINOR_CIV_GENEVA', {
      columns: { MinorCivTrait: 'MINOR_TRAIT_MERCANTILE', DefaultPlayerColor: 'PLAYERCOLOR_MINOR_GOLDENROD' },
      lists: {
        MinorCivilization_Flavors: { removed: [{ FlavorType: 'FLAVOR_RELIGION' }], added: [{ FlavorType: 'FLAVOR_GOLD', Flavor: 10 }] },
        MinorCivilization_CityNames: { added: [{ CityName: 'Carouge' }] },
      },
    });
    const p = projectOf(t);
    expect(issuesOf(p, t.id)).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    expect(rows(db, "SELECT MinorCivTrait, DefaultPlayerColor FROM MinorCivilizations WHERE Type = 'MINOR_CIV_GENEVA'")).toEqual([
      { MinorCivTrait: 'MINOR_TRAIT_MERCANTILE', DefaultPlayerColor: 'PLAYERCOLOR_MINOR_GOLDENROD' },
    ]);
    expect(rows(db, "SELECT FlavorType FROM MinorCivilization_Flavors WHERE MinorCivType = 'MINOR_CIV_GENEVA' ORDER BY FlavorType").map((r) => r.FlavorType)).toEqual([
      'FLAVOR_EXPANSION',
      'FLAVOR_GOLD',
      'FLAVOR_NUKE',
      'FLAVOR_WONDER',
    ]);
    const names = rows(db, "SELECT CityName FROM MinorCivilization_CityNames WHERE MinorCivType = 'MINOR_CIV_GENEVA'").map((r) => String(r.CityName));
    expect(names[0]).toBe('TXT_KEY_CITYSTATE_GENEVA');
    expect(textOf(gameText(p), names[1]!)).toBe('Carouge');
    db.close();
    expect(childTableSpec('MinorCivilization_CityNames')!.describe!({ CityName: 'TXT_KEY_CITYSTATE_GENEVA' }, () => '')).toBe('Geneva');
  });

  it('a new adjective and history are written as text of their own, on the real database', () => {
    const t = change('MINOR_CIV_GENEVA', { texts: { Adjective: 'Genfer', Civilopedia: 'A lake city.' } });
    const p = projectOf(t);
    expect(issuesOf(p, t.id)).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    const [row] = rows(db, "SELECT Adjective, Civilopedia FROM MinorCivilizations WHERE Type = 'MINOR_CIV_GENEVA'");
    const xml = gameText(p);
    expect(textOf(xml, String(row!.Adjective))).toBe('Genfer');
    expect(textOf(xml, String(row!.Civilopedia))).toBe('A lake city.');
    db.close();
    expect(generateMod(p).explain.map((e) => e.details.join(' ')).join(' ')).toMatch(/new adjective: “Genfer”; new history: “A lake city.”/);
    // Words for a text the area does not offer are not written, and say so.
    const odd = change('MINOR_CIV_GENEVA', { texts: { Strategy: 'x' } });
    expect(issuesOf(projectOf(odd), odd.id).map((i) => i.message).join(' ')).toMatch(/not written/);
  });

  it('a new name rewrites the key its name, screens and capital share', () => {
    const t = change('MINOR_CIV_GENEVA', { texts: { Description: 'Genf' } });
    const xml = gameText(projectOf(t));
    expect(xml).toContain('<Delete Tag="TXT_KEY_CITYSTATE_GENEVA"/>');
    expect(textOf(xml, 'TXT_KEY_CITYSTATE_GENEVA')).toBe('Genf');
  });

  it('a new city-state’s list starts with its own name', () => {
    const c = cityState('Atlantis');
    expect(keptBaseRowsOf(childTableSpec('MinorCivilization_CityNames')!, undefined, { component: c })).toEqual([{ CityName: OWN_NAME }]);
    expect(describeChildRow(childTableSpec('MinorCivilization_CityNames')!, { CityName: OWN_NAME })).toBe('Its own name');
  });

  it('removing its own name survives a rename, with no false message', () => {
    const c = cityState('Atlantis', { lists: { MinorCivilization_CityNames: { removed: [{ CityName: OWN_NAME }], added: [{ CityName: 'Poseidonia' }] } } });
    const renamed = { ...c, name: 'Mu' };
    const p = projectOf(renamed);
    expect(issuesOf(p, renamed.id).filter((i) => i.field === 'MinorCivilization_CityNames')).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    const xml = gameText(p);
    // Not saved yet, so its game name follows the new name too.
    expect(rows(db, "SELECT CityName FROM MinorCivilization_CityNames WHERE MinorCivType = 'MINOR_CIV_MU'").map((r) => textOf(xml, String(r.CityName)))).toEqual(['Poseidonia']);
    db.close();
    // Kept, its own name follows the rename.
    const kept = { ...cityState('Atlantis'), name: 'Mu' };
    expect(textOf(gameText(projectOf(kept)), 'TXT_KEY_MINOR_CIV_MU_CITYNAME__1')).toBe('Mu');
    // A removal of a name it never had says so, without blaming a base.
    const odd = cityState('Atlantis', { lists: { MinorCivilization_CityNames: { removed: [{ CityName: 'Nowhere' }] } } });
    expect(issuesOf(projectOf(odd), odd.id).map((i) => i.message).join(' ')).toMatch(/it does not start with “Nowhere”/);
  });

  it('two changes to Geneva, each adding names, write keys of their own', () => {
    const a = { ...change('MINOR_CIV_GENEVA', { lists: { MinorCivilization_CityNames: { added: [{ CityName: 'Lausanne' }] } } }), name: 'Geneva west' };
    const b = { ...change('MINOR_CIV_GENEVA', { texts: { Description: 'Genf', Adjective: 'Genfer' }, lists: { MinorCivilization_CityNames: { added: [{ CityName: 'Bern' }] } } }), name: 'Geneva east' };
    const p = projectOf(a, b);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    const xml = gameText(p);
    expect(rows(db, "SELECT CityName FROM MinorCivilization_CityNames WHERE MinorCivType = 'MINOR_CIV_GENEVA'").map((r) => textOf(xml, String(r.CityName)) ?? r.CityName)).toEqual([
      // The game's own key, its text rewritten by the rename.
      'Genf',
      'Lausanne',
      'Bern',
    ]);
    db.close();
    expect(xml).toContain('TXT_KEY_MINOR_CIV_GENEVA_GENEVA_EAST_5CAM_NAME');
    expect(xml).toContain('TXT_KEY_MINOR_CIV_GENEVA_GENEVA_EAST_5CAM_ADJECTIVE');
  });
});

describe('"Find a rule" on a change to the global rules', () => {
  it('is not part of the mod', () => {
    const t = { ...newTweak('Rules'), area: 'defines', row: { existing: '' }, ext: { ...newTweak('Rules').ext, ruleFilter: 'friends, allies' } } as TweakComponent;
    expect(generateMod(projectOf(t)).files.some((f) => f.content.includes('friends, allies'))).toBe(false);
  });
});
