#!/usr/bin/env node
/**
 * Extract every English text key of an installed Civilization V into
 * src/core/schema/gameTextKeys.generated.ts (encoding, rendering and size
 * budget: tools/game-text-keys.mjs). The all-DLC export in
 * docs/reference/civ5db has no text tables, so the game's own keys are read
 * from its text XML instead.
 *
 *   node tools/extract-civ5-text-keys.mjs "<Civ V folder>/Assets"
 *   node tools/extract-civ5-text-keys.mjs "<Civ V folder>/Assets" --check   (fails if the file is out of date)
 *
 * Reads every <Language_en_US> block in any XML under Assets (base game
 * Gameplay/XML/NewText, DLC/Expansion (Gods and Kings), DLC/Expansion2 (Brave
 * New World), every other DLC and its Gods and Kings copy, and DLC/Shared),
 * scenarios included: the set is every key a mod's insert could clash with. A
 * text block holds only <Row Tag="…"> (and, commented out, <Delete Tag>); any
 * other operation stops the tool, so a game update that adds one is noticed.
 * Read-only on the game folder.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { xmlFiles } from './civ5-files.mjs';
import { GAME_TEXT_KEYS_FILE, checkGameTextKeysBudget, renderGameTextKeys } from './game-text-keys.mjs';

const assets = process.argv[2];
if (!assets || assets.startsWith('--')) {
  console.error('usage: node tools/extract-civ5-text-keys.mjs "<Civ V folder>/Assets" [--check]');
  process.exit(1);
}
const out = join(import.meta.dirname, '..', GAME_TEXT_KEYS_FILE);

/** The package a text file belongs to, named for the header. */
function packageOf(rel) {
  const pkg = rel.slice(0, rel.indexOf('/Gameplay/'));
  if (pkg === '') return 'base game (Gameplay)';
  if (pkg === 'DLC/Expansion') return 'Gods and Kings (DLC/Expansion)';
  if (pkg === 'DLC/Expansion2') return 'Brave New World (DLC/Expansion2)';
  return pkg;
}

const keys = new Set();
const perPackage = new Map();
let blocks = 0;
for (const file of xmlFiles(assets).sort()) {
  const rel = relative(assets, file).replace(/\\/g, '/');
  const text = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of text.matchAll(/<Language_en_US\s*>([\s\S]*?)<\/Language_en_US>/gi)) {
    blocks++;
    if (!rel.includes('/Gameplay/') && !rel.startsWith('Gameplay/')) throw new Error(`${rel}: English text outside a Gameplay folder`);
    const pkg = packageOf(rel.startsWith('Gameplay/') ? `/${rel}` : rel);
    const own = perPackage.get(pkg) ?? new Set();
    perPackage.set(pkg, own);
    for (const r of m[1].matchAll(/<Row\s+Tag="([^"]*)"\s*>/g)) {
      keys.add(r[1]);
      own.add(r[1]);
    }
    const rest = m[1].replace(/<Row\s+Tag="[^"]*"\s*>[\s\S]*?<\/Row>/g, '').trim();
    if (rest) throw new Error(`${rel}: <Language_en_US> holds something other than <Row Tag="…">: ${rest.slice(0, 120)}`);
  }
}
if (keys.size < 20000) throw new Error(`only ${keys.size} English text keys in ${blocks} blocks: is ${assets} the game's Assets folder?`);

const sources = [...perPackage].map(([name, set]) => [name, set.size]).sort(([a], [b]) => (a < b ? -1 : 1));
const text = renderGameTextKeys([...keys], sources);
const problems = checkGameTextKeysBudget(text);
for (const p of problems) console.error(p);
if (problems.length) process.exit(1);

if (process.argv.includes('--check')) {
  let existing = '';
  try {
    existing = readFileSync(out, 'utf8');
  } catch {
    /* missing counts as out of date */
  }
  if (existing !== text) {
    console.error(`${GAME_TEXT_KEYS_FILE} is out of date; run: node tools/extract-civ5-text-keys.mjs "<Civ V folder>/Assets"`);
    process.exit(1);
  }
  console.log(`${GAME_TEXT_KEYS_FILE} is up to date (${keys.size} keys, ${Buffer.byteLength(text)} bytes).`);
} else {
  writeFileSync(out, text);
  console.log(`${keys.size} keys from ${blocks} text blocks -> ${GAME_TEXT_KEYS_FILE} (${Buffer.byteLength(text)} bytes)`);
}
