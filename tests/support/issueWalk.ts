/**
 * The problem walk: projects that trigger every validation and generator
 * message the walk can reach, for the wiring tests (tests/wiring-problems*).
 *
 * Sources are the committed projects and their builders
 * (fixtureProjects.ts), one starter of every kind in the Add menu,
 * and one tweak per tweak target. Each source is then mutated one field at a
 * time: every leaf of every component (and of the mod properties) is set to
 * each of a handful of bad values; every list and record is emptied, given a
 * bogus entry, given a repeated entry, and given an entry when empty (taken
 * from the same key elsewhere in the sources, or built from the game's own
 * catalogues); every column of the component's table is set to a bad value and
 * to blank; and every component is duplicated and every civilization removed.
 * Fields no source sets and no factory default holds (Leads to, how an
 * improvement is built, whose land, a wonder's quote, resource yields, free
 * buildings, Requires of a policy, a calendar) get variants of their own, and
 * the starters and tweak targets get bad child rows for every table their kind
 * may write (childRowVariants).
 * Each variant is generated and validated, which gives the problems the app shows (analyzeProject) without the previews
 * and counts it adds; tests/issue-walk.test.ts checks that the two agree.
 */

import { civilizationStarter } from './starter';
import { readFileSync } from 'node:fs';
import { generateMod } from '../../src/core/generate';
import { validateProject } from '../../src/core/validate';
import { ALL_PROJECTS, FIXTURE_PROJECTS, projectFolders } from './fixtureProjects';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../../src/core/registry';
import { newTweak } from '../../src/core/factory';
import { freezeDatabaseIds, loadProject } from '../../src/core/migrate';
import { componentTypeName } from '../../src/core/ids';
import { TWEAK_TARGETS, tweakTargetInfo } from '../../src/core/schema/tweaks';
import { knownTableColumns } from '../../src/core/schema/catalog';
import { allChildTableSpecs, OWN_NAME } from '../../src/core/schema/childTables';
import { TWEAK_CHILD_TABLES } from '../../src/core/schema/tweaks';
import { RESOURCE_TYPES } from '../../src/core/schema/catalog';
import { REGION_TYPES, SPECIALIST_TYPES } from '../../src/core/schema/civ5data';
import { type ModComponent, type ModProject, type TweakTarget, type ValidationIssue, isNew, isTweak, kindOf } from '../../src/core/types';
import { kindTable } from '../../src/core/itemView';
import { validateClonedComponent } from '../../src/core/validate/validateClonedComponent';

const first = <T>(set: Iterable<T>): T => set[Symbol.iterator]().next().value as T;

/** The game table a component's extra columns (or changes) are written to. */
export function tableOf(c: ModComponent): string | undefined {
  if (isTweak(c)) return c.area === 'defines' ? undefined : tweakTargetInfo(c.area).table;
  return kindTable(c.area);
}

/** The record a component's column edits live in: every kind's `changes` since format 9. */
const COLUMN_RECORD = 'columns';

const clone = <T>(x: T): T => structuredClone(x);

/** Every source project, by name. */
export function sourceProjects(): { name: string; project: ModProject }[] {
  const out: { name: string; project: ModProject }[] = [];
  for (const e of ALL_PROJECTS) out.push({ name: `example ${e.slug}`, project: e.build() });
  // Loaded as the app loads a file (atlantis is a format-1 file).
  for (const f of projectFolders()) out.push({ name: f.name, project: loadProject(JSON.parse(readFileSync(f.file, 'utf8'))) });
  // One of every kind in the Add menu, plus the civilization starter (its unique unit and building linked).
  const starters = freezeDatabaseIds({ ...emptyProject('Starters'), components: [] });
  const [civ, uu, ub] = civilizationStarter('Starter Civ');
  starters.components.push(civ, uu, ub);
  for (const kind of COMPONENT_KINDS) starters.components.push((COMPONENT_DEFS[kind].create as (n?: string) => ModComponent)(`Starter ${kind}`));
  out.push({ name: 'starters', project: starters });
  // One tweak per target, on a real row of that target.
  const tweaks = emptyProject('Tweaks');
  for (const info of TWEAK_TARGETS) {
    const t = newTweak(`Tweak ${info.target}`);
    t.area = info.target as TweakTarget;
    t.row = { existing: info.target === 'defines' ? '' : first(info.types) };
    tweaks.components.push(t);
  }
  out.push({ name: 'tweak targets', project: tweaks });
  return out;
}

function emptyProject(name: string): ModProject {
  const base = FIXTURE_PROJECTS[0]!.build();
  return { ...base, properties: { ...base.properties, name }, components: [] };
}

type Path = (string | number)[];

function getAt(obj: unknown, path: Path): unknown {
  let cur = obj as Record<string | number, unknown>;
  for (const k of path) cur = cur?.[k] as Record<string | number, unknown>;
  return cur;
}
function setAt(obj: unknown, path: Path, value: unknown): void {
  let cur = obj as Record<string | number, unknown>;
  for (const k of path.slice(0, -1)) cur = cur[k] as Record<string | number, unknown>;
  const last = path[path.length - 1]!;
  if (value === DELETE) delete cur[last];
  else cur[last] = value;
}
const DELETE = Symbol('delete');

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Values seen under each key name, and the first entry seen in each list or record, across the sources. */
interface Harvest {
  values: Map<string, Set<unknown>>;
  entries: Map<string, unknown>;
  recordEntries: Map<string, [string, unknown]>;
}

function harvest(projects: ModProject[]): Harvest {
  const h: Harvest = { values: new Map(), entries: new Map(), recordEntries: new Map() };
  const visit = (key: string, v: unknown) => {
    if (Array.isArray(v)) {
      if (v.length && !h.entries.has(key)) h.entries.set(key, v[0]);
      v.forEach((x) => visit(key, x));
    } else if (isRecord(v)) {
      const keys = Object.keys(v);
      if (keys.length && !h.recordEntries.has(key)) h.recordEntries.set(key, [keys[0]!, v[keys[0]!]]);
      for (const k of keys) visit(k, v[k]);
    } else if (typeof v === 'string' && v.length < 40) {
      const set = h.values.get(key) ?? h.values.set(key, new Set()).get(key)!;
      if (set.size < 8) set.add(v);
    }
  };
  for (const p of projects) {
    visit('properties', p.properties);
    for (const c of p.components) visit(kindOf(c), c);
  }
  return h;
}

/** A list key's entry when no source has one: built from the game's catalogues, never from a made-up name. */
function fallbackEntry(key: string): unknown {
  switch (key) {
    case 'modRelationships':
      return { relation: 'dependency', target: 'mod', id: '11111111-2222-3333-4444-555555555555', title: 'Other mod' };
    case 'resourceTypes':
      return first(RESOURCE_TYPES);
    default:
      return undefined;
  }
}

/** Bad values for one leaf, plus the other values seen under its key (to reach every state of a choice). */
function leafValues(key: string, v: unknown, h: Harvest): unknown[] {
  const seen = [...(h.values.get(key) ?? [])].filter((x) => x !== v);
  if (key === 'area') seen.push(...TWEAK_TARGETS.map((t) => t.target));
  if (typeof v === 'string') return ['', 'BOGUS_TYPE', 'x\ty', 'CON', 'Name.', 'A'.repeat(300), ...seen];
  if (typeof v === 'number') return [-1, 0, 1.5, 999999, Number.NaN, 'abc', null];
  if (typeof v === 'boolean') return [!v, 'yes', null];
  if (v === null) return ['BOGUS_TYPE', 0, true, ...seen];
  return [];
}

export interface Variant {
  /** What was changed, for messages. */
  label: string;
  project: ModProject;
}

/** Every variant of every source (the sources themselves first). */
export function* variants(): Generator<Variant> {
  const sources = sourceProjects();
  const h = harvest(sources.map((s) => s.project));
  for (const { name, project } of sources) {
    yield { label: name, project };
    // Mod properties.
    yield* walkObject(project, ['properties'], `${name}: properties`, h);
    yield { label: `${name}: no components`, project: { ...clone(project), components: [] } };
    // Every component duplicated (same name and Type).
    {
      const p = clone(project);
      p.components = [...p.components, ...p.components.map((c) => ({ ...clone(c), id: `${c.id}-copy` }))];
      yield { label: `${name}: every component twice`, project: p };
    }
    // Civilizations removed (their uniques left orphaned).
    if (project.components.some((c) => isNew(c, 'civilization'))) {
      yield { label: `${name}: civilizations removed`, project: { ...clone(project), components: project.components.filter((c) => !isNew(c, 'civilization')) } };
    }
    for (let i = 0; i < project.components.length; i++) {
      const c = project.components[i]!;
      const at = `${name}: ${kindOf(c)} "${c.name}"`;
      yield* walkObject(project, ['components', i], at, h);
      yield* columnVariants(project, i, at);
      yield* crossReferenceVariants(project, i, at);
      // Child rows (ItemEditBase.lists): every table each kind may write, once per kind.
      if (name === 'starters' || name === 'tweak targets') yield* childRowVariants(project, i, at);
    }
  }
}

/** Mutate every leaf, list and record under `base` in `project`, one at a time. */
function* walkObject(project: ModProject, base: Path, label: string, h: Harvest): Generator<Variant> {
  const root = getAt(project, base);
  const visit = function* (path: Path, key: string, v: unknown): Generator<Variant> {
    const at = (value: unknown, what: string): Variant => {
      const p = clone(project);
      setAt(p, path, value);
      return { label: `${label}: ${path.slice(base.length).join('.')} = ${what}`, project: p };
    };
    // What an item is (its id; a new item's area) is not a setting; its row and own parts are walked leaf by leaf, never
    // emptied. A change's area is walked too: another area's settings left behind.
    if (key === 'id' || key === 'kind' || (key === 'area' && !(isRecord(root) && isRecord(root.row) && 'existing' in root.row))) return;
    if (Array.isArray(v)) {
      yield at([], '[]');
      const entry = v[0] ?? h.entries.get(key) ?? h.entries.get(key.replace(/^add([A-Z])/, (_, c: string) => c.toLowerCase())) ?? fallbackEntry(key);
      if (entry !== undefined) {
        yield at([...v, typeof entry === 'string' ? 'BOGUS_TYPE' : { ...(entry as object) }], 'bogus entry');
        yield at([...v, clone(entry), clone(entry)], 'repeated entry');
        if (v.length === 0) {
          // An entry where there was none, so its own leaves can be walked.
          const p = clone(project);
          setAt(p, path, [clone(entry)]);
          yield { label: `${label}: ${path.slice(base.length).join('.')} = one entry`, project: p };
          if (isRecord(entry)) {
            for (const [k, x] of Object.entries(entry)) {
              for (const bad of leafValues(k, x, h)) {
                const q = clone(p);
                setAt(q, [...path, 0, k], bad);
                yield { label: `${label}: ${[...path.slice(base.length), 0, k].join('.')} = ${String(bad).slice(0, 20)}`, project: q };
              }
            }
          } else if (typeof entry === 'string') {
            for (const bad of leafValues(key, entry, h)) {
              const q = clone(p);
              setAt(q, [...path, 0], bad);
              yield { label: `${label}: ${[...path.slice(base.length), 0].join('.')} = ${String(bad).slice(0, 20)}`, project: q };
            }
          }
        }
      }
      for (let i = 0; i < v.length; i++) yield* visit([...path, i], key, v[i]);
      return;
    }
    if (isRecord(v)) {
      const shape = key === 'row' || key === 'ext' || key === 'leader' || key === 'ability';
      if (path.length > base.length && !shape) yield at({}, '{}');
      if (!shape) yield at({ ...v, BOGUS_KEY: 1 }, 'bogus key');
      const keys = Object.keys(v);
      if (keys.length === 0) {
        const entry = h.recordEntries.get(key);
        if (entry) {
          for (const bad of [entry[1], ...leafValues(entry[0], entry[1], h)]) {
            const p = clone(project);
            setAt(p, path, { [entry[0]]: bad });
            yield { label: `${label}: ${path.slice(base.length).join('.')}.${entry[0]} = ${String(bad).slice(0, 20)}`, project: p };
          }
        }
      }
      for (const k of keys) {
        yield at({ ...Object.fromEntries(Object.entries(v).filter(([x]) => x !== k)) }, `without ${k}`);
        yield* visit([...path, k], k, v[k]);
      }
      return;
    }
    for (const bad of leafValues(key, v, h)) yield at(bad, String(bad).slice(0, 20));
  };
  if (isRecord(root)) {
    for (const [k, x] of Object.entries(root)) yield* visit([...base, k], k, x);
    // Optional fields a source leaves out are walked too, from the kind's factory default.
    const comp = root as Partial<ModComponent>;
    if (comp.area && comp.row) {
      const kind = kindOf(comp as ModComponent);
      const defaults = (COMPONENT_DEFS[kind].create as () => ModComponent)() as unknown as Record<string, unknown>;
      // (Not its lists' starting rows, `lists`: every list's bad rows are childRowVariants'.)
      for (const [k, x] of Object.entries(defaults)) {
        if (!(k in root) && k !== 'lists') yield* visit([...base, k], k, x);
      }
      // Images a source leaves out (`assets` by place), each set to one the project does not have.
      const places = kind === 'civilization' ? ['icon', 'alphaIcon', 'dawnOfMan'] : ['icon'];
      const assets = isRecord(root.assets) ? root.assets : {};
      for (const place of places) if (!(place in assets)) yield* visit([...base, 'assets', place], place, null);
      if (kind === 'civilization' && isRecord(root.ext) && isRecord(root.ext.leader) && !(isRecord(root.ext.leader.assets) && 'icon' in root.ext.leader.assets)) {
        yield* visit([...base, 'ext', 'leader', 'assets', 'icon'], 'icon', null);
      }
      // Optional parts of its own (`ext`) a source leaves out (an improvement's resources).
      const ext = isRecord(root.ext) ? root.ext : {};
      for (const k of ['resourceTypes']) {
        if (!(k in ext) && fieldBelongs(kind, k)) yield* visit([...base, 'ext', k], k, []);
      }
    }
  }
}

/** Optional fields each kind may carry (types.ts). */
function fieldBelongs(kind: string, key: string): boolean {
  const by: Record<string, string[]> = {
    improvement: ['resourceTypes'],
  };
  return by[kind]?.includes(key) ?? false;
}

/** Every column of the component's table set to a bad value, to blank, plus an unknown column. */
function* columnVariants(project: ModProject, i: number, label: string): Generator<Variant> {
  const c = project.components[i]!;
  const table = tableOf(c);
  const rec = COLUMN_RECORD;
  const columns = isTweak(c) && c.area === 'defines' ? [] : table ? [...(knownTableColumns(table) ?? [])] : [];
  for (const [what, value] of [
    ['BOGUS_VALUE', 'BOGUS_VALUE'],
    ['blank', ''],
  ] as const) {
    const p = clone(project);
    const pc = p.components[i] as unknown as Record<string, unknown>;
    pc[rec] = { ...((pc[rec] as object) ?? {}), ...Object.fromEntries(columns.map((col) => [col, value])), NotAColumn: 1 };
    yield { label: `${label}: every column = ${what}`, project: p };
  }
}

/** References to this project's own components: a component cloning, requiring or granting itself or another. */
function* crossReferenceVariants(project: ModProject, i: number, label: string): Generator<Variant> {
  const c = project.components[i]!;
  const prefix = project.properties.typePrefix ?? '';
  const own = componentTypeName(isTweak(c) ? 'unit' : c.area, c, prefix);
  const set = (patch: Record<string, unknown>, what: string): Variant => {
    const p = clone(project);
    Object.assign(p.components[i]!, patch);
    return { label: `${label}: ${what}`, project: p };
  };
  /** The component with one list's edit replaced (its typed lists are lists since format 8). */
  const list = (table: string, added: Record<string, string | number>[], more: Record<string, unknown> = {}) => ({ ...more, lists: { ...(c.lists ?? {}), [table]: { added } } });
  const classOf = (type: string) => type.replace(/^BUILDING_/, 'BUILDINGCLASS_');
  if (isNew(c, 'building')) {
    yield set(list('Building_ClassesNeededInCity', [{ BuildingClassType: classOf(own) }]), 'requires itself');
    yield set(list('Building_ClassesNeededInCity', [{ BuildingClassType: classOf(c.row.new) }]), 'requires its own class');
    // Its own boxes are columns of its `changes` (format 9).
    const cols = (more: Record<string, unknown>, drop: string[] = []) => ({
      columns: { ...Object.fromEntries(Object.entries(c.columns).filter(([k]) => !drop.includes(k))), ...more },
    });
    yield set(cols({ FreeBuilding: classOf(own) }), 'grants itself');
    yield set(cols({ FreeBuilding: classOf(c.row.new) }), 'grants its own class');
    yield set(list('Building_TechEnhancedYieldChanges', [{ YieldType: 'YIELD_FOOD', Yield: 2 }], cols({ Water: 'maybe' }, ['EnhancedYieldTech'])), 'bad placement rule, enhanced yields without tech');
    yield set(cols({ SpecialistType: first(SPECIALIST_TYPES).type, SpecialistCount: 0, GreatWorkSlotType: 'GREAT_WORK_SLOT_ART_ARTIFACT', GreatWorkCount: 0 }), 'slots with no count');
    // Two buildings requiring each other.
    const p = clone(project);
    const twin = { ...clone(c), id: `${c.id}-twin`, name: `${c.name} Twin` } as ModComponent;
    delete twin.dbName;
    p.components.push(twin);
    const twinType = componentTypeName('building', twin, prefix);
    Object.assign(p.components[i]!, list('Building_ClassesNeededInCity', [{ BuildingClassType: classOf(twinType) }]));
    Object.assign(twin, list('Building_ClassesNeededInCity', [{ BuildingClassType: classOf(own) }]));
    yield { label: `${label}: requirement loop`, project: p };
  }
  if (isNew(c, 'technology')) {
    yield set(list('Technology_PrereqTechs', [{ PrereqTech: own }]), 'requires itself');
    yield set(list('Technology_PrereqTechs', [], { columns: { ...c.columns, GridX: 0, GridY: 0 } }), 'no prerequisites at the tree start');
    yield set({ columns: { ...c.columns, GridX: 99, GridY: 99 } }, 'off the tree');
  }
  // The kinds the shared row validator checks (a promotion, policy, …: validateClonedComponent), which may be based on this mod's own.
  if (COMPONENT_DEFS[kindOf(c)].validate === validateClonedComponent) {
    yield set({ row: { new: own } }, 'clones itself');
    const info = tweakTargetInfo(c.area as TweakTarget);
    for (const type of info.types) {
      yield set({ row: { new: type }, columns: {} }, `clones ${type}`);
    }
  }
  if (isNew(c, 'civilization')) {
    const base = project.components.find((x) => isNew(x, 'unit'));
    // Its ability's free unit is a unit class, given at its technology.
    const ability = (more: Record<string, string>, drop: string[]) => ({
      ext: { ...c.ext, ability: { ...c.ext.ability, columns: { ...Object.fromEntries(Object.entries(c.ext.ability.columns).filter(([k]) => !drop.includes(k))), ...more } } },
    });
    yield set(ability({ FreeUnit: 'UNITCLASS_MUSKETMAN' }, ['FreeUnitPrereqTech']), 'free unit, no tech');
    yield set(ability({ FreeUnitPrereqTech: 'TECH_SAILING' }, ['FreeUnit']), 'unlock tech but no free unit');
    // Its start bias is lists since format 8.
    const region = [{ RegionType: first(REGION_TYPES).type }];
    const starts = (more: Record<string, { added: Record<string, string | number>[] }>) => ({
      lists: { ...Object.fromEntries(Object.entries(c.lists ?? {}).filter(([t]) => !/^Civilization_Start_(Along|Region)/.test(t))), ...more },
    });
    yield set(starts({ Civilization_Start_Along_Ocean: { added: [{ StartAlongOcean: 1 }] }, Civilization_Start_Region_Priority: { added: region }, Civilization_Start_Region_Avoid: { added: region } }), 'every start bias');
    yield set(starts({ Civilization_Start_Region_Priority: { added: region }, Civilization_Start_Region_Avoid: { added: region } }), 'preferred and avoided regions');
    if (base) {
      const p = clone(project);
      const unit = p.components.find((x) => x.id === base.id)!;
      if (isNew(unit, 'unit')) unit.ext.availability = { mode: 'unique', civilizationComponentId: 'someone-else' };
      // Its class: the class of the unit that project unit replaces.
      if (isNew(unit, 'unit')) Object.assign(p.components[i]!, { ext: { ...c.ext, ability: { ...c.ext.ability, columns: { ...c.ext.ability.columns, FreeUnit: `UNITCLASS_${unit.row.new.replace(/^UNIT_/, '')}` } } } });
      yield { label: `${label}: free unit is the class of another civ's project unit`, project: p };
    }
  }
  if (isTweak(c) && c.area !== 'defines') {
    const info = tweakTargetInfo(c.area);
    for (const t of [...info.types].filter((t) => info.requiresPackage(t)).slice(0, 3)) {
      yield set({ row: { existing: t } }, `tweaks ${t}`);
    }
  }
  // Fields that no source sets and no factory default holds.
  if (isNew(c, 'technology')) {
    const needed = c.lists?.Technology_PrereqTechs?.added?.[0]?.PrereqTech;
    if (needed) yield set({ ext: { ...c.ext, leadsTo: [needed] } }, 'leads to what it requires');
    yield set(list('Technology_PrereqTechs', [{ PrereqTech: 'TECH_STEEL' }], { columns: { ...c.columns, Era: 'ERA_MEDIEVAL' }, leadsTo: ['TECH_BRONZE_WORKING'] }), 'leads to one it already needs (a loop)');
    yield set({ ext: { ...c.ext, leadsTo: ['TECH_PLASTIC', 'TECH_PLASTIC', 'BOGUS_TYPE'] } }, 'leads to one twice, and to no technology');
    yield set(list('Technology_PrereqTechs', [{ PrereqTech: 'TECH_MATHEMATICS' }], { columns: { ...c.columns, Era: 'ERA_CLASSICAL', GridX: 3 }, leadsTo: ['TECH_PHILOSOPHY'] }), 'between neighbouring technologies');
    yield set(list('Technology_PrereqTechs', [], { columns: { ...c.columns, Era: 'ERA_ANCIENT', GridX: 0 }, leadsTo: ['TECH_AGRICULTURE'] }), 'leads to one in its own column');
  }
  if (isNew(c, 'improvement')) {
    yield set({ ext: { ...c.ext, buildStyle: 'instant', builderUnits: ['UNIT_WORKER'] } }, 'built the Academy way by a Worker');
    yield set(list('Improvement_ValidTerrains', [{ TerrainType: 'TERRAIN_COAST' }], { buildStyle: 'worker', builderUnits: ['UNIT_WORKBOAT'] }), 'a sea improvement a worker spends turns on');
    yield set({ ext: { ...c.ext, buildStyle: 'fast' } }, 'an unknown build style');
    yield set({ ext: { ...c.ext, buildStyle: 'instant', buildTime: 500 } }, 'a build time on an instant build');
    const ry = { resourceType: first(RESOURCE_TYPES), yieldType: 'YIELD_FOOD', amount: 1 };
    yield set({ ext: { ...c.ext, resourceYields: [ry, ry, { ...ry, resourceType: 'BOGUS_TYPE', amount: 1.5 }] } }, 'resource yields: twice, unknown, a fraction');
    yield set({ columns: { ...c.columns, OutsideBorders: 1, IgnoreOwnership: 1 } }, 'two whose-land rules');
  }
  if (isNew(c, 'building')) {
    yield set({ texts: { ...c.texts, Quote: 42 } }, 'a quote that is not words');
    yield set({ ext: { ...c.ext, availability: { mode: 'freeOnly' } }, columns: { ...c.columns, PrereqTech: 'TECH_WRITING' } }, 'only given free, but waits for a technology');
    yield set({ ext: { ...c.ext, availability: { mode: 'wonder' } }, texts: { ...c.texts, Help: '' } }, 'a wonder with no help text');
    yield set({ ext: { ...c.ext, availability: { mode: 'sometimes' } } }, 'an unknown "who can build it"');
    yield set({ lists: { Building_FreeUnits: { removed: [{ UnitType: 'UNIT_GREAT_GENERAL' }] } } }, 'removes a free unit its base does not give');
    // Another building of this mod given free by it, buildable by everyone and after a technology.
    const p = clone(project);
    const carrier = { ...clone(c), id: `${c.id}-carrier`, name: `${c.name} Carrier`, ext: { ...clone(c).ext, availability: { mode: 'everyone' }, prereqTech: 'TECH_WRITING' } } as ModComponent;
    delete carrier.dbName;
    p.components.push(carrier);
    Object.assign(p.components[i]!, { columns: { ...p.components[i]!.columns, FreeBuilding: componentTypeName('buildingClass', carrier, prefix) } });
    yield { label: `${label}: gives a free building everyone can build`, project: p };
  }
  if (isNew(c, 'civilization')) {
    yield set({ ext: { ...c.ext, ability: { ...c.ext.ability, texts: {} } } }, 'no unique-ability description');
    const p = clone(project);
    const carrier = { ...(COMPONENT_DEFS.building.create as (n?: string) => ModComponent)(`${c.name} Carrier`), id: `${c.id}-carrier` } as ModComponent;
    p.components.push(carrier);
    const civ = p.components[i]! as typeof c;
    civ.ext.ability = { ...civ.ext.ability, columns: { ...civ.ext.ability.columns, FreeBuilding: componentTypeName('building', carrier, prefix), FreeBuildingOnConquest: componentTypeName('building', carrier, prefix) } };
    yield { label: `${label}: unique ability gives a building everyone can build`, project: p };
  }
  if (isNew(c, 'policy')) {
    yield set({ lists: { Policy_PrereqPolicies: { added: [{ PrereqPolicy: own }] } } }, 'requires itself');
    yield set({ lists: { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_PIETY' }] } } }, 'requires a policy of another branch');
    yield set({ columns: { ...c.columns, FreeBuildingOnConquest: 'BUILDING_GRANARY' } }, 'gives a building in conquered cities');
    const p = clone(project);
    const twin = { ...clone(c), id: `${c.id}-twin`, name: `${c.name} Twin` } as ModComponent;
    delete twin.dbName;
    p.components.push(twin);
    Object.assign(p.components[i]!, { lists: { Policy_PrereqPolicies: { added: [{ PrereqPolicy: componentTypeName('policy', twin, prefix) }] } } });
    Object.assign(twin, { lists: { Policy_PrereqPolicies: { added: [{ PrereqPolicy: own }] } } });
    yield { label: `${label}: requirement loop`, project: p };
  }
  if (isNew(c, 'gameSpeed')) {
    yield set({ row: { new: 'GAMESPEED_STANDARD' }, lists: { GameSpeed_Turns: { removed: [{ MonthIncrement: 480 }], added: [{ MonthIncrement: 12, TurnsPerIncrement: 300 }] } } }, 'a calendar edited in part');
  }
  // A project's traps (src/core/schema/projects.ts).
  if (isNew(c, 'project')) {
    yield set({ columns: { ...c.columns, TechShare: 1, AllowsNukes: 1, MaxGlobalInstances: 0, AnyonePrereqProject: own } }, 'a project that breaks the game');
    yield set({ columns: { ...c.columns, Cost: -1 } }, 'a project no city can build');
    yield set({ columns: { ...c.columns, MaxGlobalInstances: -1, MaxTeamInstances: -1 } }, 'a project built again and again');
    yield set({ row: { new: 'PROJECT_SS_BOOSTER' } }, 'a project based on a spaceship part');
    yield set({ lists: { Project_Prereqs: { added: [{ PrereqProjectType: own, AmountNeeded: 1 }] } } }, 'a project that needs itself');
  }
  // A city-state's traps (src/core/schema/cityStates.ts).
  if (isNew(c, 'cityState')) {
    yield set({ columns: { ...c.columns, MinorCivTrait: 'MINOR_TRAIT_MERCANTILE', DefaultPlayerColor: 'PLAYERCOLOR_AMERICA' } }, 'a city-state of another kind with a civilization colour');
    yield set({ lists: { MinorCivilization_CityNames: { removed: [{ CityName: OWN_NAME }] }, MinorCivilization_Flavors: { removed: [{ FlavorType: 'FLAVOR_WONDER' }] } } }, 'a city-state with no names');
    yield set({ lists: { MinorCivilization_CityNames: { removed: [{ CityName: OWN_NAME }], added: [{ CityName: 'Paris' }] } } }, 'a city-state whose capital is named like a city of France');
  }
  if (isTweak(c) && c.area === 'technology') {
    yield set({ row: { existing: 'TECH_AGRICULTURE' }, lists: { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] } } }, 'a change that closes a technology loop');
  }
  if (isNew(c, 'unit') || isNew(c, 'building')) {
    // A unique left as its base (the starter's are already linked to a civilization).
    const civ = project.components.find((x) => isNew(x, 'civilization'));
    if (civ) yield set({ ext: { ...c.ext, availability: { mode: 'unique', civilizationComponentId: civ.id } } }, 'unique to a civilization');
  }
  for (const kind of ['unit', 'building', 'improvement'] as const) {
    if (kindOf(c) === kind) {
      yield set({ ext: { ...c.ext, availability: { mode: 'unique', civilizationComponentId: null } } }, 'unique, no civ');
      yield set({ ext: { ...c.ext, availability: { mode: 'unique', civilizationComponentId: 'gone' } } }, 'unique, civ gone');
    }
  }
}

/**
 * Child rows (ItemEditBase.lists) for every table the component's kind may
 * write (a change to the game: its target's tables): a row missing its key and
 * a row with a column the table lacks, a removed row the base does not have,
 * the same row twice, and a table the kind may not write.
 */
function* childRowVariants(project: ModProject, i: number, label: string): Generator<Variant> {
  const c = project.components[i]!;
  const tables =
    isTweak(c)
      ? c.area === 'defines'
        ? []
        : (TWEAK_CHILD_TABLES[c.area] ?? []).map((t) => t.table)
      : allChildTableSpecs()
          .filter((spec) => spec.kinds.includes(kindOf(c)))
          .map((spec) => spec.table);
  const set = (childRows: ModComponent['lists'], what: string): Variant => {
    const p = clone(project);
    p.components[i]!.lists = childRows;
    return { label: `${label}: ${what}`, project: p };
  };
  for (const table of tables) {
    const spec = allChildTableSpecs().find((x) => x.table === table)!;
    // The era editor shows no child rows (an era copies only music and voice-overs), so an era's rows
    // can only come from a hand edit. Left out until the era editor lists them.
    if (isNew(c, 'era')) continue;
    const keyed = Object.fromEntries(spec.key.map((k) => [k, spec.columns.find((col) => col.column === k)?.kind === 'ref' ? 'BOGUS_TYPE' : 'x']));
    yield set({ [table]: { added: [{ NotAColumn: 1 }, { ...keyed }, { ...keyed }], removed: [{ ...keyed }] } }, `${table}: bad rows`);
  }
  yield set({ Not_A_Table: { added: [{ X: 1 }] } }, 'rows of a table it cannot change');
}

/** One message with names, Types, numbers and quoted text taken out: the same check, whatever it was about. */
export function messageShape(message: string): string {
  return message
    .replace(/"[^"]*"|“[^”]*”/g, '“…”')
    .replace(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g, 'TYPE')
    .replace(/\b[A-Z][A-Za-z0-9]*\b/g, 'X')
    .replace(/\bX(?: X)+\b/g, 'X')
    .replace(/-?\d+(?:\.\d+)?/g, 'N')
    .replace(/\([^)]*\)/g, '(…)');
}

/** A message without the component name it starts with (`“Name”: …` from validation, `Name: …` from generation). */
export function withoutName(message: string, component: ModComponent | null): string {
  if (!component) return message;
  for (const lead of [`“${component.name}”: `, '“Unnamed”: ', `"${component.name}": `, `${component.name}: `]) if (message.startsWith(lead)) return message.slice(lead.length);
  return message;
}

/** The issues the app shows for a project: validation's, then the generator's, or validation alone when generation fails. */
export function issuesOf(project: ModProject): ValidationIssue[] {
  try {
    const generated = generateMod(project);
    return [...validateProject(project, generated), ...generated.warnings];
  } catch {
    try {
      return validateProject(project);
    } catch {
      return [];
    }
  }
}

export interface FoundIssue {
  issue: ValidationIssue;
  variant: Variant;
  /** The component it is about (null for the mod itself). */
  component: ModComponent | null;
}

/** The selection key an issue resolves in: the editor, and the tweak target (whose editor changes with it). */
export function editorKey(f: FoundIssue): string {
  const c = f.component;
  if (!c) return 'properties';
  return isTweak(c) ? `tweak:${c.area}` : kindOf(c);
}

/**
 * A game code (UNIT_VANGUARD, TXT_KEY_…), the beginner-words scan's RAW_TYPE (tests/beginner-words.test.tsx): in a
 * message it is allowed quoted, in a "(Modders: …)" aside, or when the project holds it (a value the user typed or
 * picked, or a hand edit left): never one the app made up from a name, which the user never saw.
 */
const RAW_CODE = /\b[A-Z][A-Z0-9]{2,}_[A-Z0-9_]{2,}\b/g;

/**
 * Keys whose values the app makes, not the user: ids, a frozen identity made up from a name (`dbName`, the prefix as
 * frozen), the mod's guid and an imported file's stored name. A code found only there was never seen by the user.
 */
const APP_MADE_KEYS: ReadonlySet<string> = new Set(['id', 'dbName', 'frozenTypePrefix', 'guid', 'formatVersion', 'sourceAssetId', 'fileName', 'componentId']);

/**
 * Every whole code the user typed or picked: the RAW_CODE tokens of every string value and object key outside
 * {@link APP_MADE_KEYS} (a key is the user's too: a picked rule in a change's columns, a hand-edited image place).
 */
export function heldCodes(project: ModProject): Set<string> {
  const out = new Set<string>();
  const visit = (value: unknown, key: string | undefined): void => {
    if (key !== undefined && APP_MADE_KEYS.has(key)) return;
    if (typeof value === 'string') for (const code of value.match(RAW_CODE) ?? []) out.add(code);
    else if (Array.isArray(value)) for (const v of value) visit(v, undefined);
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) {
        if (APP_MADE_KEYS.has(k)) continue;
        for (const code of k.match(RAW_CODE) ?? []) out.add(code);
        visit(v, k);
      }
  };
  visit(project, undefined);
  return out;
}

/** The codes of a message the user never typed: not quoted, not for modders, and not a whole code the project holds where the user put it. */
export function rawCodesOf(message: string, project: ModProject, held?: { codes?: Set<string> }): string[] {
  const words = message.replace(/\(Modders: [^)]*\)/g, '').replace(/“[^”]*”|"[^"]*"/g, '');
  const hits = words.match(RAW_CODE);
  if (!hits) return [];
  const codes = (held && (held.codes ??= heldCodes(project))) ?? heldCodes(project);
  return hits.filter((h) => !codes.has(h));
}

/** Walk every variant and keep the distinct issues: per editor and field for issues with a field, per message shape for those without. */
/** Code names a problem must not say (the game's files and classes): a citation belongs in a comment beside its check. */
export const CODE_NAMES = /\.(cpp|h|lua)\b|\bCv\w+/;

export function walkIssues(): {
  withField: Map<string, FoundIssue>; withoutField: Map<string, FoundIssue>; rawCodes: Map<string, FoundIssue>; variants: number; issues: number; codeNames: Map<string, FoundIssue>;
} {
  const withField = new Map<string, FoundIssue>();
  const withoutField = new Map<string, FoundIssue>();
  // Messages naming a game code the user never typed, by message shape.
  const rawCodes = new Map<string, FoundIssue>();
  // Every problem whose words name the game's code, once per message shape.
  const codeNames = new Map<string, FoundIssue>();
  let count = 0;
  let total = 0;
  for (const variant of variants()) {
    count++;
    const held: { codes?: Set<string> } = {};
    for (const issue of issuesOf(variant.project)) {
      total++;
      const component = issue.componentId === null ? null : (variant.project.components.find((c) => c.id === issue.componentId) ?? null);
      if (issue.componentId !== null && !component) continue;
      const found = { issue, variant, component };
      if (rawCodesOf(issue.message, variant.project, held).length > 0) {
        const key = messageShape(withoutName(issue.message, component));
        if (!rawCodes.has(key)) rawCodes.set(key, found);
      }
      if (CODE_NAMES.test(issue.message)) codeNames.set(messageShape(withoutName(issue.message, component)), found);
      if (issue.field) {
        const key = `${editorKey(found)} ${issue.field}`;
        if (!withField.has(key)) withField.set(key, found);
      } else {
        const key = `${editorKey(found)} ${messageShape(withoutName(issue.message, component))}`;
        if (!withoutField.has(key)) withoutField.set(key, found);
      }
    }
  }
  return { withField, withoutField, rawCodes, variants: count, issues: total, codeNames };
}
