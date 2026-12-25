#!/usr/bin/env node
/**
 * Which of the game's packages defines each gameplay Type that the base game does not: read from an installed Civilization V's XML and written to docs/reference/civ5db/PackageTypes.tsv,
 * which tools/generate-civ5db.mjs reads. The all-DLC database export says which package a civilization belongs to
 * (Civilizations.PackageID) but not which packages define a unit, building, promotion or religion; the game's files do.
 *
 *   node tools/extract-civ5-packages.mjs "<Civ V folder>/Assets"
 *   node tools/extract-civ5-packages.mjs "<Civ V folder>/Assets" --check   (fails if the file is out of date)
 *   node tools/extract-civ5-packages.mjs --check-if-installed               (npm run check:civ5db: finds the game, skips without it)
 *
 * A Type is "defined" by a file when it holds a <Type>…</Type> element (a row, a replace or an insert; deletes and
 * updates name Types in attributes, which are not read). Where it is read:
 * - the base game: Assets/Gameplay/XML (and the patch folder DLC/Shared/Gameplay);
 * - a package: Assets/DLC/<folder>/Gameplay/XML, where a pack's copy inside an expansion
 *   (DLC/Expansion2/DLC/DLC_01/…) counts for the pack, not the expansion: it loads only with the pack.
 * Scenarios are left out (their Types exist only in a scenario). Text files hold no <Type>. Read-only on the game folder.
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { installedAssets, notScenario, xmlFiles } from './civ5-files.mjs';

/** The game's Assets folder: the first argument; with --check-if-installed and none given, the installed game's (none: the check is skipped). */
function findAssets() {
  const given = process.argv[2];
  if (given && !given.startsWith('--')) return given;
  return process.argv.includes('--check-if-installed') ? installedAssets() : undefined;
}
const assets = findAssets();
if (!assets) {
  if (process.argv.includes('--check-if-installed')) {
    console.log('PackageTypes.tsv not checked: no Civilization V found (set CIV5_ASSETS to its Assets folder).');
    process.exit(0);
  }
  console.error('usage: node tools/extract-civ5-packages.mjs "<Civ V folder>/Assets" [--check]   (or --check-if-installed)');
  process.exit(1);
}
const OUT = join(import.meta.dirname, '..', 'docs/reference/civ5db/PackageTypes.tsv');

/** Package folders, by the words the generated catalogues use (tools/generate-civ5db.mjs PACKAGE_LABELS). */
const FOLDERS = {
  Expansion: 'Gods & Kings expansion',
  Expansion2: 'Brave New World expansion',
  DLC_01: 'Mongolia DLC',
  DLC_02: 'Spain & Inca DLC',
  DLC_03: 'Polynesia DLC',
  DLC_04: 'Denmark DLC',
  DLC_05: 'Korea DLC',
  DLC_06: 'Wonders of the Ancient World DLC',
  DLC_Deluxe: 'Babylon DLC',
};

const typesIn = (file) => [...readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').matchAll(/<Type>\s*([A-Z0-9_]+)\s*<\/Type>/g)].map((m) => m[1]);

const gameplay = join(assets, 'Gameplay', 'XML');
if (!existsSync(gameplay)) {
  console.error(`No ${gameplay}: give the game's Assets folder.`);
  process.exit(1);
}
const base = new Set();
for (const dir of [join(assets, 'Gameplay'), join(assets, 'DLC', 'Shared', 'Gameplay')]) {
  if (existsSync(dir)) for (const f of xmlFiles(dir).filter(notScenario)) for (const t of typesIn(f)) base.add(t);
}

/** A package's load priority, from its .Civ5Pkg (Gods & Kings 100, Brave New World 200; none is 0). */
function priorityOf(top) {
  const dir = join(assets, 'DLC', top);
  const pkg = readdirSync(dir).find((n) => n.toLowerCase().endsWith('.civ5pkg'));
  const m = pkg ? /<Priority>\s*(\d+)\s*<\/Priority>/.exec(readFileSync(join(dir, pkg), 'utf8')) : null;
  return m ? Number(m[1]) : 0;
}

/** Every package Gameplay file (not scenarios): its package folder, the top folder and that folder's priority. */
const files = xmlFiles(join(assets, 'DLC'))
  .filter(notScenario)
  .map((f) => ({ f, parts: relative(join(assets, 'DLC'), f).split(sep) }))
  .filter(({ parts }) => parts.includes('Gameplay'))
  .map(({ f, parts }) => ({
    f,
    // The deepest package folder on the path: a pack's copy inside an expansion is the pack's.
    folder: [...parts].reverse().find((p) => p in FOLDERS),
    top: parts[0],
    nested: parts[1] === 'DLC',
    name: basename(f).toLowerCase(),
  }))
  .filter((x) => x.folder);
const priority = new Map([...new Set(files.map((x) => x.top))].map((t) => [t, priorityOf(t)]));

/**
 * A package's file is shadowed by a file of the same name in a package of higher priority: the game loads only the
 * higher one when both are installed (G&K's CIV5MinorCivilizations.xml under Brave New World's). A Type the shadowed
 * file defines and the higher package does not define anywhere exists only without the higher package (Jakarta, Lisbon, Marrakech: Gods & Kings without
 * Brave New World); it is left out, and so is any Type the all-DLC database (docs/reference/civ5db) does not have.
 */
const shadowOf = (x) =>
  x.nested ? undefined : files.find((y) => !y.nested && y.name === x.name && y.top !== x.top && priority.get(y.top) > priority.get(x.top));
const typesOf = new Map(files.map((x) => [x.f, new Set(typesIn(x.f))]));
const topTypesCache = new Map();
/** Every Type a top package folder's own files define (not its copies of packs). */
const topTypes = (top) => {
  if (!topTypesCache.has(top)) topTypesCache.set(top, new Set(files.filter((x) => x.top === top && !x.nested).flatMap((x) => [...typesOf.get(x.f)])));
  return topTypesCache.get(top);
};

/** Every Type a table of the all-DLC database export has (its Type column). */
const dbTypes = new Set();
const dbDir = join(import.meta.dirname, '..', 'docs/reference/civ5db');
for (const csv of readdirSync(dbDir).filter((n) => n.endsWith('.csv'))) {
  const lines = readFileSync(join(dbDir, csv), 'utf8').split(/\r?\n/);
  const col = lines[0].replace(/^\uFEFF/, '').split(',').map((c) => c.replace(/"/g, '').trim()).indexOf('Type');
  if (col < 0) continue;
  for (const l of lines.slice(1)) {
    const t = l.split(',')[col]?.replace(/"/g, '').trim();
    if (t) dbTypes.add(t);
  }
}

/** Type → the packages that define it. */
const byType = new Map();
const left = { shadowed: new Set(), notInDb: new Set() };
for (const x of files) {
  const shadow = shadowOf(x);
  for (const t of typesOf.get(x.f)) {
    if (base.has(t)) continue;
    // Left out only when the higher package does not define it anywhere: then it exists only without that package.
    if (shadow && !topTypes(shadow.top).has(t)) {
      left.shadowed.add(t);
      continue;
    }
    (byType.get(t) ?? byType.set(t, new Set()).get(t)).add(FOLDERS[x.folder]);
  }
}
for (const t of [...byType.keys()]) {
  if (!dbTypes.has(t)) {
    left.notInDb.add(t);
    byType.delete(t);
  }
}

// A package file deleting a Type another package defines would make "either package" wrong: none does today (a file
// that deletes a row and writes it again, as Brave New World does Ethiopia's colours, keeps it).
for (const x of files) {
  for (const m of readFileSync(x.f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').matchAll(/<Delete\s+Type="([A-Z0-9_]+)"/g)) {
    if (byType.has(m[1]) && !typesOf.get(x.f).has(m[1])) throw new Error(`${relative(assets, x.f)} deletes ${m[1]}, which the list says a package defines: work out who has it.`);
  }
}

const plain = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const out =
  '# Gameplay Types the base game does not define, and the packages that do (tools/extract-civ5-packages.mjs). Do not edit by hand.\n' +
  [...byType.entries()]
    .sort(([a], [b]) => plain(a, b))
    .map(([t, pkgs]) => `${t}\t${[...pkgs].sort(plain).join('|')}`)
    .join('\n') +
  '\n';
const said = `${byType.size} Types; left out: ${left.shadowed.size} only in a file a higher package replaces (${[...left.shadowed].sort(plain).join(", ")}), ${left.notInDb.size} not in the all-DLC database.`;

if (process.argv.includes('--check') || process.argv.includes('--check-if-installed')) {
  const now = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (now !== out) {
    console.error(`${OUT} is out of date: run without --check.`);
    process.exit(1);
  }
  console.log(`up to date: ${said}`);
} else {
  writeFileSync(OUT, out);
  console.log(`Wrote ${OUT}: ${said}`);
}
