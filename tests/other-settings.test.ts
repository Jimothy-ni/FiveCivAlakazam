/**
 * docs/reference/game-code/other-settings.md, "Settings outside the guided editors": the
 * settings the game reads that a modder sets without 5CAM, now offered. Each new write is applied to the real all-DLC
 * export and its row read back exactly.
 */

import { noteBeside } from './support/reasonNotes';
import { describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { newBuilding, newCityState, newEra, newImprovement, newProject, newPromotion, newResource, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { componentTypeName } from '../src/core/ids';
import type { ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import { fieldLabel } from '../src/core/schema/fieldLabels';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { columnLabel, columnWords } from '../src/core/schema/tableFields';

/** The mod's XML and SQL applied, in load order, to the real all-DLC export; no file may fail. */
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
const row = (db: DatabaseSync, table: string, type: string, columns: string[], key = 'Type') =>
  db.prepare(`SELECT ${columns.map((c) => `"${c}"`).join(', ')} FROM "${table}" WHERE "${key}" = ?`).get(type) as Record<string, unknown>;
const text = (db: DatabaseSync, tag: unknown) => (db.prepare('SELECT Text FROM Language_en_US WHERE Tag = ?').get(String(tag)) as { Text?: string } | undefined)?.Text;
const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Other settings', 'Test');
  p.components.push(...components);
  return p;
};
const issues = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
let changes = 0;
const change = (area: TweakTarget, existing: string, f: (t: TweakComponent) => void = () => {}): TweakComponent => {
  const t = newTweak(`Change ${++changes}`);
  t.area = area;
  t.row = { existing };
  f(t);
  return t;
};

describe('Buildings', () => {
  it('a new building writes its stop, its theming tip and the art its model comes with', () => {
    const b = newBuilding('Reactor');
    b.row = { ...b.row, new: 'BUILDING_LIBRARY' };
    b.columns = { ReplacementBuildingClass: 'BUILDINGCLASS_UNIVERSITY', ArtDefineTag: 'COLESSEUM' };
    b.texts = { ...b.texts, ThemingBonusHelp: 'Put two works of one era together.' };
    const p = projectOf(b);
    const type = componentTypeName('building', b, p.properties.typePrefix ?? '');
    onDb(p, (db) => {
      const r = row(db, 'Buildings', type, ['ReplacementBuildingClass', 'ArtDefineTag', 'DisplayPosition', 'ArtInfoCulturalVariation', 'ArtInfoEraVariation', 'ArtInfoRandomVariation', 'ThemingBonusHelp']);
      expect({ ...r, ThemingBonusHelp: undefined }).toEqual({
        ReplacementBuildingClass: 'BUILDINGCLASS_UNIVERSITY',
        ArtDefineTag: 'COLESSEUM',
        // The Colosseum's own (Buildings.csv): placed as a wonder's model, with its cultural variation.
        DisplayPosition: 2,
        ArtInfoCulturalVariation: 1,
        ArtInfoEraVariation: 0,
        ArtInfoRandomVariation: 0,
        ThemingBonusHelp: undefined,
      });
      expect(text(db, r.ThemingBonusHelp)).toBe('Put two works of one era together.');
    });
    // The Library has no theming bonus: the tip would never be shown.
    expect(issues(p, b.id).map((i) => i.message).join('\n')).toMatch(/is never shown/);
  });

  it('a change to a game building writes the same, and the art its new model comes with', () => {
    const t = change('building', 'BUILDING_LIBRARY', (x) => {
      x.columns = { ReplacementBuildingClass: 'BUILDINGCLASS_UNIVERSITY', ArtDefineTag: 'COLESSEUM' };
    });
    const m = change('building', 'BUILDING_MUSEUM', (x) => {
      x.texts = { ...x.texts, ThemingBonusHelp: 'Three of one era.' };
    });
    const p = projectOf(t, m);
    onDb(p, (db) => {
      expect(row(db, 'Buildings', 'BUILDING_LIBRARY', ['ReplacementBuildingClass', 'ArtDefineTag', 'DisplayPosition', 'ArtInfoCulturalVariation'])).toEqual({
        ReplacementBuildingClass: 'BUILDINGCLASS_UNIVERSITY',
        ArtDefineTag: 'COLESSEUM',
        DisplayPosition: 2,
        ArtInfoCulturalVariation: 1,
      });
      expect(text(db, row(db, 'Buildings', 'BUILDING_MUSEUM', ['ThemingBonusHelp']).ThemingBonusHelp)).toBe('Three of one era.');
    });
    expect(issues(p, m.id)).toEqual([]);
  });

  it('refuses a building that stops once its own kind can be built', () => {
    const t = change('building', 'BUILDING_LIBRARY', (x) => {
      x.columns = { ReplacementBuildingClass: 'BUILDINGCLASS_LIBRARY' };
    });
    expect(issues(projectOf(t), t.id).filter((i) => i.severity === 'error').map((i) => i.message).join('\n')).toMatch(/names its own kind/);
  });
});

describe('Build actions, automation, eras, encyclopedia words', () => {
  it('a change writes a build’s advisor note and where its technology lists it, and an automation that asks first', () => {
    const b = change('build', 'BUILD_FARM', (x) => {
      x.columns = { ShowInTechTree: 0, ShowInPedia: 0 };
      x.texts = { ...x.texts, Recommendation: 'Farms feed your cities.' };
    });
    const a = change('automation', 'AUTOMATE_EXPLORE', (x) => (x.columns = { ConfirmCommand: 1 }));
    onDb(projectOf(b, a), (db) => {
      const r = row(db, 'Builds', 'BUILD_FARM', ['ShowInTechTree', 'ShowInPedia', 'Recommendation']);
      expect({ ShowInTechTree: r.ShowInTechTree, ShowInPedia: r.ShowInPedia }).toEqual({ ShowInTechTree: 0, ShowInPedia: 0 });
      expect(text(db, r.Recommendation)).toBe('Farms feed your cities.');
      expect(row(db, 'Automates', 'AUTOMATE_EXPLORE', ['ConfirmCommand'])).toEqual({ ConfirmCommand: 1 });
    });
  });

  it('an era’s short name, new and changed', () => {
    const e = newEra('Space');
    e.texts = { ...e.texts, ShortDescription: 'Space Age' };
    const t = change('era', 'ERA_ANCIENT', (x) => (x.texts = { ...x.texts, ShortDescription: 'Old' }));
    const p = projectOf(e, t);
    const type = componentTypeName('era', e, p.properties.typePrefix ?? '');
    onDb(p, (db) => {
      expect(text(db, row(db, 'Eras', type, ['ShortDescription']).ShortDescription)).toBe('Space Age');
      expect(text(db, row(db, 'Eras', 'ERA_ANCIENT', ['ShortDescription']).ShortDescription)).toBe('Old');
    });
  });

  it('a feature’s, terrain’s, road’s and specialist’s encyclopedia words and a specialist’s Great Person title', () => {
    const f = change('feature', 'FEATURE_FOREST', (x) => (x.texts = { ...x.texts, Civilopedia: 'Trees.' }));
    const tr = change('terrain', 'TERRAIN_GRASS', (x) => (x.texts = { ...x.texts, Civilopedia: 'Green.' }));
    const r = change('route', 'ROUTE_ROAD', (x) => (x.texts = { ...x.texts, Civilopedia: 'Paved.' }));
    const sp = change('specialist', 'SPECIALIST_MERCHANT', (x) => (x.texts = { ...x.texts, Civilopedia: 'Trade.', Strategy: 'Use it.', GreatPeopleTitle: 'Great Trader' }));
    onDb(projectOf(f, tr, r, sp), (db) => {
      expect(text(db, row(db, 'Features', 'FEATURE_FOREST', ['Civilopedia']).Civilopedia)).toBe('Trees.');
      expect(text(db, row(db, 'Terrains', 'TERRAIN_GRASS', ['Civilopedia']).Civilopedia)).toBe('Green.');
      expect(text(db, row(db, 'Routes', 'ROUTE_ROAD', ['Civilopedia']).Civilopedia)).toBe('Paved.');
      const m = row(db, 'Specialists', 'SPECIALIST_MERCHANT', ['Civilopedia', 'Strategy', 'GreatPeopleTitle']);
      expect([text(db, m.Civilopedia), text(db, m.Strategy), text(db, m.GreatPeopleTitle)]).toEqual(['Trade.', 'Use it.', 'Great Trader']);
    });
  });
});

describe('Civilizations, leaders, city-states, branches', () => {
  it('a game civilization left out of every game, with a new encyclopedia history', () => {
    const c = change('civilization', 'CIVILIZATION_MONGOL', (x) => {
      x.columns = { Playable: 0, AIPlayable: 0 };
      x.texts = { ...x.texts, CivilopediaTag: 'Riders of the steppe.' };
    });
    const p = projectOf(c);
    expect(issues(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    onDb(p, (db) => {
      const r = row(db, 'Civilizations', 'CIVILIZATION_MONGOL', ['Playable', 'AIPlayable', 'CivilopediaTag']);
      expect({ Playable: r.Playable, AIPlayable: r.AIPlayable }).toEqual({ Playable: 0, AIPlayable: 0 });
      expect(text(db, `${String(r.CivilopediaTag)}_HEADING_1`)).toBe('History');
      expect(text(db, `${String(r.CivilopediaTag)}_TEXT_1`)).toBe('Riders of the steppe.');
    });
  });

  it('a leader’s line “How often” is written as its Bias', () => {
    const t = change('leader', 'LEADER_GENGHIS_KHAN', (x) => {
      x.lists = { Diplomacy_Responses: { added: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'I ride.', Bias: 500 }] } };
    });
    onDb(projectOf(t), (db) => {
      const r = db.prepare("SELECT Bias FROM Diplomacy_Responses WHERE LeaderType = 'LEADER_GENGHIS_KHAN' AND ResponseType = 'RESPONSE_FIRST_GREETING' AND Response LIKE '%5CAM%'").all() as { Bias: number }[];
      expect(r).toEqual([{ Bias: 500 }]);
    });
  });

  it('a city-state’s city look, new and changed', () => {
    const cs = newCityState('Port');
    cs.columns = { ...cs.columns, ArtStyleType: 'ARTSTYLE_MIDDLE_EAST', ArtStyleSuffix: '_ASIA', ArtStylePrefix: 'ASIAN' };
    const t = change('cityState', 'MINOR_CIV_RIGA', (x) => (x.columns = { ArtStyleType: 'ARTSTYLE_ASIAN', ArtStyleSuffix: '_ASIA', ArtStylePrefix: 'ASIAN' }));
    const p = projectOf(cs, t);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const type = componentTypeName('cityState', cs, p.properties.typePrefix ?? '');
    onDb(p, (db) => {
      expect(row(db, 'MinorCivilizations', type, ['ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix'])).toEqual({ ArtStyleType: 'ARTSTYLE_MIDDLE_EAST', ArtStyleSuffix: '_ASIA', ArtStylePrefix: 'ASIAN' });
      expect(row(db, 'MinorCivilizations', 'MINOR_CIV_RIGA', ['ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix'])).toEqual({ ArtStyleType: 'ARTSTYLE_ASIAN', ArtStyleSuffix: '_ASIA', ArtStylePrefix: 'ASIAN' });
    });
  });

  it('a branch’s leader title, its blanks written as the game’s markup', () => {
    const t = change('policyBranch', 'POLICY_BRANCH_TRADITION', (x) => (x.texts = { ...x.texts, Title: '[leader] the Builder of [civilization]' }));
    onDb(projectOf(t), (db) => {
      expect(text(db, row(db, 'PolicyBranchTypes', 'POLICY_BRANCH_TRADITION', ['Title']).Title)).toBe('{1_PlayerName:textkey} the Builder of {2_CivName:textkey}');
    });
  });
});

describe('Improvements, resources, promotions, units, projects, the tree', () => {
  it('a ruin of one’s own, hidden from the encyclopedia, with another improvement’s model', () => {
    const i = newImprovement('Shrine Ruins');
    i.row = { ...i.row, new: 'IMPROVEMENT_FORT' };
    i.columns = { ...i.columns, Goody: 1, TilesPerGoody: 20, GoodyRange: 4, GraphicalOnly: 1, ArtDefineTag: 'ART_DEF_IMPROVEMENT_CAMP' };
    const t = change('improvement', 'IMPROVEMENT_GOODY_HUT', (x) => (x.columns = { TilesPerGoody: 60, GoodyRange: 2 }));
    const p = projectOf(i, t);
    const type = componentTypeName('improvement', i, p.properties.typePrefix ?? '');
    onDb(p, (db) => {
      expect(row(db, 'Improvements', type, ['Goody', 'TilesPerGoody', 'GoodyRange', 'GraphicalOnly', 'ArtDefineTag'])).toEqual({ Goody: 1, TilesPerGoody: 20, GoodyRange: 4, GraphicalOnly: 1, ArtDefineTag: 'ART_DEF_IMPROVEMENT_CAMP' });
      expect(row(db, 'Improvements', 'IMPROVEMENT_GOODY_HUT', ['TilesPerGoody', 'GoodyRange'])).toEqual({ TilesPerGoody: 60, GoodyRange: 2 });
    });
  });

  it('a starting amount and a map model with the three models that come with it, new and changed', () => {
    const r = newResource('Peat');
    r.columns = { ...r.columns, StartingResourceQuantity: 2, ArtDefineTag: 'ART_DEF_RESOURCE_COAL', Area: 1, RandApp3: 5, RandApp4: 6 };
    const t = change('resource', 'RESOURCE_IRON', (x) => (x.columns = { StartingResourceQuantity: 3, ArtDefineTag: 'ART_DEF_RESOURCE_WHEAT' }));
    const p = projectOf(r, t);
    const type = componentTypeName('resource', r, p.properties.typePrefix ?? '');
    const cols = ['StartingResourceQuantity', 'ArtDefineTag', 'AltArtDefineTag', 'ArtDefineTagHeavy', 'AltArtDefineTagHeavy'];
    onDb(p, (db) => {
      // Coal's own set (Resources.csv).
      expect(row(db, 'Resources', type, [...cols, 'Area', 'RandApp3', 'RandApp4'])).toEqual({
        StartingResourceQuantity: 2,
        ArtDefineTag: 'ART_DEF_RESOURCE_COAL',
        AltArtDefineTag: 'ART_DEF_RESOURCE_COAL_MARSH',
        ArtDefineTagHeavy: 'ART_DEF_RESOURCE_COAL_HEAVY',
        AltArtDefineTagHeavy: 'ART_DEF_RESOURCE_COAL_HEAVY_MARSH',
        Area: 1,
        RandApp3: 5,
        RandApp4: 6,
      });
      // Wheat has one model: Iron's marsh and heavy models go.
      expect(row(db, 'Resources', 'RESOURCE_IRON', cols)).toEqual({ StartingResourceQuantity: 3, ArtDefineTag: 'ART_DEF_RESOURCE_WHEAT', AltArtDefineTag: null, ArtDefineTagHeavy: null, AltArtDefineTagHeavy: null });
    });
  });

  it('a promotion’s after-combat exclusivity and leader flag; its help when it cannot be taken is not offered', () => {
    const pr = newPromotion('Banner');
    pr.columns = { ...pr.columns, Leader: 1, PostCombatPromotionsExclusive: 1 };
    const u = newUnit('Captain');
    const t = change('promotion', 'PROMOTION_DRILL_1', (x) => {
      x.columns = { PostCombatPromotionsExclusive: 1 };
    });
    const p = projectOf(pr, u, t);
    const ptype = componentTypeName('promotion', pr, p.properties.typePrefix ?? '');
    u.columns = { ...u.columns, LeaderPromotion: ptype };
    expect(issues(p, pr.id).map((i) => i.message).join('\n')).not.toMatch(/no unit can ever get it/);
    onDb(p, (db) => {
      expect(row(db, 'UnitPromotions', ptype, ['Leader', 'PostCombatPromotionsExclusive'])).toEqual({ Leader: 1, PostCombatPromotionsExclusive: 1 });
      expect(row(db, 'UnitPromotions', 'PROMOTION_DRILL_1', ['PostCombatPromotionsExclusive']).PostCombatPromotionsExclusive).toBe(1);
    });
    // The unit panel adds a promotion's button only when the unit can take it now (UnitPanel.lua 231; for a promotion the
    // game asks only CvUnit::canPromote, CvUnit.cpp 1917-1921), so the disabled tooltip (UnitPanel.lua 1523-1531) never
    // runs for one: no box on a change or a new promotion, hidden with that reason (schema/hiddenReasons.ts).
    expect(tweakTargetInfo('promotion').textColumns ?? []).toEqual([]);
    const why = tweakTargetInfo('promotion').hidden.find((h) => h.column === 'DisabledHelp')!.reason;
    expect(why).toMatch(/^Probably never shown: /);
    expect(noteBeside(why)).toMatch(/CvUnit::canPromote/);
    // A text left from an older file is not written, and said.
    const old = change('promotion', 'PROMOTION_DRILL_2', (x) => {
      x.texts = { ...x.texts, DisabledHelp: 'Needs a fight first.' };
    });
    const p2 = projectOf(old);
    expect(issues(p2, old.id).some((i) => /DisabledHelp/.test(i.message))).toBe(true);
    onDb(p2, (db) => expect(row(db, 'UnitPromotions', 'PROMOTION_DRILL_2', ['DisabledHelp']).DisabledHelp).toBeNull());
  });

  // The game appends the line raw to the tooltip (InfoTooltipInclude.lua 92, 380), so it is written after a line break,
  // as the Settler's own is ("[NEWLINE]Settlers may only be built…").
  it('a unit’s and a project’s extra tooltip line (on a line of its own), a project’s encyclopedia advice', () => {
    const u = newUnit('Pioneer');
    u.texts = { ...u.texts, Requirements: 'Needs a city of size 3.' };
    const tu = change('unit', 'UNIT_SETTLER', (x) => (x.texts = { ...x.texts, Requirements: 'Size 2 at least.' }));
    const tp = change('project', 'PROJECT_MANHATTAN_PROJECT', (x) => (x.texts = { ...x.texts, Requirements: 'Needs uranium.', Strategy: 'Build it last.' }));
    const p = projectOf(u, tu, tp);
    const type = componentTypeName('unit', u, p.properties.typePrefix ?? '');
    onDb(p, (db) => {
      expect(text(db, row(db, 'Units', type, ['Requirements']).Requirements)).toBe('[NEWLINE]Needs a city of size 3.');
      expect(text(db, row(db, 'Units', 'UNIT_SETTLER', ['Requirements']).Requirements)).toBe('[NEWLINE]Size 2 at least.');
      const pr = row(db, 'Projects', 'PROJECT_MANHATTAN_PROJECT', ['Requirements', 'Strategy']);
      expect([text(db, pr.Requirements), text(db, pr.Strategy)]).toEqual(['[NEWLINE]Needs uranium.', 'Build it last.']);
    });
  });

  // lead(-1) fails (CvUnit.cpp 8789-8792), no computer player gives the order and no shipped Lua
  // handles BUTTONPOPUP_LEADUNIT, so a leader's promotion very likely needs a script (game test G468).
  it('a leader’s promotion and the promotion a unit leads with say plainly that a script is needed', () => {
    expect(columnLabel('UnitPromotions', 'Leader')).toContain('needs a script');
    expect(columnWords('UnitPromotions', 'Leader')?.spec.hint).toContain('without a script of your own, no unit ever gets it');
    expect(columnWords('Units', 'LeaderPromotion')?.spec.hint).toContain('without a script of your own');
  });

  it('the extra tooltip line says where the game shows it, and not the production list (ProductionPopup.lua 1230-1231)', () => {
    for (const hint of [fieldLabel('unit', 'texts.Requirements')?.hint, tweakTargetInfo('project').textColumns?.find((t) => t.column === 'Requirements')?.hint]) {
      expect(hint).toContain('what it is producing now');
      expect(hint).toContain('tech tree');
      expect(hint).toContain('Not in the list of things to produce');
    }
  });

  it('a game technology and policy moved to a free square', () => {
    const t = change('technology', 'TECH_POTTERY', (x) => (x.columns = { GridX: 1, GridY: 2 }));
    const po = change('policy', 'POLICY_MERITOCRACY', (x) => (x.columns = { GridX: 5, GridY: 1 }));
    const p = projectOf(t, po);
    expect([...issues(p, t.id), ...issues(p, po.id)].filter((i) => /taken by|backwards/.test(i.message))).toEqual([]);
    onDb(p, (db) => {
      expect(row(db, 'Technologies', 'TECH_POTTERY', ['GridX', 'GridY'])).toEqual({ GridX: 1, GridY: 2 });
      expect(row(db, 'Policies', 'POLICY_MERITOCRACY', ['GridX', 'GridY'])).toEqual({ GridX: 5, GridY: 1 });
    });
    // Pottery to Writing's square, and left of Agriculture's column: both said.
    const bad = change('technology', 'TECH_POTTERY', (x) => (x.columns = { GridX: 0, GridY: 2 }));
    expect(issues(projectOf(bad), bad.id).map((i) => i.message).join('\n')).toMatch(/Agriculture, which it requires, is in column 0/);
  });
});
