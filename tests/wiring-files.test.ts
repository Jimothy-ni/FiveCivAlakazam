/**
 * Wiring: what an export writes, what its .modinfo lists, and what its
 * database files point at, agree. Walked over every example project (the
 * curated projects (tests/support/fixtureProjects.ts), every committed project folder,
 * atlantis with its real PNG art) and the shared sample project, each built
 * twice: as committed, and with every image slot its components have (every
 * place of their area's `assets`, a civilization's leader's portrait) filled
 * with an imported PNG, so every art path is taken.
 *
 * For each build:
 *  - the .modinfo <File> list is exactly the built files (less the .modinfo,
 *    the audit JSON and the Workshop notes), both ways, with the right MD5s;
 *  - import="1" exactly for art, and <UpdateDatabase> exactly the database
 *    files (every .xml/.sql), in the order the build gives them;
 *  - every .dds named in the database files is built (or is the base game's);
 *  - every icon atlas a row points at is registered by the mod or the base game;
 *  - every TXT_KEY_ the database files use is defined in the mod's text or by
 *    the base game.
 *
 * Base-game names come from the database export in docs/reference/civ5db:
 * every value of a base row (the export has no Language_ tables, so a base
 * text key counts as defined when a base row uses it).
 */

import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { ALL_PROJECTS, projectFolders } from './support/fixtureProjects';
import { loadProject } from '../src/core/migrate';
import { buildMod, BUILD_AUDIT_FILE, GAME_TESTS_FILE, type BuildResult } from '../src/core/build';
import type { ModComponent, ModProject } from '../src/core/types';
import { sampleProject } from './support/sampleProject';
import { newProject } from '../src/core/factory';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { isNew, isTweak } from '../src/core/types';
import { areaAssets } from '../src/core/schema/areas';

const ROOT = join(__dirname, '..');
const CIV5DB = join(ROOT, 'docs/reference/civ5db');

// ---------- base game names ----------

function baseTokens(pattern: RegExp): Set<string> {
  const out = new Set<string>();
  for (const f of readdirSync(CIV5DB)) {
    if (!f.endsWith('.csv')) continue;
    for (const m of readFileSync(join(CIV5DB, f), 'utf8').matchAll(pattern)) out.add(m[0]);
  }
  return out;
}
const BASE_TEXT_KEYS = baseTokens(/\bTXT_KEY_[A-Za-z0-9_]+/g);
const BASE_DDS = new Set([...baseTokens(/[\w.-]+\.dds\b/gi)].map((s) => s.toLowerCase()));
const BASE_ATLASES = new Set(
  readFileSync(join(CIV5DB, 'IconTextureAtlases.csv'), 'utf8')
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(',')[0]!)
    .filter(Boolean)
);

// ---------- the projects ----------

interface Case {
  name: string;
  project: ModProject;
  /** Folder an asset's fileName is read from, when the project ships art. */
  assetDir?: string;
}

const cases: Case[] = [];
const folders = projectFolders();
for (const e of ALL_PROJECTS) cases.push({ name: `curated ${e.slug}`, project: e.build(), assetDir: join(folders.find((f) => f.slug === e.slug)!.dir, 'assets') });
for (const f of folders) cases.push({ name: f.name, project: loadProject(JSON.parse(readFileSync(f.file, 'utf8'))), assetDir: join(f.dir, 'assets') });
cases.push({ name: 'tests/support sampleProject', project: sampleProject().project });
// One of every component kind, as the app's "Add" creates it.
{
  const project = newProject('Every Kind', 'Wiring');
  for (const kind of COMPONENT_KINDS) {
    const c = COMPONENT_DEFS[kind].create(`Wiring ${kind}`);
    // The one field a fresh component needs before it can be exported.
    if (isNew(c, 'civilization')) c.lists = { ...c.lists, Civilization_CityNames: { added: [{ CityName: 'Wiring Town' }] } };
    project.components.push(c);
  }
  cases.push({ name: 'one of every kind (fresh)', project });
}

function png(width: number, height: number): Buffer {
  const img = new PNG({ width, height });
  for (let i = 0; i < img.data.length; i += 4) {
    const x = (i / 4) % width;
    img.data[i] = 30;
    img.data[i + 1] = 120;
    img.data[i + 2] = 200;
    // A shape on a transparent background, so a derived white symbol is not empty.
    img.data[i + 3] = x > width / 4 && x < (3 * width) / 4 ? 255 : 0;
  }
  return PNG.sync.write(img);
}

/**
 * The project with every image slot of every new item filled with its own imported image: each place of its area spec
 * (`areaAssets`: its icon where its table has one, a civilization's symbol and Dawn of Man picture) and a
 * civilization's leader's portrait.
 */
function withAllArt(project: ModProject): { project: ModProject; slots: number } {
  const p = structuredClone(project);
  let slots = 0;
  const fill = (c: ModComponent, assets: Record<string, string>, place: string, key: string) => {
    const id = `wiring-${c.id}-${key}`;
    const dom = place === 'dawnOfMan';
    p.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: dom ? 1024 : 256, height: dom ? 768 : 256 });
    assets[place] = id;
    slots++;
  };
  for (const c of p.components) {
    if (isTweak(c)) continue;
    for (const a of areaAssets(c.area, 'new')) {
      fill(c, c.assets, a.place, a.place);
      // An image drawn only for some items of the kind (a Great Work's picture, a painting's): the item made one.
      if (a.onlyWhen) c.columns = { ...c.columns, [a.onlyWhen.column]: a.onlyWhen.values[0]! };
    }
    if (isNew(c, 'civilization')) fill(c, c.ext.leader.assets, 'icon', 'leader-icon');
  }
  return { project: p, slots };
}

function reader(project: ModProject, assetDir?: string, read?: Set<string>) {
  return (assetId: string): Buffer => {
    read?.add(assetId);
    const asset = project.assets.find((a) => a.id === assetId);
    if (!asset) throw new Error(`no asset ${assetId}`);
    if (assetId.startsWith('wiring-')) return png(asset.width ?? 256, asset.height ?? 256);
    return readFileSync(join(assetDir!, asset.fileName));
  };
}

// ---------- checks ----------

const md5 = (c: string | Uint8Array) => createHash('md5').update(typeof c === 'string' ? Buffer.from(c, 'utf8') : Buffer.from(c)).digest('hex').toUpperCase();
const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** What the checks looked at, across every build (so a check that matched nothing fails). */
const tally = { builds: 0, listedFiles: 0, updateDatabase: 0, ddsNamed: 0, atlasesUsed: 0, textKeysUsed: 0, pediaTags: 0, imageSlots: 0 };

/** Checks one build; returns the .dds files the database names that were not built (a no-art export's). */
function checkBuild(result: BuildResult, opts: { art: boolean } = { art: true }): string[] {
  const byPath = new Map(result.files.map((f) => [f.path, f]));
  expect(byPath.size, 'no path is built twice').toBe(result.files.length);
  const modinfo = byPath.get(result.modinfoFileName)!.content as string;

  // <File> list = built files, less the files that are not part of the mod.
  const notListed = new Set([result.modinfoFileName, BUILD_AUDIT_FILE, GAME_TESTS_FILE]);
  const listed = [...modinfo.matchAll(/<File md5="([0-9A-F]{32})" import="([01])">([^<]+)<\/File>/g)].map((m) => ({ md5: m[1]!, imp: m[2] === '1', path: decodeXml(m[3]!) }));
  expect(listed.map((f) => f.path).sort()).toEqual(result.files.map((f) => f.path).filter((p) => !notListed.has(p)).sort());
  for (const f of listed) {
    const built = byPath.get(f.path)!;
    expect(f.md5, `${f.path} md5`).toBe(md5(built.content));
    // Art, a leader scene's description and a text icon's font are imported into the game's file system; database files are not.
    expect(f.imp, `${f.path} import flag`).toBe(/\.(dds|ggxml)$|^Art\/FC_[0-9A-F]{8}_LeaderScene_.*\.xml$/i.test(f.path));
    expect(built.importIntoVFS, `${f.path} importIntoVFS`).toBe(f.imp);
  }

  // UpdateDatabase = every database file (.xml/.sql outside the art), in build order.
  const updates = [...modinfo.matchAll(/<UpdateDatabase>([^<]+)<\/UpdateDatabase>/g)].map((m) => decodeXml(m[1]!));
  const dbFiles = result.files.filter((f) => /\.(xml|sql)$/i.test(f.path) && !f.path.startsWith('Art/'));
  expect(updates).toEqual(dbFiles.map((f) => f.path));
  for (const f of result.files) expect(f.updateDatabase, `${f.path} updateDatabase`).toBe(updates.includes(f.path));

  // What the database files point at.
  const text = dbFiles.map((f) => f.content as string).join('\n');
  // A leader scene's own description names its picture, and a text icon's font its texture; the database names the font bare.
  const scenes = result.files.filter((f) => /^Art\/.*\.(xml|ggxml)$/i.test(f.path)).map((f) => f.content as string).join('\n');
  const named = `${text}\n${scenes}`.toLowerCase();
  for (const f of result.files.filter((f) => /\.ggxml$/i.test(f.path))) expect(named, `built ${f.path} is referenced`).toContain(f.path.slice(4, -6).toLowerCase());
  const builtDds = new Set(result.files.filter((f) => /^Art\/.*\.dds$/i.test(f.path)).map((f) => f.path.slice(4).toLowerCase()));
  const missingDds = [...new Set([...`${text}\n${scenes}`.matchAll(/[\w.-]+\.dds\b/gi)].map((m) => m[0]))].filter((n) => !builtDds.has(n.toLowerCase()) && !BASE_DDS.has(n.toLowerCase()));
  if (opts.art) expect(missingDds, 'DDS named in the database but not built').toEqual([]);
  // Every built DDS is named by an atlas row (else it is dead weight).
  for (const dds of builtDds) expect(named, `built ${dds} is referenced`).toContain(dds);

  const modAtlases = new Set<string>();
  for (const m of text.matchAll(/<Atlas>([^<]+)<\/Atlas>/g)) modAtlases.add(m[1]!);
  for (const m of text.matchAll(/INSERT INTO IconTextureAtlases\s*\(([^)]*)\)\s*VALUES\s*\('([^']+)'/g)) modAtlases.add(m[2]!);
  const usedAtlases = new Set<string>();
  for (const m of text.matchAll(/<(\w*Atlas\w*)>([^<]+)<\/\1>/g)) if (m[1] !== 'Atlas') usedAtlases.add(m[2]!);
  for (const m of text.matchAll(/\b(\w*Atlas\w*)\s*=\s*'([^']+)'/g)) usedAtlases.add(m[2]!);
  const unknownAtlases = [...usedAtlases].filter((a) => !modAtlases.has(a) && !BASE_ATLASES.has(a));
  expect(unknownAtlases, 'atlases used but not registered').toEqual([]);

  // Defined in English: the other languages' tables write every text again, so a key only they held would
  // not count.
  const english = text.replace(/<(Language_(?!en_US\b)\w+)>[\s\S]*?<\/\1>/g, '');
  const defined = new Set<string>();
  for (const m of english.matchAll(/<Row Tag="(TXT_KEY_[^"]+)"/g)) defined.add(m[1]!);
  for (const m of english.matchAll(/<Replace Tag="(TXT_KEY_[^"]+)"/g)) defined.add(m[1]!);
  for (const m of text.matchAll(/INTO Language_en_US\s*\([^)]*\)\s*VALUES\s*\('(TXT_KEY_[^']+)'/g)) defined.add(m[1]!);
  // A CivilopediaTag is a prefix, not a key: the Civilopedia reads <tag>_HEADING_n,
  // <tag>_TEXT_n (and a leader's <tag>_NAME...). It is defined when such keys are.
  const pediaTags = new Set<string>();
  for (const m of text.matchAll(/<CivilopediaTag>([^<]+)<\/CivilopediaTag>/g)) pediaTags.add(m[1]!);
  for (const m of text.matchAll(/\bCivilopediaTag\s*=\s*'([^']+)'/g)) pediaTags.add(m[1]!);
  for (const tag of pediaTags) {
    if (BASE_TEXT_KEYS.has(tag)) continue;
    expect([...defined].some((k) => k.startsWith(`${tag}_`)), `Civilopedia tag ${tag} has keys`).toBe(true);
  }
  const used = new Set([...text.matchAll(/\bTXT_KEY_[A-Za-z0-9_]+/g)].map((m) => m[0]));
  tally.builds++;
  tally.listedFiles += listed.length;
  tally.updateDatabase += updates.length;
  tally.ddsNamed += new Set([...text.matchAll(/[\w.-]+\.dds\b/gi)].map((m) => m[0])).size;
  tally.atlasesUsed += usedAtlases.size;
  tally.textKeysUsed += used.size;
  tally.pediaTags += pediaTags.size;
  const undefinedKeys = [...used].filter((k) => !defined.has(k) && !BASE_TEXT_KEYS.has(k) && !pediaTags.has(k));
  expect(undefinedKeys, 'text keys used but never defined').toEqual([]);
  return missingDds;
}

describe('B: built files, the .modinfo and what the database points at', () => {
  it('walks every example', () => {
    expect(cases.length).toBe(ALL_PROJECTS.length + folders.length + 2);
    expect(BASE_TEXT_KEYS.size).toBeGreaterThan(1000);
    expect(BASE_ATLASES.size).toBeGreaterThan(20);
  });

  for (const c of cases) {
    describe(c.name, () => {
      it("its assets and the files in its assets folder are the same set", () => {
        const listed = c.project.assets.map((a) => a.fileName).sort();
        const onDisk = c.assetDir && existsSync(c.assetDir) ? readdirSync(c.assetDir).sort() : [];
        expect(onDisk).toEqual(listed);
      });
      it('as committed (art converted)', () => {
        checkBuild(buildMod(c.project, reader(c.project, c.assetDir)));
      });
      it('as committed, no-art quick export: the art it points at is reported missing, then carried over', () => {
        const read = reader(c.project, c.assetDir);
        const full = buildMod(c.project, read);
        const missing = checkBuild(buildMod(c.project, read, { includeArt: false }), { art: false });
        // Exactly the art a full export converts is what the quick one lacks (a text icon is built either way).
        const fullArt = full.files.filter((f) => /^Art\/.*\.dds$/i.test(f.path) && !/^Art\/FC_[0-9A-F]{8}_Font_/.test(f.path)).map((f) => f.path.slice(4));
        expect(missing.sort()).toEqual([...fullArt].sort());
        const quick = buildMod(c.project, read, { includeArt: false });
        if (missing.length > 0) expect(quick.warnings.map((w) => w.message).join('\n')).toMatch(/do not exist|does not exist/);
        // With the full export's art at the target, the quick export carries it all over.
        const previous = new Map(full.files.map((f) => [f.path, f.content as Uint8Array]));
        checkBuild(buildMod(c.project, read, { includeArt: false, readExistingArt: (_d, p) => previous.get(p) ?? null }));
      });
      it('with every image slot filled', () => {
        const { project, slots } = withAllArt(c.project);
        tally.imageSlots += slots;
        const read = new Set<string>();
        const result = buildMod(project, reader(project, c.assetDir, read));
        checkBuild(result);
        // Every image slot a component has is drawn into the mod.
        const unused = project.assets.filter((a) => a.id.startsWith('wiring-') && !read.has(a.id)).map((a) => a.id);
        expect(unused, 'image slots the build never reads').toEqual([]);
        if (slots > 0) expect(result.files.some((f) => f.path.startsWith('Art/'))).toBe(true);
      });
    });
  }

  it('every check matched something (counts across all builds)', () => {
    for (const [k, v] of Object.entries(tally)) expect(v, k).toBeGreaterThan(0);
  });
});
