/** A project file edited by hand holds values of the wrong kind: each is refused in words or checked, and nothing throws. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMod } from '../src/core/build';
import { newProject, newTweak, newUnit } from '../src/core/factory';
import { loadProject } from '../src/core/migrate';
import type { ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { everyChangeAreaProject, everyKindProject, greatWorksProject, sharedListsProject, soundAndMapsProject } from './support/coverageProjects';

const file = (p: ModProject) => JSON.parse(JSON.stringify(p));
const withUnit = () => {
  const p = newProject('Edited', 'x');
  p.components.push(newUnit('Edited Archer'));
  return file(p);
};

describe('a value of the wrong kind in a project file', () => {
  it.each([
    [5, /rules about other mods .*cannot be read.*should be a list/],
    [{}, /rules about other mods .*cannot be read.*should be a list/],
    [[null], /rule 1 about another mod .*cannot be read/],
    [[{ relation: 'block', target: 'mod', id: 'x' }, { relation: 'block', target: 'mod', id: true }], /mod id in rule 2 about another mod .*should be words/],
    [[{ relation: 'block', target: 'mod', id: 'x', title: 5 }], /mod name in rule 1 about another mod .*should be words/],
  ])('a rule about another mod: %j', (rules, message) => {
    const p = withUnit();
    p.properties.modRelationships = rules;
    expect(() => loadProject(p)).toThrow(message);
  });

  it('a rule about another mod with no id is a problem to fix, not a crash', () => {
    const p = file(everyKindProject());
    delete p.properties.modRelationships[0].id;
    expect(validateProject(loadProject(p)).filter((i) => i.field === 'modRelationships').map((i) => i.message).join()).toContain('names no mod: fill in its id');
  });

  it.each([5, -1, {}, 'x', true])('the list of maps and media: %j', (files) => {
    const p = file(soundAndMapsProject());
    p.pack.files = files;
    expect(() => loadProject(p)).toThrow('something under Maps and media cannot be read');
  });

  it('a mod summary, description or author left out is a blank one', () => {
    const p = withUnit();
    for (const key of ['teaser', 'description', 'authors']) delete p.properties[key];
    const loaded = loadProject(p);
    const built = buildMod(loaded, () => { throw new Error('no pictures here'); }, { includeArt: false });
    expect(built.files.length).toBeGreaterThan(0);
  });

  // Names every JavaScript object answers to, so a table looked up by one gave a function back.
  it.each(['constructor', '__proto__', 'toString'])('a game thing called %s is one the game does not have', (word) => {
    const p = newProject('Edited', 'x');
    p.components.push({ ...newTweak('Wrong'), row: { existing: word } }, { ...newUnit('Edited Archer'), lists: { Unit_FreePromotions: { added: [{ PromotionType: word }], removed: [] } } });
    const wrong = validateProject(loadProject(file(p))).filter((i) => i.severity === 'error').map((i) => i.componentId);
    for (const c of p.components) expect(wrong).toContain(c.id);
  });
});

/** Wrong values put in every place of a project in turn, each file read as the app reads it. */
it('nothing a file can hold makes the loader or the checks throw an error of their own', () => {
  const sources = [everyChangeAreaProject(), everyKindProject(), greatWorksProject(), sharedListsProject(), soundAndMapsProject(), JSON.parse(readFileSync(join(__dirname, '../examples/north-pole/project.5cam.json'), 'utf8'))].map(file);
  const paths = (v: unknown, at: string[] = []): string[][] => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [[...at, k], ...paths(x, [...at, k])]) : []);
  const wrong = [null, 5, 'x', '', {}, [], true, -1, 1e308, 'constructor', '__proto__', [null], { a: null }, 0.5, undefined];
  const thrown: string[] = [];
  let checked = 0;
  // Every place is too many for a test: a step through them that never lines up with the lists' own lengths.
  sources.forEach((source, s) => {
    const all = paths(source);
    for (let i = s, n = 0; n < 60; i += 1009, n++) {
      const path = all[i % all.length]!;
      const value = wrong[(n + s) % wrong.length];
      const p = structuredClone(source);
      let at = p;
      for (const key of path.slice(0, -1)) at = at[key];
      at[path.at(-1)!] = value;
      let loaded: ModProject | undefined;
      try {
        loaded = loadProject(file(p));
        checked++;
        validateProject(loaded);
      } catch (e) {
        if (loaded || e instanceof TypeError || e instanceof RangeError) thrown.push(`${path.join('.')} = ${JSON.stringify(value)}: ${(e as Error).message}`);
      }
    }
  });
  expect(thrown).toEqual([]);
  expect(checked).toBeGreaterThan(50);
});
