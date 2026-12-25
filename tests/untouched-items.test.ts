// An item nobody has touched says so, once, and leads to its box; one that has a reason to be a plain copy does not.
import { describe, expect, it } from 'vitest';
import { civilizationStart, eraTechnologyName, hasStartingName, newTechnology, newUnique, newBuilding, newCivilization, newGameSpeed, newPromotion, newProject, newResource, newUnit, newWonder, startingItem } from '../src/core/factory';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { allSettings } from '../src/core/settings';
import { componentTypeName } from '../src/core/ids';
import { isNamed, partsByText, referencesTo } from '../src/core/referenceList';
import { validateProject } from '../src/core/validate';
import { FIRST_CHANGE } from '../src/core/validate/validateReadiness';
import type { ModComponent, ModProject, NewKind } from '../src/core/types';

const issuesOf = (components: ModComponent[], more: Partial<ModProject> = {}) => validateProject({ ...newProject('M', 'me', { typePrefix: 'M' }), components, ...more });
const untouched = (c: ModComponent, others: ModComponent[] = [], more: Partial<ModProject> = {}) =>
  issuesOf([c, ...others], more).filter((i) => i.componentId === c.id && /still exactly the same|does nothing yet|still has the name|the name “New Leader”/.test(i.message));
const kinds = COMPONENT_KINDS.filter((k): k is NewKind => k !== 'tweak');
/** The kinds whose starting name is not one to change. */
const NO_NAME = ['leagueName', 'otherModList', 'aiLeaning', 'flavor'];

describe('an item nobody has touched', () => {
  it.each(kinds.filter((k) => !NO_NAME.includes(k)))('a new %s says so once, and leads to its name', (kind) => {
    const found = untouched(COMPONENT_DEFS[kind].create() as ModComponent);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ severity: 'warning', field: 'name', todo: true });
  });
  it.each(NO_NAME)('a new %s is not asked for another name', (kind) => {
    expect(untouched(COMPONENT_DEFS[kind as NewKind].create() as ModComponent)).toEqual([]);
  });

  it('knows how every kind starts, as the registry makes it', () => {
    for (const kind of kinds) expect({ ...startingItem(kind), id: '' }).toEqual({ ...COMPONENT_DEFS[kind].create(), id: '' });
  });

  it('leads a renamed copy to a box its editor has', () => {
    expect(untouched(newUnit('Pikeling'))).toMatchObject([{ field: 'Combat', message: expect.stringContaining('this unit is still exactly the same as the Swordsman, the unit it is based on.') }]);
    expect(untouched(newGameSpeed('Leisurely'))).toMatchObject([{ field: 'GrowthPercent' }]);
    expect(untouched(newPromotion('Bold'))).toMatchObject([{ message: expect.stringContaining('does nothing yet') }]);
    const fields = new Map<string, Set<string>>();
    for (const s of allSettings()) for (const k of s.fieldKeys ?? []) (fields.get(s.kind) ?? fields.set(s.kind, new Set()).get(s.kind)!).add(k);
    for (const [kind, field] of Object.entries(FIRST_CHANGE)) expect(fields.get(kind)?.has(field), `${kind}: ${field}`).toBe(true);
  });

  it('numbered starting names count, longer names do not', () => {
    const changed = (name: string) => ({ ...newUnit(name), columns: { Combat: 20 } }) as ModComponent;
    expect(untouched(changed('New Unit 2'))).toHaveLength(1);
    expect(untouched(changed('New Unit of the Guard'))).toEqual([]);
    const civ = newCivilization('Folk');
    expect(untouched(civ)).toMatchObject([{ field: 'ext.leader.name' }]);
  });

  it('asks for another name for every name 5CAM gives, whichever button added the item', () => {
    const named = (c: ModComponent, others: ModComponent[] = []) => issuesOf([c, ...others]).filter((i) => i.componentId === c.id && i.field === 'name' && /the name it started with/.test(i.message)).length;
    const civ = newCivilization('Folk');
    // Changed, so that only its name is left to say.
    for (const kind of ['unit', 'building', 'improvement'] as const) {
      const c = newUnique(kind, civ.id) as ModComponent;
      c.columns = kind === 'unit' ? { Combat: 20 } : kind === 'building' ? { Cost: 10 } : {};
      expect(named(c, [civ]), c.name).toBe(1);
    }
    expect(named(newWonder())).toBe(1);
    const era = { ...COMPONENT_DEFS.era.create('Space Age') } as ModComponent;
    expect(named(newTechnology(eraTechnologyName('Space Age')) as ModComponent, [era])).toBe(1);
    expect(named(newTechnology('New Dawn Technology') as ModComponent, [era])).toBe(0);
    // One 0.6.0 gave, never changed since.
    expect(named({ ...COMPONENT_DEFS.concept.create(), name: 'New Encyclopedia Page 2' } as ModComponent)).toBe(1);
    // No other name of the app's own: every creator's default is one the check knows.
    for (const kind of kinds.filter((k) => !NO_NAME.includes(k))) expect(hasStartingName(kind, startingItem(kind).name), kind).toBe(true);
  });

  it('a capital still called Capital is a to-do', () => {
    const [civ] = civilizationStart('Folk');
    const said = () => issuesOf([civ]).filter((i) => /still has the name “Capital”/.test(i.message));
    expect(said()).toMatchObject([{ severity: 'warning', todo: true, field: 'Civilization_CityNames' }]);
    civ.lists = { Civilization_CityNames: { added: [{ CityName: 'Capital Hill' }] } };
    expect(said()).toEqual([]);
  });

  it('a copy of something that does not exist is no copy: only its missing base is said', () => {
    for (const kind of kinds) {
      const item = COMPONENT_DEFS[kind].create() as ModComponent & { row: { new?: string } };
      if (!item.row.new) continue;
      item.name = 'Pikeling';
      item.row.new = 'BOGUS_TYPE';
      expect(untouched(item).filter((i) => !/New Leader/.test(i.message)).map((i) => i.message), kind).toEqual([]);
    }
  });

  it('a copy with a reason is left alone', () => {
    // Its name is what is new.
    expect(untouched(newResource('Tin'))).toEqual([]);
    expect(untouched(COMPONENT_DEFS.cityState.create('Hythe') as ModComponent)).toEqual([]);
    // Who can have it is the point.
    expect(untouched(newWonder('Great Hall'))).toEqual([]);
    const free = newBuilding('Gift');
    free.ext = { ...free.ext, availability: { mode: 'freeOnly' } };
    expect(untouched(free)).toEqual([]);
    // Something names it.
    const hall = newBuilding('Hall');
    const giver = { ...newBuilding('Giver'), columns: { FreeBuilding: 'BUILDINGCLASS_M_HALL' } } as ModComponent;
    expect(untouched(hall)).toHaveLength(1);
    expect(untouched(hall, [giver])).toEqual([]);
    // A model of its own.
    const unit = newUnit('Rider');
    expect(untouched(unit, [], { pack: { files: [{ sourceAssetId: 'x', name: 'rider.fxsxml', purpose: 'model', target: unit.id }] } })).toEqual([]);
  });
});

describe('whether anything else names an item, asked of only the parts that hold its names', () => {
  /** The answer for every part, and that it is what looking through the whole mod gives. */
  const named = (project: ModProject): boolean[] => {
    const held = partsByText(project.components);
    return project.components.map((c) => {
      const answer = isNamed(project, c, held);
      expect(answer, c.name).toBe(referencesTo(project, c).length > 0);
      return answer;
    });
  };
  const mod = (components: ModComponent[], more: Partial<ModProject> = {}): ModProject => ({ ...newProject('M', 'me', { typePrefix: 'M' }), components, ...more });
  const civ = newCivilization('Folk');
  const withRule = (rule: object) => ({ ...civ, ext: { ...civ.ext, gameplayRules: [rule] } }) as ModComponent;
  const hawk = newUnit('Hawk');
  const swift = newPromotion('Swift');
  const camp = COMPONENT_DEFS.improvement.create('Camp') as ModComponent;
  const oath = COMPONENT_DEFS.policy.create('Oath') as ModComponent;
  const type = componentTypeName('unit', hawk, 'M');

  it.each<[string, ModComponent, ModComponent]>([
    ['a column', hawk, { ...newBuilding('Nest'), columns: { FreePromotion: type } } as ModComponent],
    ['a list', hawk, { ...newBuilding('Nest'), lists: { Building_FreeUnits: { added: [{ UnitType: type, NumUnits: 1 }] } } }],
    ['what an item is based on', hawk, { ...newUnit('Hawk Guard'), row: { new: type } }],
    ['its class', hawk, { ...civ, ext: { ...civ.ext, ability: { ...civ.ext.ability, columns: { FreeUnit: componentTypeName('unitClass', hawk, 'M') } } } }],
    ['whose own a unit is', civ, newUnique('unit', civ.id) as ModComponent],
    ['a rule that gives a promotion', swift, withRule({ kind: 'unitGrant', promotionId: `project:${swift.id}` })],
    ['a rule about its land', swift, withRule({ kind: 'territory', target: swift.id })],
    ['a rule that counts an improvement', camp, withRule({ kind: 'worked', improvement: `project:${camp.id}` })],
    ['a rule that counts one more', camp, withRule({ kind: 'worked', extraImprovements: [`project:${camp.id}`] })],
    ['a rule that starts with a policy', oath, withRule({ kind: 'startPolicy', policyRef: `project:${oath.id}` })],
  ])('%s', (_, item, by) => {
    expect(named(mod([item, by]))[0]).toBe(true);
    expect(named(mod([by, item]))[1]).toBe(true);
    // After the edit that takes it away.
    expect(named(mod([item, newBuilding('Nest')]))[0]).toBe(false);
  });

  it('a file made for it, and not words that read like its game name', () => {
    expect(named(mod([hawk], { pack: { files: [{ purpose: 'model', name: 'Hawk.fxsxml', target: hawk.id, sourceAssetId: 'm' }] } } as Partial<ModProject>))).toEqual([true]);
    expect(named(mod([hawk, { ...newBuilding('Nest'), texts: { Help: type } }]))).toEqual([false, false]);
  });
});
