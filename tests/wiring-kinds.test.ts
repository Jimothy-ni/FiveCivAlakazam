/**
 * Every kind in the Add menu is wired end to end: a factory, a validator, a
 * generator, an explain entry (the preview's summary of what it does), a
 * catalogue method, and a starter that generates files the real game database
 * accepts. The editor half (each kind renders an editor) is walked in
 * tests/wiring-editors.test.tsx.
 *
 * The dry run loads every table of the all-DLC database export
 * (docs/reference/civ5db) into SQLite, then applies the starter's generated
 * files in load order: its SQL as written, its GameData XML as the inserts the
 * game makes of it. Any statement the game would reject (an unknown table or
 * column, a reused Type, a malformed statement) fails the run.
 */
import { describe, it, expect } from 'vitest';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { civilizationStarter } from './support/starter';
import { newProject, newWonder } from '../src/core/factory';
import { otherModListItem, withOtherModRule } from './support/otherMod';
import { generateMod } from '../src/core/generate';
import { analyzeProject } from '../src/core/analyze';
import { METHOD_CATALOG } from '../src/core/methodCatalog';
import { ADD_ENTRIES } from '../src/renderer/src/editors/registry';
import type { ModComponent, ModProject } from '../src/core/types';
import { mintedTypes, normalizeTypePrefix } from '../src/core/ids';
import { exportTables, realDb } from './support/civ5dbReal';
import { kindOf } from '../src/core/types';

const ALL_TABLES = new Set(exportTables(/./));

/** The inserts the game makes of a GameData XML file (rows only: the generator writes no updates or deletes). */
function xmlToSql(xml: string): string {
  const out: string[] = [];
  const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const body = xml.replace(/<!--[\s\S]*?-->/g, '');
  for (const table of body.matchAll(/<([A-Za-z_0-9]+)>\s*((?:<Row[\s\S]*?<\/Row>\s*)+)<\/\1>/g)) {
    const name = table[1]!;
    for (const row of table[2]!.matchAll(/<Row(?:\s+Tag="([^"]*)")?>([\s\S]*?)<\/Row>/g)) {
      const cols: [string, string][] = [];
      if (row[1] !== undefined) cols.push(['Tag', unescape(row[1])]);
      for (const cell of row[2]!.matchAll(/<([A-Za-z_0-9]+)>([\s\S]*?)<\/\1>/g)) cols.push([cell[1]!, unescape(cell[2]!)]);
      out.push(`INSERT INTO "${name}" (${cols.map(([c]) => `"${c}"`).join(', ')}) VALUES (${cols.map(([, v]) => `'${v.replace(/'/g, "''")}'`).join(', ')});`);
    }
  }
  return out.join('\n');
}

/** The starter projects of every Add-menu entry: each kind's factory, plus the civilization starter and the wonder. */
function starters(): { name: string; project: ModProject }[] {
  const out: { name: string; project: ModProject }[] = [];
  const one = (name: string, components: ModComponent[]) => {
    const project = newProject(`Starter ${name}`, 'Tests');
    project.components.push(...components);
    out.push({ name, project });
  };
  // Rows of another mod's list need a mod read: its starter holds one, as a person's project would.
  for (const entry of ADD_ENTRIES) {
    if (entry.kind !== 'otherModList') {
      one(entry.kind, [entry.create()]);
      continue;
    }
    const project = withOtherModRule(newProject('Starter otherModList', 'Tests'));
    project.components.push(otherModListItem());
    out.push({ name: entry.kind, project });
  }
  one('civilization starter', civilizationStarter('Starter Civ'));
  one('wonder', [newWonder('Starter Wonder')]);
  return out;
}

describe('every kind in the Add menu is wired end to end', () => {
  it('the Add menu lists every registered kind, each with a factory, validator and generator', () => {
    expect(ADD_ENTRIES.map((e) => e.kind).sort()).toEqual([...COMPONENT_KINDS].sort());
    for (const kind of COMPONENT_KINDS) {
      const def = COMPONENT_DEFS[kind];
      expect(typeof def.create, kind).toBe('function');
      expect(typeof def.validate, kind).toBe('function');
      expect(typeof def.generate, kind).toBe('function');
      expect(kindOf(def.create()), kind).toBe(kind);
      expect(def.label.trim(), kind).not.toBe('');
    }
  });

  it('every kind has a catalogue method', () => {
    for (const kind of COMPONENT_KINDS) {
      expect(METHOD_CATALOG.some((m) => m.componentKinds.includes(kind)), kind).toBe(true);
    }
  });

  for (const { name, project } of starters()) {
    it(`${name}: generates files, explains every component, and the real database accepts them`, () => {
      const analysis = analyzeProject(project);
      const generated = generateMod(project);
      // Every component has an explain entry with words in it.
      for (const c of project.components) {
        const entries = generated.explain.filter((e) => e.componentId === c.id);
        expect(entries.length, `${kindOf(c)} explain entry`).toBeGreaterThan(0);
        for (const e of entries) expect(JSON.stringify(e).length).toBeGreaterThan(20);
        expect(analysis.groups.components.some((g) => g.id === c.id), `${kindOf(c)} preview group`).toBe(true);
      }
      // (A change with nothing set yet writes no file.)
      expect(generated.files.length + generated.warnings.filter((w) => w.code === 'empty-change').length).toBeGreaterThan(0);
      // Apply every gameplay file in load order; text files (Language_*) only need their table to exist.
      const db = realDb(/./);
      try {
        for (const f of generated.files) {
          const sql = f.path.endsWith('.sql') ? f.content : f.path.endsWith('.xml') ? xmlToSql(f.content) : '';
          if (!sql.trim()) continue;
          // A list another mod makes is made empty first by the file itself when that mod may be missing.
          const made = new Set([...sql.matchAll(/CREATE TABLE IF NOT EXISTS "?([A-Za-z_0-9]+)"?/g)].map((m) => m[1]!));
          for (const table of sql.matchAll(/INSERT (?:OR \w+ )?INTO "?([A-Za-z_0-9]+)"?/g)) {
            if (!table[1]!.startsWith('Language_')) expect(ALL_TABLES.has(table[1]!) || made.has(table[1]!), `${f.path}: table ${table[1]}`).toBe(true);
          }
          const runnable = sql
            .split('\n')
            .filter((l) => !/INSERT (?:OR \w+ )?INTO "?Language_/.test(l))
            .join('\n');
          expect(() => db.exec(runnable), f.path).not.toThrow();
        }
        // Every Type the starter adds is now a row of its table (a tweak adds none).
        for (const c of project.components) {
          for (const m of mintedTypes(c, normalizeTypePrefix(project.properties.typePrefix))) {
            if (!m.table || !ALL_TABLES.has(m.table)) continue;
            const n = (db.prepare(`SELECT COUNT(*) AS n FROM "${m.table}" WHERE Type = ?`).get(m.type) as { n: number }).n;
            expect(n, `${m.type} in ${m.table}`).toBe(1);
          }
        }
      } finally {
        db.close();
      }
    });
  }
});
