/**
 * The example-project suite. Every curated project (the shipped examples and the tests' own, support/fixtureProjects.ts) is:
 *   - finalised deterministically (so its committed JSON never spuriously changes),
 *   - written to its folder's project.5cam.json when UPDATE_EXAMPLES=1,
 *   - otherwise loaded from that committed file and checked byte-for-byte against
 *     the builder (a drift guard — code and fixture can't diverge silently),
 *   - validated with zero errors,
 *   - and built end-to-end (generate → buildMod) so a worked example can't rot.
 *
 * Refresh the committed JSON after an intentional change with:
 *   UPDATE_EXAMPLES=1 npx vitest run tests/examples.test.ts
 */

import { describe, expect, it } from 'vitest';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { reducer, withUniqueNames, type AppState } from '../src/renderer/src/state';
import { EXAMPLE_PROJECTS, exampleParts } from '../src/core/examples';
import { placeExample } from '../src/core/examplePlace';
import { defaultTypePrefix, newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { ALL_PROJECTS, FIXTURE_PROJECTS } from './support/fixtureProjects';
import { loadProject } from '../src/core/migrate';
import { validateProject, hasErrors } from '../src/core/validate';
import { buildMod } from '../src/core/build';
import { kindOf, type ModProject } from '../src/core/types';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';

const examplesDir = join(__dirname, '../examples');
const fixturesDir = join(__dirname, 'fixtures/examples');
const folderOf = (slug: string) => join(FIXTURE_PROJECTS.some((e) => e.slug === slug) ? fixturesDir : examplesDir, slug);
const UPDATE = process.env.UPDATE_EXAMPLES === '1';

const reader = (slug: string, project: ModProject) => (id: string) => readFileSync(join(folderOf(slug), 'assets', project.assets.find((a) => a.id === id)!.fileName));

describe('example project suite', () => {
  for (const example of ALL_PROJECTS) {
    describe(example.slug, () => {
      const project = example.build();
      const file = join(folderOf(example.slug), 'project.5cam.json');
      const serialised = JSON.stringify(project, null, 2) + '\n';

      it('matches its committed project.5cam.json (drift guard)', () => {
        if (UPDATE) {
          mkdirSync(folderOf(example.slug), { recursive: true });
          writeFileSync(file, serialised);
          return;
        }
        const committed = readFileSync(file, 'utf8');
        expect(serialised).toBe(committed);
      });

      it('loads through the migration pipeline unchanged', () => {
        // Already current-format and frozen, so a load round-trip is a no-op.
        expect(loadProject(JSON.parse(serialised))).toEqual(project);
      });

      it('validates without errors', () => {
        const issues = validateProject(project);
        expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
        expect(hasErrors(issues)).toBe(false);
      });

      it('builds a complete mod', () => {
        const result = buildMod(project, reader(example.slug, project), { includeArt: false });
        expect(result.files.length).toBeGreaterThan(0);
        // Every example produces at least one database-update file.
        expect(result.files.some((f) => f.path.endsWith('.xml') || f.path.endsWith('.sql'))).toBe(true);
      });

      it('declares which kinds it showcases', () => {
        const kinds = new Set(project.components.map((c) => kindOf(c)));
        for (const kind of example.showcases) {
          expect(kinds.has(kind)).toBe(true);
        }
      });
    });
  }

  it('has a unique slug per example', () => {
    const slugs = ALL_PROJECTS.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('has an up-to-date examples/README.md', () => {
    const readme = renderExamplesReadme();
    const file = join(examplesDir, 'README.md');
    if (UPDATE) {
      writeFileSync(file, readme);
      return;
    }
    expect(readme).toBe(readFileSync(file, 'utf8'));
  });
});

describe('the shipped examples', () => {
  it('are the North Pole and Candy Canes', () => {
    expect(EXAMPLE_PROJECTS.map((e) => e.slug)).toEqual(['north-pole', 'candy-canes']);
  });

  for (const example of EXAMPLE_PROJECTS) {
    const project = example.build();

    it(`${example.slug}: every picture is in its folder at the size its record gives, used once, and none is left over`, () => {
      expect(readdirSync(join(examplesDir, example.slug, 'assets')).sort()).toEqual(project.assets.map((a) => a.fileName).sort());
      const words = JSON.stringify([project.components, project.pack]);
      for (const a of project.assets) {
        const png = PNG.sync.read(readFileSync(join(examplesDir, example.slug, 'assets', a.fileName)));
        if (a.fileName.endsWith('.png')) expect([png.width, png.height], a.id).toEqual([a.width, a.height]);
        expect(words.split(`"${a.id}"`), a.id).toHaveLength(2);
      }
    });

    it(`${example.slug}: its pictures all build, with nothing to say about them`, () => {
      const built = buildMod(project, reader(example.slug, project));
      expect(built.warnings.filter((w) => !w.field || w.field.includes('assets')).map((w) => w.message)).toEqual([]);
      expect(built.files.filter((f) => f.path.endsWith('.dds')).length).toBeGreaterThan(5);
    });

    it(`${example.slug}: gives a beginner nothing to fix`, () => {
      const left = validateProject(project);
      expect(left.map((i) => `${i.field}: ${i.message}`)).toEqual([]);
      expect(generateMod(project).warnings).toEqual([]);
    });

    it(`${example.slug}: placed in a mod with another prefix, twice, its links follow and its files keep apart`, () => {
      const mod = newProject('My mod', 'Me', { typePrefix: 'MINE' });
      for (const round of [1, 2]) {
        const parts = exampleParts(example.slug)!;
        const saved = new Map(parts.assets.map((a) => [a.id, { ...a, id: `s${round}-${a.id}`, fileName: `s${round}-${a.fileName}` }]));
        const placed = placeExample(parts, saved, mod, (added) => withUniqueNames(mod.components, added));
        mod.components.push(...placed.components);
        mod.assets.push(...saved.values());
        mod.pack = { files: [...(mod.pack?.files ?? []), ...placed.files] };
      }
      expect(validateProject(mod).filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);
      expect(JSON.stringify(mod.components)).not.toContain('XMAS');
      const used = JSON.stringify([mod.components, mod.pack]);
      for (const a of mod.assets) expect(used, a.id).toContain(`"${a.id}"`);
      const names = (mod.pack?.files ?? []).map((f) => f.name);
      expect(new Set(names).size).toBe(names.length);
      expect(generateMod(mod).files.length).toBeGreaterThan(3);
    });
  }

  // Both on at once, the game refuses the second mod that adds a name: a copy must share none with the published one.
  it.each(EXAMPLE_PROJECTS.map((e) => [e.slug, e] as const))('%s: a new project made from it shares no name in the database with the published mod', (slug, example) => {
    const published = example.build();
    const parts = exampleParts(slug)!;
    const fresh = newProject(parts.name, 'Me', { typePrefix: defaultTypePrefix(parts.name) });
    const open = reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: '/copy', project: fresh });
    const saved = new Map(parts.assets.map((a) => [a.id, a]));
    const copy = reducer(open, { type: 'addExample', parts, saved, session: open.session, own: true }).project!;
    expect(copy.properties.teaser).toBe(published.properties.teaser);
    expect(copy.properties.guid).not.toBe(published.properties.guid);

    const [a, b] = [published, copy].map((p) => buildMod(p, reader(slug, published)));
    expect(b!.manifest.databaseTypesCreated).toHaveLength(a!.manifest.databaseTypesCreated.length);
    const inBoth = (of: (r: typeof a) => string[]) => of(a).filter((name) => of(b).includes(name));
    expect(a!.manifest.databaseTypesCreated.length).toBeGreaterThan(0);
    expect(inBoth((r) => r!.manifest.databaseTypesCreated)).toEqual([]);
    const words = (r: typeof a) => r!.files.map((f) => (typeof f.content === 'string' ? f.content : '')).join('\n');
    expect(inBoth((r) => [...new Set([...words(r).matchAll(/<Row Tag="([^"]+)"/g)].map((m) => m[1]!))])).toEqual([]);
    expect(words(a)).toContain('XMAS');
    expect(words(b)).not.toContain('XMAS');
  });

  // Two players each change and publish the same example, or one player makes two mods from it.
  it.each(EXAMPLE_PROJECTS.map((e) => [e.slug, e] as const))('%s: two copies of it work side by side in the game', (slug, example) => {
    const parts = exampleParts(slug)!;
    const saved = new Map(parts.assets.map((a) => [a.id, a]));
    const copies = ['7C2F1A04-6C2B-4B7E-9D11-000000000001', 'B9012F6E-6C2B-4B7E-9D11-000000000002'].map((guid) => {
      const fresh = newProject(parts.name, 'Me', { typePrefix: defaultTypePrefix(parts.name) });
      fresh.properties.guid = guid;
      const open = reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: '/copy', project: fresh });
      return reducer(open, { type: 'addExample', parts, saved, session: open.session, own: true }).project!;
    });
    for (const c of copies) {
      expect(c.properties.typePrefix).toBe(defaultTypePrefix(parts.name) + c.properties.guid.slice(0, 3));
      expect(validateProject(c).filter((i) => i.severity === 'error')).toEqual([]);
    }
    const [a, b] = copies.map((p) => buildMod(p, reader(slug, example.build())));
    const paths = (r: typeof a) => r!.files.map((f) => f.path.split('/').pop()!).filter((n) => /^FC_/.test(n));
    expect(paths(a).filter((n) => paths(b).includes(n))).toEqual([]);
    expect(a!.manifest.databaseTypesCreated.filter((t) => b!.manifest.databaseTypesCreated.includes(t))).toEqual([]);
    // Both in one database, in the order the game would load them: nothing is refused.
    const files = copies.flatMap(modUpdateFiles);
    const db = freshRealDb(replacedTexts(files));
    try {
      expect(applyUpdateFiles(db, files)).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('“What this mod does” leaves out what is set to what it was', () => {
    const project = ALL_PROJECTS.find((e) => e.slug === 'candy-canes')!.build();
    const said = generateMod(project).explain.flatMap((e) => e.details).join('\n');
    expect(said).not.toMatch(/none \(as before\)/);
    expect(said.match(/Its own values: .*/)?.[0] ?? '').toBe('');
  });

  it('leaves out a picture that was not saved', () => {
    const parts = exampleParts('candy-canes')!;
    const placed = placeExample(parts, new Map(), newProject('M', 'A'), (c) => [...c]);
    expect(placed.files).toEqual([]);
    expect(placed.components.map((c) => c.assets)).toEqual([{}]);
  });
});

/** The examples index, generated from the suite so it can't drift. */
function renderExamplesReadme(): string {
  const rows = EXAMPLE_PROJECTS.map(
    (e) => `| [\`${e.slug}/\`](${e.slug}/project.5cam.json) | ${e.title} | ${e.summary} |`
  ).join('\n');
  return [
    '# Example projects',
    '',
    'Finished mods to look at, change and learn from. The app offers them under **Start from an example**; here each is a',
    'project folder with its pictures, which **Open project folder** opens. These are the mods as published. For a mod of',
    'your own, start in the app: the copy it makes gets names of its own, so the game can have both on.',
    '',
    'The pictures were made for this project and, like the rest of the examples, are under its licence (GPL-3.0-or-later).',
    '',
    '| Folder | Title | What it shows |',
    '| --- | --- | --- |',
    rows,
    '',
    '`project.5cam.json` and this index are written from `src/core/examples.ts`, and `tests/examples.test.ts` checks,',
    'validates and builds each. After changing one there:',
    '',
    '```sh',
    'UPDATE_EXAMPLES=1 npx vitest run tests/examples.test.ts',
    '```',
    '',
  ].join('\n');
}
