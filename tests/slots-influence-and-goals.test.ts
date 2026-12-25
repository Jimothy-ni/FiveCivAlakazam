/**
 * Left-out tables (docs/reference/game-code/other-settings.md, "Left-out tables"): the tables that were left
 * out with a reason a modder could still reach a goal through. A Great Work slot's, a kind of city-state's and an
 * influence level's pictures and words (changes to the game's rows), and a new flavor. Each new write is applied to the
 * real all-DLC export and its row read back exactly; the screens' lookups by name still find every row.
 */

import { describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { newCivilization, newFlavor, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { exportPicture } from '../src/core/art/pictures';
import { chooseArtEncoding } from '../src/core/art/artFormat';
import { createImage } from '../src/core/vendor/modules/image';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import { markedProject } from './support/ownFiles';

function onDb(p: ModProject, check: (db: DatabaseSync) => void): void {
  const updates = modUpdateFiles(p);
  const db = freshRealDb(replacedTexts(updates));
  try {
    expect(applyUpdateFiles(db, updates)).toEqual([]);
    check(db);
  } finally {
    db.close();
  }
}
const all = (db: DatabaseSync, sql: string, ...args: string[]) => db.prepare(sql).all(...args) as Record<string, unknown>[];
const text = (db: DatabaseSync, tag: unknown) => (db.prepare('SELECT Text FROM Language_en_US WHERE Tag = ?').get(String(tag)) as { Text?: string } | undefined)?.Text;
const issues = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
let changes = 0;
const change = (area: TweakTarget, existing: string, f: (t: TweakComponent) => void = () => {}): TweakComponent => {
  const t = newTweak(`Change ${++changes}`);
  t.area = area;
  t.row = { existing };
  f(t);
  return t;
};
const projectOf = (...parts: TweakComponent[]): ModProject => {
  const p = markedProject('Left out', 'Test');
  p.properties.typePrefix = 'LO';
  p.components.push(...parts);
  return p;
};
const withPicture = (p: ModProject, id: string, width: number, height: number) => {
  p.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width, height });
  return p;
};

describe('Great Work slots', () => {
  it('a change to the writing slots writes its own pictures and tooltips; the screens still find the row by its name', () => {
    const t = change('greatWorkSlot', 'GREAT_WORK_SLOT_LITERATURE', (x) => {
      x.texts = { SlotsToolTipText: 'Book slots: [number]', EmptyToolTipText: 'An empty shelf' };
      x.assets = { slotFilled: 'full' };
      x.columns = { EmptyIcon: 'GreatWorks_Artifact_Empty.dds' };
    });
    const p = withPicture(projectOf(t), 'full', 64, 64);
    onDb(p, (db) => {
      const rows = all(db, 'SELECT ID, Type, SlotsToolTipText, EmptyToolTipText, FilledIcon, EmptyIcon FROM GreatWorkSlots ORDER BY ID');
      // Three rows, the game's IDs and names, only the writing slot changed.
      expect(rows.map((r) => [r.ID, r.Type])).toEqual([
        [1, 'GREAT_WORK_SLOT_ART_ARTIFACT'],
        [2, 'GREAT_WORK_SLOT_LITERATURE'],
        [3, 'GREAT_WORK_SLOT_MUSIC'],
      ]);
      const w = rows[1]!;
      expect(w.EmptyIcon).toBe('GreatWorks_Artifact_Empty.dds');
      expect(String(w.FilledIcon)).toMatch(/^FC_AB12CD34_SlotFilledTweak_[A-Za-z0-9_]+\.dds$/);
      // The {1} blank is the game's own, so the building tooltip's count still fills it in (InfoTooltipInclude.lua 279).
      expect(text(db, w.SlotsToolTipText)).toBe('Book slots: {1_NumSlots}');
      expect(text(db, w.EmptyToolTipText)).toBe('An empty shelf');
      // The others are the game's.
      expect(rows[0]).toMatchObject({ FilledIcon: 'GreatWorks.dds', EmptyIcon: 'GreatWorks_Empty.dds', SlotsToolTipText: 'TXT_KEY_GREAT_WORK_SLOT_ART_ARTIFACT_SLOTS_TOOLTIP' });
      // Every lookup by name the screens make (CityView.lua 363; ChooseArchaeologyPopup.lua 97-98) still finds its row.
      for (const type of ['GREAT_WORK_SLOT_ART_ARTIFACT', 'GREAT_WORK_SLOT_LITERATURE', 'GREAT_WORK_SLOT_MUSIC']) {
        expect(all(db, 'SELECT Type FROM GreatWorkSlots WHERE Type = ?', type)).toHaveLength(1);
      }
      // The buildings still name the slot kind.
      expect(all(db, "SELECT Type FROM Buildings WHERE GreatWorkSlotType = 'GREAT_WORK_SLOT_LITERATURE'").length).toBeGreaterThan(0);
    });
    expect(issues(p, t.id)).toEqual([]);
  });

  it('a slot picture is written as the four looks of the game’s buttons, uncompressed', () => {
    const src = createImage(32, 32);
    for (let i = 0; i < src.data.length; i += 4) src.data.set([100, 50, 200, 255], i);
    const strip = exportPicture(src, 'slotFilled', 'fit');
    expect([strip.width, strip.height]).toEqual([32, 128]);
    const at = (look: number) => [...strip.data.subarray(look * 32 * 32 * 4, look * 32 * 32 * 4 + 4)];
    // As it is; lit 36% toward white; as it is; dimmed to 55% (the game's GreatWorks_Artifact.dds, measured).
    expect(at(0)).toEqual([100, 50, 200, 255]);
    expect(at(1)).toEqual([Math.round(100 + 0.36 * 155), Math.round(50 + 0.36 * 205), Math.round(200 + 0.36 * 55), 255]);
    expect(at(2)).toEqual([100, 50, 200, 255]);
    expect(at(3)).toEqual([55, 28, 110, 255]);
    expect(chooseArtEncoding(strip, 'slotFilled', 'compressed')).toBe('A8R8G8B8');
  });

  it('an overlay picture of another shape gets clear margins, not black bars', () => {
    const wide = createImage(64, 32);
    for (let i = 0; i < wide.data.length; i += 4) wide.data.set([255, 255, 255, 255], i);
    const icon = exportPicture(wide, 'kindIcon', 'fit');
    expect([icon.width, icon.height]).toEqual([32, 32]);
    expect(icon.data[3]).toBe(0);
    expect(icon.data[(16 * 32 + 16) * 4 + 3]).toBe(255);
    const background = exportPicture(wide, 'kindBackground', 'fit');
    expect([background.width, background.height]).toEqual([524, 300]);
    expect(background.data[3]).toBe(255);
  });
});

describe('Kinds of city-state', () => {
  it('a change to the Maritime kind writes its pictures and heading; ID and Type stay the game’s', () => {
    const t = change('cityStateKind', 'MINOR_TRAIT_MARITIME', (x) => {
      x.texts = { Description: 'Seafaring City-States' };
      x.assets = { kindIcon: 'anchor', kindBackground: 'sea' };
      x.columns = { TraitTitleIcon: 'CityStatePopupTop500.dds' };
    });
    const p = withPicture(withPicture(projectOf(t), 'anchor', 64, 64), 'sea', 1048, 600);
    onDb(p, (db) => {
      const rows = all(db, 'SELECT ID, Type, Description, TraitIcon, TraitTitleIcon, BackgroundImage FROM MinorCivTraits ORDER BY ID');
      // The five kinds keep their numbers and names, which the game's code matches (CvEnums.h 2561-2572).
      expect(rows.map((r) => [r.ID, r.Type])).toEqual([
        [0, 'MINOR_TRAIT_CULTURED'],
        [1, 'MINOR_TRAIT_MILITARISTIC'],
        [2, 'MINOR_TRAIT_MARITIME'],
        [3, 'MINOR_TRAIT_MERCANTILE'],
        [4, 'MINOR_TRAIT_RELIGIOUS'],
      ]);
      const m = rows[2]!;
      expect(String(m.TraitIcon)).toMatch(/^FC_AB12CD34_CityStateKindIconTweak_[A-Za-z0-9_]+\.dds$/);
      expect(String(m.BackgroundImage)).toMatch(/^FC_AB12CD34_CityStateKindBackgroundTweak_[A-Za-z0-9_]+\.dds$/);
      expect(m.TraitTitleIcon).toBe('CityStatePopupTop500.dds');
      expect(text(db, m.Description)).toBe('Seafaring City-States');
      expect(rows[0]).toEqual({ ID: 0, Type: 'MINOR_TRAIT_CULTURED', Description: 'TXT_KEY_MINOR_TRAIT_CULTURED', TraitIcon: 'CityStateCultured.dds', TraitTitleIcon: 'CityStatePopupTop200.dds', BackgroundImage: 'citystatebackgroundculture.dds' });
      // Every city-state still finds its kind (CityBannerManager.lua 511 looks the kind up by the city-state's MinorCivTrait).
      expect(all(db, 'SELECT m.Type FROM MinorCivilizations m LEFT JOIN MinorCivTraits t ON t.Type = m.MinorCivTrait WHERE t.Type IS NULL')).toEqual([]);
    });
    expect(issues(p, t.id)).toEqual([]);
  });
});

describe('Influence levels', () => {
  it('a change to Friends and to Angry writes the side each fills, its backdrop and its marker', () => {
    const friends = change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_FRIENDS', (x) => {
      x.columns = { StatusIcon: 'CityStateMeterBlue32.dds', StatusMeterIconAtlasIndex: 0 };
      x.assets = { statusBar: 'bar' };
    });
    const angry = change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_ANGRY', (x) => {
      x.columns = { NegativeStatusMeter: 'CityStateMeterBaseOrange.dds' };
      x.assets = { statusIcon: 'disc' };
    });
    const p = withPicture(withPicture(projectOf(friends, angry), 'bar', 162, 14), 'disc', 32, 32);
    onDb(p, (db) => {
      const rows = all(db, 'SELECT Type, StatusIcon, PositiveStatusMeter, NegativeStatusMeter, StatusMeterIconAtlasIndex FROM MinorCivTraits_Status');
      const by = new Map(rows.map((r) => [r.Type, r]));
      expect(rows).toHaveLength(6);
      const f = by.get('MINOR_FRIENDSHIP_STATUS_FRIENDS')!;
      expect(f).toMatchObject({ StatusIcon: 'CityStateMeterBlue32.dds', NegativeStatusMeter: null, StatusMeterIconAtlasIndex: 0 });
      // Its own bar on the side Friends fills (the right), the other side still empty.
      expect(String(f.PositiveStatusMeter)).toMatch(/^FC_AB12CD34_InfluenceBarTweak_[A-Za-z0-9_]+\.dds$/);
      const a = by.get('MINOR_FRIENDSHIP_STATUS_ANGRY')!;
      expect(a).toMatchObject({ PositiveStatusMeter: null, NegativeStatusMeter: 'CityStateMeterBaseOrange.dds', StatusMeterIconAtlasIndex: 2 });
      expect(String(a.StatusIcon)).toMatch(/^FC_AB12CD34_InfluenceBackdropTweak_[A-Za-z0-9_]+\.dds$/);
      // The other four are the game's, and every name the screens ask for is there (CityStateStatusHelper.lua 68-90).
      expect(by.get('MINOR_FRIENDSHIP_STATUS_WAR')).toEqual({ Type: 'MINOR_FRIENDSHIP_STATUS_WAR', StatusIcon: 'CityStateMeterRed32.dds', PositiveStatusMeter: null, NegativeStatusMeter: 'CityStateMeterBaseRed.dds', StatusMeterIconAtlasIndex: 2 });
      expect([...by.keys()].sort()).toEqual(
        ['ALLIES', 'FRIENDS', 'NEUTRAL', 'AFRAID', 'ANGRY', 'WAR'].map((s) => `MINOR_FRIENDSHIP_STATUS_${s}`).sort()
      );
    });
    expect(issues(p, friends.id)).toEqual([]);
    expect(issues(p, angry.id)).toEqual([]);
  });

  it('refuses the bar of the side a level leaves empty, and a marker the game has no picture for', () => {
    const t = change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_ALLIES', (x) => {
      x.columns = { NegativeStatusMeter: 'CityStateMeterBaseRed.dds', StatusMeterIconAtlasIndex: 5 };
    });
    const found = issues(projectOf(t), t.id);
    expect(found.find((i) => i.field === 'NegativeStatusMeter')?.severity).toBe('error');
    expect(found.find((i) => i.field === 'StatusMeterIconAtlasIndex')?.severity).toBe('error');
  });

  it('refuses a picture column set to nothing, which would hand the screens an empty file name', () => {
    const t = change('cityStateKind', 'MINOR_TRAIT_RELIGIOUS', (x) => {
      x.columns = { TraitIcon: null };
    });
    expect(issues(projectOf(t), t.id).find((i) => i.field === 'TraitIcon')?.severity).toBe('error');
  });
});

describe('A goal of this mod’s own (flavor)', () => {
  const flavorProject = () => {
    const p = markedProject('Goals', 'Test');
    p.properties.typePrefix = 'ABC';
    const goal = newFlavor('Mercenary');
    const civ = newCivilization('Avalon');
    civ.lists = { ...civ.lists, Civilization_CityNames: { added: [{ CityName: 'Camelot' }] }, Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_ABC_MERCENARY', Flavor: 8 }] } };
    const unit = newUnit('Sellsword');
    unit.lists = { ...unit.lists, Unit_Flavors: { added: [{ FlavorType: 'FLAVOR_ABC_MERCENARY', Flavor: 20 }] } };
    p.components.push(goal, civ, unit);
    return { p, goal, civ, unit };
  };

  it('is one Flavors row of its name, weighed by the leader and the unit that name it; the game’s 38 stay', () => {
    const { p, goal, civ, unit } = flavorProject();
    const updates = modUpdateFiles(p);
    const sql = updates.find((u) => u.path.endsWith('Flavor_Mercenary.sql'));
    expect(sql?.content).toContain("INSERT OR IGNORE INTO Flavors (Type) VALUES ('FLAVOR_ABC_MERCENARY');");
    const db = freshRealDb(replacedTexts(updates));
    try {
      expect(applyUpdateFiles(db, updates)).toEqual([]);
      const flavors = all(db, 'SELECT ID, Type FROM Flavors ORDER BY ID');
      // The game's 38 keep their IDs and names; the new one comes after them.
      expect(flavors).toHaveLength(39);
      expect(flavors.slice(0, 38).map((f) => f.ID)).toEqual([...Array(38).keys()]);
      expect(flavors[38]).toEqual({ ID: 38, Type: 'FLAVOR_ABC_MERCENARY' });
      expect(all(db, "SELECT Flavor FROM Leader_Flavors WHERE FlavorType = 'FLAVOR_ABC_MERCENARY'")).toEqual([{ Flavor: 8 }]);
      expect(all(db, "SELECT Flavor FROM Unit_Flavors WHERE FlavorType = 'FLAVOR_ABC_MERCENARY'")).toEqual([{ Flavor: 20 }]);
      // A second mod declaring the same goal: its statement is kept out, no error, one row.
      db.exec(sql!.content);
      expect(all(db, "SELECT ID FROM Flavors WHERE Type = 'FLAVOR_ABC_MERCENARY'")).toEqual([{ ID: 38 }]);
    } finally {
      db.close();
    }
    for (const c of [goal, civ, unit]) expect(issues(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    expect(issues(p, goal.id)).toEqual([]);
  });

  it('says when nothing of the mod gives it a value, and refuses a name the game already has', () => {
    const p = markedProject('Goals', 'Test');
    const unused = newFlavor('Orchards');
    const naval = newFlavor('Naval');
    p.components.push(unused, naval);
    expect(issues(p, unused.id).map((i) => `${i.severity}: ${i.message}`).join('\n')).toMatch(/^warning: .*nothing in this mod gives this goal a value yet/);
    expect(issues(p, naval.id).some((i) => i.severity === 'error')).toBe(true);
  });
});
