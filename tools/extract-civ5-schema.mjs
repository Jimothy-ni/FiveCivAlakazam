#!/usr/bin/env node
/**
 * Extract the game's gameplay-database schema (column types, defaults, keys)
 * from an installed Civilization V into tests/fixtures/civ5-schema.json, for
 * the database-state baselines (tests/support/civ5dbState.ts): the all-DLC
 * export in docs/reference/civ5db has every row but no column types or
 * defaults, and a column a mod leaves out gets its default in the game.
 *
 *   node tools/extract-civ5-schema.mjs "<Civ V folder>/Assets"
 *   node tools/extract-civ5-schema.mjs "<Civ V folder>/Assets" --check   (fails if the fixture is out of date)
 *
 * Reads every <Table name="…"> in the game's GameData XML (base game,
 * DLC/Expansion, DLC/Expansion2 and the other DLC; scenarios left out), the later
 * one winning in the order the game loads them (tools/civ5-files.mjs), plus the text tables from SQL/Civ5LocalizationDatabaseSchema.sql.
 * Only the facts are kept: per table, each column's name, type, default and
 * key flags. Read-only on the game folder.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gamePath, loadRank, notScenario, xmlFiles } from './civ5-files.mjs';

const assets = process.argv[2];
if (!assets || assets.startsWith('--')) {
  console.error('usage: node tools/extract-civ5-schema.mjs "<Civ V folder>/Assets"');
  process.exit(1);
}
const out = join(import.meta.dirname, '../tests/fixtures/civ5-schema.json');

const attr = (text, name) => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(text);
  return m ? m[1] : undefined;
};

const tables = new Map();
const files = xmlFiles(assets).filter(notScenario).sort((a, b) => loadRank(gamePath(assets, a)) - loadRank(gamePath(assets, b)) || (a < b ? -1 : 1));
for (const file of files) {
  const text = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const m of text.matchAll(/<Table\s+name="([^"]+)"\s*>([\s\S]*?)<\/Table>/g)) {
    const columns = [...m[2].matchAll(/<Column\b([^>]*)\/?>/g)].map(([, a]) => {
      const col = { name: attr(a, 'name'), type: attr(a, 'type') };
      const def = attr(a, 'default');
      if (def !== undefined) col.default = def;
      if (attr(a, 'primarykey') === 'true') col.primaryKey = true;
      if (attr(a, 'autoincrement') === 'true') col.autoIncrement = true;
      if (attr(a, 'unique') === 'true') col.unique = true;
      if (attr(a, 'notnull') === 'true') col.notNull = true;
      return col;
    });
    tables.set(m[1], { from: gamePath(assets, file), columns });
  }
}

const loc = readFileSync(join(assets, 'SQL/Civ5LocalizationDatabaseSchema.sql'), 'utf8');
for (const m of loc.matchAll(/CREATE TABLE (Language_\w+)\(/g)) {
  tables.set(m[1], {
    from: 'SQL/Civ5LocalizationDatabaseSchema.sql',
    columns: [
      { name: 'ID', type: 'integer', primaryKey: true, autoIncrement: true },
      { name: 'Tag', type: 'text', unique: true, notNull: true },
      { name: 'Text', type: 'text', notNull: true },
      { name: 'Gender', type: 'text' },
      { name: 'Plurality', type: 'text' },
    ],
  });
}
if (!/CREATE TABLE Language_en_US\("ID" INTEGER PRIMARY KEY AUTOINCREMENT,\s*"Tag" TEXT UNIQUE NOT NULL,\s*"Text" TEXT NOT NULL,\s*"Gender" TEXT,\s*"Plurality" TEXT\);/.test(loc)) {
  throw new Error('Language_en_US schema is not the one this tool writes: check SQL/Civ5LocalizationDatabaseSchema.sql');
}

// The sound tables are the game's program's own (made by SQL/Civ5EngineDatabaseSchema.sql, no GameData XML): a mod's
// sound rows are written to them, and the all-DLC export lists fewer of their columns than the program makes
// (Audio_2DSounds' TaperSoundtrackVolume and Priority).
const engine = readFileSync(join(assets, 'SQL/Civ5EngineDatabaseSchema.sql'), 'utf8');
for (const m of engine.matchAll(/CREATE TABLE (Audio_\w+)\(([\s\S]*?)\);/g)) {
  const keyCols = [...m[2].matchAll(/PRIMARY KEY\(([^)]*)\)/g)].flatMap(([, k]) => k.split(',').map((x) => x.trim().replace(/'/g, '')));
  const columns = [];
  for (const part of m[2].split(/,\s*(?=')/)) {
    const c = /^\s*'(\w+)'\s+(TEXT|INTEGER|REAL)([\s\S]*)$/i.exec(part);
    if (!c) continue;
    const rest = c[3].split(/,\s*(?:FOREIGN|PRIMARY KEY\()/i)[0];
    const col = { name: c[1], type: c[2].toUpperCase() === 'REAL' ? 'float' : c[2].toLowerCase() };
    const def = /DEFAULT\s+('[^']*'|[-\d.]+|NULL)/i.exec(rest);
    if (def && def[1].toUpperCase() !== 'NULL') col.default = def[1].replace(/^'|'$/g, '');
    if (/PRIMARY KEY/i.test(rest) || (keyCols.length === 1 && keyCols[0] === c[1])) col.primaryKey = true;
    if (/NOT NULL/i.test(rest)) col.notNull = true;
    columns.push(col);
  }
  if (columns.length === 0) throw new Error(`${m[1]}: no columns read from SQL/Civ5EngineDatabaseSchema.sql`);
  tables.set(m[1], { from: 'SQL/Civ5EngineDatabaseSchema.sql', columns, ...(keyCols.length > 1 ? { primaryKey: keyCols } : {}) });
}

const sorted = Object.fromEntries([...tables].sort(([a], [b]) => (a < b ? -1 : 1)));
const text = JSON.stringify(
  { about: 'Civilization V gameplay-database schema (column types, defaults, keys), extracted by tools/extract-civ5-schema.mjs from the installed game (all DLC). Do not edit by hand.', tables: sorted },
  null,
  0
) + '\n';
if (process.argv.includes('--check')) {
  const existing = existsSync(out) ? readFileSync(out, 'utf8') : '';
  if (existing !== text) {
    console.error(`${relative(process.cwd(), out)} is out of date; run the tool again.`);
    process.exit(1);
  }
  console.log(`${relative(process.cwd(), out)} is up to date (${Object.keys(sorted).length} tables).`);
} else {
  writeFileSync(out, text);
  console.log(`${Object.keys(sorted).length} tables -> ${relative(process.cwd(), out)}`);
}
