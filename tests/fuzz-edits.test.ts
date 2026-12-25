/**
 * Chance edits of a whole mod, through the window's own reducer: items of every kind made, named, renamed, set, given rows,
 * linked with each other, translated, deleted and brought back, the prefix changed, an export's names taken, the project
 * saved and opened again. Names and prefixes have letters of many alphabets. After each edit:
 *
 * - nothing threw, in the edit, the checks or the making of the mod
 * - every link that named one of the mod's items names it still, by its name of now
 * - every translation of a text an item writes is still there after its name or the prefix changed
 * - the project saved and opened again is the same, with nothing the loader had to tidy
 * and, at a mod the checks find no error in, the game's own database takes its files without an error, and each name of the
 * mod's in it is one the mod makes.
 *
 * Each run is made from its seed alone, so one that fails fails again. FUZZ_SEEDS=100-140 runs those (FUZZ_STEPS=200 longer
 * ones); a failure says the seed and what the last edits were.
 */

import { describe, expect, it } from 'vitest';
import { newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName, mintedTypes, normalizeTypePrefix } from '../src/core/ids';
import { freezeDatabaseIds, loadProject } from '../src/core/migrate';
import { COMPONENT_KINDS } from '../src/core/registry';
import { BASE_CHILD } from '../src/core/schema/baseRows.generated';
import { childTableSpec, choiceValues } from '../src/core/schema/childTables';
import { TWEAK_TARGETS, tweakTargetInfo } from '../src/core/schema/tweaks';
import { allSettings, type Setting } from '../src/core/settings';
import { isTweak, type ModComponent, type ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { baseGameTypeExists } from '../src/core/schema/catalog';
import { reducer, type Action, type AppState } from '../src/renderer/src/state';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import { WEIRD_NAMES } from './support/weirdNames';
import { addRow, clone, listRow, ownerComponent, ownValue, probeValue, startValue, writeValue } from './surface-reach-shared';

const [from, to] = (process.env.FUZZ_SEEDS ?? '1-6').split('-').map(Number);
const STEPS = Number(process.env.FUZZ_STEPS ?? 60);

/** Every setting an editor writes by a value or a row, by its owner; no pictures, whose files this has not. */
const SETTINGS = new Map<string, Setting[]>();
for (const s of allSettings()) {
  if (s.record && !s.record.endsWith('assets') && s.record !== 'field' && s.record !== 'ext.gameplayRules') SETTINGS.set(s.owner, [...(SETTINGS.get(s.owner) ?? []), s]);
}
const KINDS = COMPONENT_KINDS.filter((k) => (k as string) !== 'tweak' && k !== 'otherModList');
const CHANGES = TWEAK_TARGETS.filter((t) => t.target !== 'defines').map((t) => `tweak:${t.target}`);
/** The kinds most others name. */
const NAMED = ['unit', 'building', 'technology', 'promotion', 'policy', 'resource', 'civilization', 'improvement', 'belief'];
/** The first word of a game name, which says what it is of: UNIT_ of UNIT_WARRIOR. */
const kindOfName = (value: unknown) => (typeof value === 'string' ? /^[A-Z]+_/.exec(value)?.[0] : undefined);
/** What each setting can name: the first words of its choices. */
const NAMES = new Map(allSettings().map((s) => {
  const choices = s.record === 'lists' ? childTableSpec(s.table)!.columns.filter((c) => c.kind === 'ref').map((c) => c.ref) : s.valueKind === 'select' ? [s.spec] : [];
  return [s, new Set(choices.map((c) => kindOfName([...choiceValues(c as never)][0])))];
}));
/** The prefixes tried: the first is the new project's. */
const PREFIXES = ['FZ', 'FZB', 'Ørn', 'Łódź 2', 'Моё 3', 'ß'];
/** A value that names something by one of those, and is no text, picture or sound. */
const OWN_VALUE = new RegExp(`^(?!(?:TXT|ART|SND|AS2D|AS3D|SONG|ICON|FONT)_)[A-Z]+_(?:${PREFIXES.map((p) => normalizeTypePrefix(p)).join('|')})_\\w+$`);
const ownerOf = (c: ModComponent) => (isTweak(c) ? `tweak:${c.area}` : c.area as string);

/** The mod's own Types and whose each is ("<item> <which of its Types>"); one two items make is nobody's. */
function makers(p: ModProject): { of: Map<string, string>; typeOf: Map<string, string> } {
  const of = new Map<string, string>();
  const typeOf = new Map<string, string>();
  for (const c of p.components) {
    for (const [i, m] of mintedTypes(c, normalizeTypePrefix(p.properties.typePrefix)).entries()) {
      of.set(m.type, of.has(m.type) || baseGameTypeExists(m.kind, m.type) ? '' : `${c.id} ${i}`);
      typeOf.set(`${c.id} ${i}`, m.type);
    }
  }
  return { of, typeOf };
}

/** Every text of an item with where it stands in it, its words (name, texts) aside: a link is one of these. */
function texts(c: ModComponent): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (v: unknown, path: string) => {
    if (typeof v === 'string') out.set(path, v);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!/^(?:id|name|dbName|texts|assets)$/.test(k)) walk(x, `${path}.${k}`);
  };
  walk(c, '');
  return out;
}

/** How much was tried: links looked at, and those whose item had another name after the edit. */
let [checked, followed, translated] = [0, 0, 0];

class Run {
  state: AppState;
  log: string[] = [];
  private seed: number;
  constructor(seed: number) {
    this.seed = seed * 7919;
    this.state = reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: '/nowhere', project: newProject('Fuzz', 'T', { typePrefix: PREFIXES[0]! }) });
  }
  get project(): ModProject {
    return this.state.project!;
  }
  chance(): number {
    this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
    return this.seed / 0x80000000;
  }
  pick<T>(all: readonly T[]): T {
    return all[Math.floor(this.chance() * all.length)]!;
  }

  /** The mod's own game names, each with whose it is. */
  private own(): string[] {
    return [...makers(this.project).of].filter(([, by]) => by).map(([type]) => type);
  }

  /** Another value of the same kind of row: one of the mod's own now and then, so items come to name each other. */
  private linked(value: unknown): unknown {
    const kind = kindOfName(value);
    if (!kind || this.chance() < 0.25) return value;
    const own = this.own().filter((type) => type.startsWith(kind));
    return own.length ? this.pick(own) : value;
  }

  private setting(c: ModComponent): Partial<ModComponent> | undefined {
    const all = SETTINGS.get(ownerOf(c)) ?? [];
    // One that can name an item of the mod, more often than not.
    const kinds = new Set(this.own().map(kindOfName));
    const linking = all.filter((x) => [...NAMES.get(x)!].some((k) => k && kinds.has(k)));
    const s = this.pick(linking.length && this.chance() < 0.6 ? linking : all);
    if (!s) return undefined;
    const next = clone(c);
    if (s.record === 'lists') {
      const spec = childTableSpec(s.table)!;
      const parents = Object.keys(BASE_CHILD[s.table]?.rows ?? {});
      const row = listRow(s, parents.length ? { ...c, row: isTweak(c) ? { existing: this.pick(parents) } : c.row } as ModComponent : c);
      for (const col of spec.columns) {
        if (col.kind !== 'ref' || typeof row[col.column] !== 'string') continue;
        const values = [...choiceValues(col.ref)];
        row[col.column] = this.linked(values.length && this.chance() < 0.7 ? this.pick(values) : row[col.column]) as string;
      }
      // The calendar's steps have places only its own control gives.
      if (spec.place && row[spec.place] === undefined) return undefined;
      addRow(next, s, row);
    } else {
      const now = [startValue(s, c), ownValue(s, c)];
      let value = probeValue(s, now);
      if (s.valueKind === 'select') value = this.linked(this.pick([...choiceValues(s.spec as never), value as string])) as string;
      if (value === 'NOT_A_TYPE' || value === 'PROBE_VALUE') return undefined;
      writeValue(next, s, value);
    }
    this.log.push(`${c.name}: ${s.id}`);
    return next;
  }

  /** One edit, or undefined when chance named one there is nothing for. */
  private edit(): Action | undefined {
    const { components } = this.project;
    const c = components.length ? this.pick(components) : undefined;
    const roll = this.chance();
    if (!c || roll < 0.14) {
      const owner = this.pick(this.pick([NAMED, KINDS, CHANGES] as string[][]));
      const made = ownerComponent(owner);
      if (isTweak(made)) {
        const existing = this.pick([...tweakTargetInfo(made.area).types]);
        made.row = { existing };
      }
      made.name = this.pick(['Reef Guard', 'Marsh Hall', 'Old Custom', 'Tide', 'Ølhall', 'Łódź 1', 'Гвардия 1', 'Text', '7', ...WEIRD_NAMES.filter((n) => n.length < 60)]);
      this.log.push(`add ${owner} ${JSON.stringify(made.name)}`);
      return { type: 'addComponent', component: made };
    }
    if (roll < 0.26) {
      // One others name, more often than not: its links are to follow.
      const of = makers(this.project).of;
      const named = new Set(components.flatMap((x) => [...texts(x).values()].map((v) => of.get(v)?.split(' ')[0])));
      const c = this.pick(this.chance() < 0.7 && components.some((x) => named.has(x.id)) ? components.filter((x) => named.has(x.id)) : components);
      const name = this.chance() < 0.3 ? this.pick(components).name : `${this.pick(['Reef', 'Marsh', 'Øst', 'Рыцарь', '山川', 'Tide'])} ${Math.floor(this.chance() * 9)}`;
      this.log.push(`rename ${JSON.stringify(c.name)} to ${JSON.stringify(name)}`);
      return { type: 'updateComponent', id: c.id, patch: { name } };
    }
    if (roll < 0.32) {
      this.log.push(`remove ${JSON.stringify(c.name)}`);
      return { type: 'removeComponent', id: c.id };
    }
    if (roll < 0.36) {
      const gone = this.state.removed?.at(-1);
      this.log.push('undo a removal');
      return gone && { type: 'undoRemove', key: gone.key };
    }
    if (roll < 0.39) {
      const typePrefix = this.pick(PREFIXES);
      this.log.push(`prefix ${typePrefix}`);
      return { type: 'setProperties', properties: { typePrefix } };
    }
    if (roll < 0.42) {
      this.log.push('export');
      return { type: 'adoptFrozenIds', exported: freezeDatabaseIds(this.project), session: this.state.session };
    }
    if (roll < 0.45) {
      this.log.push('save and open again');
      return { type: 'loadProject', projectDir: '/nowhere', project: loadProject(clone(this.project)) };
    }
    if (roll < 0.5) {
      const written = (generateMod(this.project).writtenTexts ?? []).filter((w) => w.owner === c.id && w.key && !w.derived);
      this.log.push(`translate ${JSON.stringify(c.name)}`);
      return { type: 'updateComponent', id: c.id, patch: { translations: written.map((w) => ({ key: w.key!, of: w.text, words: { fr_FR: 'Mots' } })) } };
    }
    const patch = this.setting(c);
    return patch && { type: 'updateComponent', id: c.id, patch };
  }

  step(): void {
    const action = this.edit();
    if (!action) return;
    const errors = () => validateProject(this.project).filter((i) => i.severity === 'error').length;
    const [before, wrong] = [this.state, errors()];
    this.state = reducer(before, action);
    expect(this.state.failed, 'an edit that could not be worked out').toBeUndefined();
    this.links(before, 'id' in action ? action.id : '', action.type);
    if (action.type === 'setProperties' || action.type === 'adoptFrozenIds' || (action.type === 'updateComponent' && Object.keys(action.patch).join() === 'name')) this.translations(before);
    this.saved();
    generateMod(this.project);
    // Mostly a mod the checks take, or none would ever reach the game's database: an edit they refuse is not kept, one in five aside.
    if (errors() > wrong && this.chance() < 0.8) {
      this.state = before;
      this.log.push('  (refused, taken back)');
    }
  }

  /** `edited`: the item whose settings the edit changed itself. */
  private links(was: AppState, edited: string, type: string): void {
    const [old, now] = [makers(was.project!), makers(this.project)];
    // A deleted item's links as well, which its Undo brings back.
    const all = (s: AppState) => [...s.project!.components, ...(s.removed ?? []).flatMap((r) => ('component' in r ? [r.component] : []))];
    const after = new Map(all(this.state).map((c) => [c.id, texts(c)]));
    for (const c of all(was)) {
      if (c.id === edited && type !== 'updateComponent') continue;
      const here = after.get(c.id);
      if (!here) continue;
      for (const [path, value] of texts(c)) {
        const target = old.of.get(value);
        if (!target || !now.typeOf.has(target)) continue;
        const [named, called] = [here.get(path), now.typeOf.get(target)!];
        // Two items of one name now, or a name of the game's: the link waits until it is one's own again.
        if (!now.of.get(called)) continue;
        if (c.id === edited && named !== value && named !== called) continue;
        if (called !== value) followed++;
        checked++;
        expect(named, `${c.name}${path} named ${value}`).toBe(called);
      }
    }
  }

  /** After a new name or prefix: what was translated of each item is translated still. */
  private translations(was: AppState): void {
    if (!was.project!.components.some((c) => c.translations?.length)) return;
    /** Per item, whether each of its texts is translated. */
    const texts = (p: ModProject) => {
      const out = new Map<string, boolean[]>();
      for (const w of generateMod(p).writtenTexts ?? []) {
        const c = p.components.find((x) => x.id === w.owner);
        if (c && !w.derived) out.set(c.id, [...(out.get(c.id) ?? []), !!c.translations?.some((t) => t.key === w.key)]);
      }
      return out;
    };
    const now = texts(this.project);
    for (const [id, before] of texts(was.project!)) {
      const after = now.get(id);
      // Called as another item of its kind, its texts are the other's: the checks say so.
      if (after?.length !== before.length) continue;
      translated += before.filter(Boolean).length;
      expect(after, `translations of ${this.project.components.find((c) => c.id === id)?.name}`).toEqual(before);
    }
  }

  private saved(): void {
    const [notes, changed]: string[][] = [[], []];
    const file: unknown = JSON.parse(JSON.stringify(this.project));
    const opened = loadProject(clone(file), notes!, changed!);
    expect({ notes, changed }).toEqual({ notes: [], changed: [] });
    expect(clone(opened)).toEqual(file);
  }

  /** True when the checks found no error, so the game's database had the mod. */
  game(): boolean {
    if (validateProject(this.project).some((i) => i.severity === 'error')) return false;
    const files = modUpdateFiles(this.project);
    const db = freshRealDb(replacedTexts(files));
    try {
      expect(applyUpdateFiles(db, files)).toEqual([]);
      const own = this.project.components.flatMap((c) => (isTweak(c) ? [] : [componentTypeName(c.area as never, c, normalizeTypePrefix(this.project.properties.typePrefix))]));
      const tables = (db.prepare(`SELECT name FROM main.sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((t) => t.name);
      const made = new Set<unknown>();
      const named = new Map<string, string>();
      for (const table of tables) {
        const all = db.prepare(`SELECT * FROM main."${table}"`);
        all.setReadBigInts(true); // the game has numbers too large for JavaScript's own
        for (const row of all.all() as Record<string, unknown>[]) {
          for (const [column, value] of Object.entries(row)) {
            if (column === 'Type' || column === 'IconAtlas' || column === 'Atlas') made.add(value);
            else if (typeof value === 'string' && OWN_VALUE.test(value)) named.set(value, `${table}.${column}`);
          }
        }
      }
      expect(own.filter((t) => !made.has(t))).toEqual([]);
      expect([...named].filter(([type]) => !made.has(type))).toEqual([]);
      return true;
    } finally {
      db.close();
    }
  }
}

describe('chance edits of a whole mod', () => {
  let played = 0;
  for (let seed = from!; seed <= (to ?? from!); seed++) {
    it(`seed ${seed}`, () => {
      const run = new Run(seed);
      try {
        for (let i = 0; i < STEPS; i++) {
          run.step();
          if (i % 10 === 9 && run.game()) played++;
        }
      } catch (error) {
        (error as Error).message += `\nseed ${seed}, its last edits:\n${run.log.slice(-12).join('\n')}`;
        throw error;
      }
    }, 120_000);
  }
  it('most of them reach the game’s database, and links are among what they edit', () => {
    expect(checked).toBeGreaterThan(0);
    expect(followed).toBeGreaterThan(0);
    expect(translated).toBeGreaterThan(0);
    expect(played).toBeGreaterThan((to! - from! + 1) * (STEPS / 10) * 0.4);
  });
});
