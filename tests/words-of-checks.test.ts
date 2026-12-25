/** What the checks say: about the right thing, in words its maker knows, and only when it is so. */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newPromotion, newTweak, newUnit, startingItem } from '../src/core/factory';
import { newRule } from '../src/core/gameplay';
import { generateMod } from '../src/core/generate';
import { componentTypeName, ownFileName } from '../src/core/ids';
import type { PackFile } from '../src/core/packFiles';
import type { ModComponent, ModProject, ModRelationship } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { baseChildRows } from '../src/core/schema/baseRows';
import { cityNames } from './support/starter';

const project = (components: ModComponent[], files: PackFile[] = []): ModProject => {
  const p = { ...newProject('M', 'me'), components };
  p.properties.typePrefix = '';
  if (files.length) p.pack = { files };
  p.assets = files.map((f) => ({ id: f.sourceAssetId, fileName: `${f.sourceAssetId}.pack`, originalName: f.name, width: 0, height: 0 }));
  return p;
};
const about = (p: ModProject, c?: ModComponent) => validateProject(p).filter((i) => i.componentId === (c?.id ?? null));
const words = (p: ModProject, c?: ModComponent) => about(p, c).map((i) => i.message).join('\n');
const support = (name: string, id = 'f1'): PackFile => ({ purpose: 'support', name, target: '', sourceAssetId: id });

describe('a file under Maps and media whose name is taken', () => {
  it('by the game: said at the file', () => {
    const found = about(project([], [support('BuildingAtlas.dds')])).filter((i) => /BuildingAtlas/.test(i.message));
    expect(found).toEqual([expect.objectContaining({ severity: 'error', page: 'page:media', field: 'file:BuildingAtlas.dds', message: expect.stringMatching(/^“BuildingAtlas\.dds” has the same name as one of the game’s own files/) as string })]);
  });
  it('by another such file: said once, and never as a fault of 5CAM', () => {
    const p = project([], [support('look.dds'), support('Look.dds', 'f2')]);
    expect(words(p)).toMatch(/Two files use Look\.dds/);
    expect(words(p)).not.toMatch(/fault in 5CAM/);
  });
  it('by an item: names both', () => {
    const hawk = newUnit('Hawk');
    hawk.assets.icon = 'pic';
    const p = project([hawk], []);
    const taken = `${ownFileName(p.properties.guid, 'UnitHawk')}_256.dds`;
    p.pack = { files: [support(taken)] };
    p.assets.push({ id: 'f1', fileName: 'f1.pack', originalName: taken, width: 0, height: 0 });
    p.assets.push({ id: 'pic', fileName: 'pic.png', originalName: 'hawk.png', width: 256, height: 256 });
    expect(about(p)).toContainEqual(expect.objectContaining({ field: `file:${taken}`, message: expect.stringContaining('“Hawk”') as string }));
    expect(words(p, hawk)).not.toMatch(/twice/);
  });
});

describe('a promotion only given free', () => {
  it('is given by an effect during play too', () => {
    const calm = newPromotion('Calm');
    calm.columns = { CannotBeChosen: true };
    const civ = newCivilization('Atlantis');
    civ.lists = cityNames('Capital');
    expect(words(project([civ, calm]), calm)).toMatch(/nothing in this mod gives it/);
    civ.ext.gameplayRules = [{ ...newRule('unitGrant'), promotionId: `project:${calm.id}` } as never];
    expect(words(project([civ, calm]), calm)).not.toMatch(/nothing in this mod gives it/);
  });
  it('is named, not coded, where it is asked for twice', () => {
    const p = newPromotion('Third');
    const own = newPromotion('Second Wind');
    p.columns = { PromotionPrereqOr1: 'PROMOTION_DRILL_1', PromotionPrereqOr2: 'PROMOTION_DRILL_1', PromotionPrereqOr3: componentTypeName('promotion', own, ''), PromotionPrereqOr4: componentTypeName('promotion', own, '') };
    const said = words(project([own, p]), p);
    expect(said).toMatch(/“Drill I” is in/);
    expect(said).toMatch(/“Second Wind” is in/);
  });
});

describe('a ruin reward', () => {
  const reward = (columns: Record<string, number>, message = '') => {
    const c = structuredClone(startingItem('goodyHut'));
    c.name = 'Cache';
    c.row = { new: 'GOODY_CULTURE' } as never;
    c.columns = { Culture: 0, ...columns };
    c.texts = message ? { Description: message } : {};
    return words(project([c]), c);
  };
  it('has its words read as a person reads them', () => {
    const gold = { Gold: 20, NumGoldRandRolls: 1, GoldRandAmount: 21 };
    expect(reward(gold, 'You find 20-40 gold!')).not.toMatch(/What the ruin says” says/);
    expect(reward({ Gold: 1000 }, 'You find 1,000 gold!')).not.toMatch(/What the ruin says” says/);
    expect(reward({ Gold: 1000 }, 'You find 1,500 gold!')).toMatch(/says 1500, but/);
  });
  it('of rolls that can only give 0 gives nothing', () => {
    const said = reward({ NumGoldRandRolls: 2, GoldRandAmount: 1 });
    expect(said).toMatch(/gives nothing|nothing at all/);
    expect(said).toMatch(/is 1, so there is none/);
  });
});

it('a World Congress session before the United Nations is not told it governs after it', () => {
  const session = (era: string) => {
    const c = structuredClone(startingItem('leagueSession'));
    c.name = 'Council';
    c.columns = { ...c.columns, EraTrigger: era, UnitedNations: false, RecurringProposal: null };
    return words(project([c]), c);
  };
  expect(session('ERA_MEDIEVAL')).not.toMatch(/has become the United Nations/);
  expect(session('ERA_FUTURE')).toMatch(/has become the United Nations/);
});

it('two changes to one setting of another mod are told which wins', () => {
  const [a, b] = [2, 5].map((n) => {
    const t = newTweak(`Morale ${n}`);
    t.area = 'unit';
    t.row = { existing: 'UNIT_WARRIOR' };
    t.columns = { Morale: n };
    return t;
  });
  const p = project([a!, b!]);
  const learned = { version: 1, columns: [{ table: 'Units', column: 'Morale', kind: 'whole' as const, default: 0 }], tables: [], unread: [] };
  p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: '11111111-1111-1111-1111-111111111111', title: 'Other', learned }];
  expect(words(p, a)).toMatch(/both change “Morale”.*“Morale 5” is written last and wins/);
});

describe('rules about other mods', () => {
  const ID = 'A1B2C3D4-1234-1234-1234-1234567890AB';
  const said = (...rules: ModRelationship[]) => {
    const p = project([newUnit('Wolf')]);
    p.properties.modRelationships = rules;
    return validateProject(p).filter((i) => i.field === 'modRelationships');
  };
  const rule = (relation: ModRelationship['relation'], more: Partial<ModRelationship> = {}): ModRelationship => ({ relation, target: 'mod', id: ID, title: 'Wider World', ...more });

  it('name the mod and the rule, not its id', () => {
    const all = [
      ...said(rule('dependency', { minVersion: 5, maxVersion: 2 })),
      ...said(rule('block'), rule('block', { title: '' })),
      ...said(rule('dependency'), rule('block')),
    ];
    expect(all.length).toBeGreaterThanOrEqual(4);
    for (const i of all) {
      expect(i.message).toMatch(/Rule 1|Rule 2|Wider World/);
      expect(i.message).not.toMatch(/A1B2C3D4|dependency|Compatibility block/);
    }
  });
  it('a mod both needed and refused leads to a rule', () => {
    expect(said(rule('dependency'), rule('block'))).toContainEqual(expect.objectContaining({ severity: 'error', row: 1, message: expect.stringContaining('both needed') as string }));
  });
});

it('a unit another civilization alone has is never what this one’s unit upgrades to', () => {
  const [ours, theirs] = ['Atlantis', 'Lemuria'].map((name) => {
    const c = newCivilization(name);
    c.lists = cityNames(name);
    return c;
  });
  const boat = newUnit('War Boat');
  boat.row = { ...boat.row, new: 'UNIT_GALLEASS' };
  boat.ext.availability = { mode: 'exclusive', civilizationComponentId: theirs!.id };
  const base = newTweak('Spears to boats');
  base.area = 'unit';
  base.row = { existing: 'UNIT_SPEARMAN' };
  base.lists = { Unit_ClassUpgrades: { removed: [{ UnitClassType: 'UNITCLASS_PIKEMAN' }], added: [{ UnitClassType: componentTypeName('unitClass', boat, '') }] } };
  const guard = newUnit('Guard');
  guard.row = { ...guard.row, new: 'UNIT_SPEARMAN' };
  guard.ext.availability = { mode: 'unique', civilizationComponentId: ours!.id };
  const p = () => project([ours!, theirs!, boat, base, guard]);
  expect(words(p(), guard)).not.toMatch(/different kind of unit/);
  boat.ext.availability = { mode: 'everyone' };
  expect(words(p(), guard)).toMatch(/different kind of unit/);
});

it('the lists a unit writes to are all named', () => {
  const u = newUnit('Scout Plus');
  u.row = { ...u.row, noCopiedEffects: true };
  u.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }] } };
  expect(generateMod(project([u])).explain[0]!.technical!.join('\n')).toMatch(/Game lists it writes to: .*Unit_FreePromotions/);
});

it('a price is lowered by a number, not by a minus', () => {
  const b = newBuilding('Bazaar');
  b.lists = { Building_HurryModifiers: { added: [{ HurryType: 'HURRY_GOLD', HurryCostModifier: -10 }] } };
  expect(words(project([b]), b)).toMatch(/cut the price of buying with gold by \d+%/);
});

it('a missing icon says what to do', () => {
  const u = newUnit('Wolf');
  u.assets.icon = 'gone';
  expect(words(project([u]), u)).toMatch(/missing from the project folder\. Import it again, or remove it\./);
});

describe('the sounds of a unit when it is selected', () => {
  const unit = (sounds: { added?: object[]; removed?: object[] }) => {
    const u = { ...newUnit('Reef Guard'), row: { new: 'UNIT_SWORDSMAN' }, lists: { UnitGameplay2DScripts: sounds } } as ModComponent;
    const p = project([u]);
    return about(p, u).filter((i) => i.field === 'UnitGameplay2DScripts');
  };
  const other = { SelectionSound: 'AS2D_SELECT_BOMBER', FirstSelectionSound: 'AS2D_BIRTH_BOMBER' };
  it('a second entry is refused: the game takes one a unit, and the rest of the unit’s file would be lost', () => {
    expect(unit({ added: [other] })).toEqual([expect.objectContaining({ severity: 'error', message: expect.stringMatching(/Sounds when selected: a unit can have only one entry/) as string })]);
  });
  it('one in place of the one it had is not', () => {
    const [had] = baseChildRows('UnitGameplay2DScripts', 'UNIT_SWORDSMAN');
    expect(unit({ added: [other], removed: [{ SelectionSound: had!.SelectionSound, FirstSelectionSound: had!.FirstSelectionSound }] })).toEqual([]);
  });
});
