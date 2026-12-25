#!/usr/bin/env node
/**
 * Who reads each global rule (a row of the Defines table): read from the released Brave New World game code and the
 * installed game, and written to src/core/schema/defineReaders.generated.ts, which the Game rules page reads to say
 * plainly when changing a rule does nothing.
 *
 *   node tools/define-readers.mjs                       (writes the file)
 *   node tools/define-readers.mjs --check               (fails if the file is out of date, or if the sources are absent)
 *   node tools/define-readers.mjs --check --skip-if-absent   (or DEFINE_READERS_SKIP=1: skips without the sources)
 *   node tools/define-readers.mjs --dll-source <CvGameCoreDLL_Expansion2 folder> --assets "<Civ V folder>/Assets"
 *
 * Without a flag the game code is found at $CIV5_DLL_SOURCE, and the game at $CIV5_ASSETS or in a Steam library. When either is absent the tool says so and
 * stops without writing, so the committed file stays as it is: exit 0 when writing, exit 1 for --check (npm run
 * check:civ5db runs it) unless the skip is asked for.
 *
 * Each rule gets one reader:
 * - dll: the game code (with comments removed) reads it: its name in quotes outside CvGlobals, or the CvGlobals getter
 *   that returns it called from another file. A reader is not proof of an effect (a value can be multiplied by zero);
 *   the words of such rules are checked by hand in src/core/schema/defineWords.ts. A rule whose reading comes to nothing
 *   is found here where the code shows it (DEFINES_READ_FOR_NOTHING): only a function that nothing calls reads it, or it
 *   is kept in a member that nothing reads. tests/rule-words.test.tsx asks that each is worded as having no effect. What
 *   only a reader sees (a function that is called but never gets that far) is `noEffect` in the hand words, with the lines.
 * - fixed: CvDllDatabaseUtility.cpp writes the game's own number over it (INSERT OR REPLACE) after the database loads.
 * - unused: CvGlobals loads it, and no code calls its getter or names it.
 * - mapScript / screen: only Lua reads it (GameDefines.NAME, or the name in quotes): mapScript when a file outside the
 *   UI folders reads it (the map scripts), screen when only UI files do.
 * - shippedDll: not in the released code, but the installed CvGameCore_Expansion2.dll reads it (a later patch).
 * - program: only the game's program (CivilizationV.exe) holds the name.
 * - none: nothing above holds the name.
 * The installed DLL is newer than the released code, so each rule is looked for there too (tools/shipped-dll.mjs): one the
 * code only loads must have no reading in it, or it is shippedDll; one the code reads that has none is read for nothing
 * (the compiler took out a reading that can never happen).
 * Read-only on the game folders.
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installedAssets } from './civ5-files.mjs';
import { definesReadByDll } from './shipped-dll.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/core/schema/defineReaders.generated.ts');
const DEFINES = join(ROOT, 'docs/reference/civ5db/Defines.csv');

const arg = (flag) => {
  const i = process.argv.indexOf(flag);
  return i > 0 ? process.argv[i + 1] : undefined;
};

function findDllSource() {
  const given = arg('--dll-source') ?? process.env.CIV5_DLL_SOURCE;
  // Either the source's own folder or the CvGameCoreDLL_Expansion2 folder in it.
  if (given) return existsSync(join(given, 'CvGameCoreDLL_Expansion2', 'CvGlobals.cpp')) ? join(given, 'CvGameCoreDLL_Expansion2') : given;
  return undefined;
}

function findAssets() {
  return arg('--assets') ?? installedAssets();
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Comments removed, line count kept (so a line number still points at the file). */
function stripC(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => '\n'.repeat(m.split('\n').length - 1)).replace(/\/\/[^\n]*/g, '');
}
const stripLua = (text) => text.replace(/--\[\[[\s\S]*?\]\]/g, (m) => '\n'.repeat(m.split('\n').length - 1)).replace(/--[^\n]*/g, '');

/** The printable runs of four or more characters in a binary file, as the `strings` tool lists them. */
function binaryStrings(path) {
  const out = new Set();
  if (!existsSync(path)) return undefined;
  const bytes = readFileSync(path);
  let start = -1;
  for (let i = 0; i <= bytes.length; i++) {
    const printable = i < bytes.length && bytes[i] >= 0x20 && bytes[i] <= 0x7e;
    if (printable && start < 0) start = i;
    if (!printable && start >= 0) {
      if (i - start >= 4) out.add(bytes.toString('latin1', start, i));
      start = -1;
    }
  }
  return out;
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const posix = (p) => p.split(sep).join('/');

function classify(dllSource, assets) {
  const names = readFileSync(DEFINES, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(',')[0]);
  const src = new Map();
  for (const p of walk(dllSource)) {
    if (/\.(cpp|h|inl)$/.test(p)) src.set(posix(relative(dllSource, p)), stripC(readFileSync(p, 'latin1')));
  }
  const globalsCpp = src.get('CvGlobals.cpp');
  const globalsH = src.get('CvGlobals.h');
  const dbUtility = src.get('CvDllDatabaseUtility.cpp');
  if (!globalsCpp || !globalsH || !dbUtility) throw new Error(`${dllSource} lacks CvGlobals.cpp, CvGlobals.h or CvDllDatabaseUtility.cpp`);

  // Every identifier outside CvGlobals, counted once per use.
  const otherTokens = new Map();
  for (const [file, text] of src) {
    if (file === 'CvGlobals.cpp' || file === 'CvGlobals.h') continue;
    for (const t of text.match(/[A-Za-z_]\w*/g) ?? []) otherTokens.set(t, (otherTokens.get(t) ?? 0) + 1);
  }
  const getters = new Map();
  for (const text of [globalsH, globalsCpp]) {
    for (const m of text.matchAll(/(\w+)\s*\(\s*(?:void)?\s*\)\s*(?:const)?\s*\{\s*return\s+(m_\w+)\s*;/g)) {
      getters.set(m[2], [...(getters.get(m[2]) ?? []), m[1]]);
    }
  }
  const fixed = new Map();
  for (const m of dbUtility.matchAll(/InsertGameDefine\(\s*\w+\s*,\s*"(\w+)"/g)) fixed.set(m[1], lineOf(dbUtility, m.index));

  const lua = new Map();
  for (const p of walk(assets)) {
    if (!p.toLowerCase().endsWith('.lua')) continue;
    const file = posix(relative(assets, p));
    const text = stripLua(readFileSync(p, 'latin1'));
    for (const m of text.matchAll(/GameDefines\s*(?:\.\s*([A-Z0-9_]+)|\[\s*"([A-Z0-9_]+)"\s*\])|"([A-Z][A-Z0-9_]+)"/g)) {
      const name = m[1] ?? m[2] ?? m[3];
      if (!lua.has(name)) lua.set(name, new Set());
      lua.get(name).add(file);
    }
  }
  const shippedPath = join(assets, 'DLC', 'Expansion2', 'CvGameCore_Expansion2.dll');
  const shipped = existsSync(shippedPath) ? definesReadByDll(shippedPath, names) : undefined;
  const exe = binaryStrings(join(assets, '..', 'CivilizationV.exe'));
  if (!shipped || !exe) throw new Error(`${assets} lacks DLC/Expansion2/CvGameCore_Expansion2.dll or ../CivilizationV.exe`);

  // Where each getter is called, by function, to find a reading that comes to nothing.
  const nameOf = (qualified) => qualified.split('::').pop();
  const functionAt = new Map();
  const definitions = new Map();
  const declarations = new Map();
  for (const [file, text] of src) {
    let current;
    const at = text.split('\n').map((line) => {
      const m = /^(?!\s|#|(?:if|for|while|else|switch|return|namespace|struct|class|enum|typedef)\b)[\w:<>,&*\s~]+?\b((?:\w+::)*~?\w+)\s*\(/.exec(line);
      if (m && !line.trimEnd().endsWith(';')) {
        current = m[1];
        definitions.set(nameOf(current), (definitions.get(nameOf(current)) ?? 0) + 1);
      }
      return current;
    });
    functionAt.set(file, at);
    if (file.endsWith('.h')) for (const m of text.matchAll(/\b(\w+)\s*\([^;{}]*\)\s*(?:const)?\s*(?:=\s*0)?;/g)) declarations.set(m[1], (declarations.get(m[1]) ?? 0) + 1);
  }
  /** A function named nowhere but where it is declared and defined. The DLL's own exports (CvDll…) are called by the program. */
  const neverCalled = (file, qualified) => {
    if (!qualified || /(^|\/)CvDll/.test(file) || /^(\w+)::~?\1$/.test(qualified)) return false;
    const name = nameOf(qualified);
    return (otherTokens.get(name) ?? 0) - (declarations.get(name) ?? 0) - (definitions.get(name) ?? 0) <= 0;
  };
  /** A member only ever declared and written to. */
  const neverRead = (member) => {
    const is = (re, line) => new RegExp(re.replace('NAME', member)).test(line);
    for (const text of src.values()) {
      for (const [line] of text.matchAll(new RegExp(`^.*\\b${member}\\b.*$`, 'gm'))) {
        if (is('^\\s*(?:mutable\\s+)?[\\w:]+\\s+NAME\\s*;', line) || is('^\\s*[,:]\\s*NAME\\s*\\(', line)) continue;
        if (is('^\\s*NAME\\s*=(?!=)', line) && line.split(member).length === 2) continue;
        return false;
      }
    }
    return true;
  };
  // Every place that calls a getter, or has a name in quotes.
  const usesOf = new Map();
  for (const [file, text] of src) {
    if (file === 'CvGlobals.cpp' || file === 'CvGlobals.h' || file === 'CvDllDatabaseUtility.cpp') continue;
    text.split('\n').forEach((line, i) => {
      for (const [call] of line.matchAll(/\bget\w+\(\)|"[A-Z][A-Z0-9_]+"/g)) {
        usesOf.set(call, [...(usesOf.get(call) ?? []), { line, file, fn: functionAt.get(file)[i], at: `${file} ${i + 1}` }]);
      }
    });
  }
  /** Why reading a rule comes to nothing, or undefined. */
  const readForNothing = (calls) => {
    const uses = calls.flatMap((c) => usesOf.get(c) ?? []);
    if (!uses.length) return undefined;
    if (uses.every((u) => neverCalled(u.file, u.fn))) return `read only in ${[...new Set(uses.map((u) => u.fn))].join(', ')} (${uses.map((u) => u.at).join(', ')}), which nothing calls`;
    const kept = uses.map((u) => /^\s*(m_\w+)\s*=(?!=)[^=]*;?\s*$/.exec(u.line)?.[1]);
    if (kept.every((m) => m && neverRead(m))) return `kept in ${[...new Set(kept)].join(', ')} (${uses.map((u) => u.at).join(', ')}), which nothing reads`;
    return undefined;
  };

  const shippedReads = (name) => shipped.reads.get(name)?.reads ?? [];
  const dll = [];
  const forNothing = {};
  const others = {};
  const luaWords = (files) => {
    const list = [...files].sort();
    return list.slice(0, 2).join(', ') + (list.length > 2 ? ` and ${list.length - 2} more` : '');
  };
  for (const name of names) {
    const quoted = `"${name}"`;
    const elsewhere = [...src].filter(([file, text]) => file !== 'CvGlobals.cpp' && file !== 'CvDllDatabaseUtility.cpp' && text.includes(quoted));
    if (fixed.has(name)) {
      others[name] = { reader: 'fixed', evidence: `CvDllDatabaseUtility.cpp ${fixed.get(name)} writes the game's own number over it (INSERT OR REPLACE)` };
      continue;
    }
    const assign = new RegExp(`(m_\\w+)\\s*=[^;\\n]{0,40}getDefine\\w+\\(\\s*"${name}"`).exec(globalsCpp);
    const member = assign?.[1];
    const memberGetters = member ? getters.get(member) ?? [] : [];
    const called = memberGetters.filter((g) => (otherTokens.get(g) ?? 0) > 0);
    if (elsewhere.length || called.length) {
      dll.push(name);
      const why = readForNothing([...called.map((g) => `${g}()`), ...(elsewhere.length ? [quoted] : [])])
        ?? (shippedReads(name).length ? undefined : 'the installed DLL has no instruction that reads it');
      if (why) forNothing[name] = why;
      continue;
    }
    const luaFiles = lua.get(name);
    if (shippedReads(name).length) {
      others[name] = { reader: 'shippedDll', evidence: `not read in the released code; the installed CvGameCore_Expansion2.dll reads it at ${shippedReads(name).slice(0, 3).join(', ')} (a later patch)` };
    } else if (luaFiles) {
      const map = [...luaFiles].some((f) => !/(^|\/)UI\//.test(f));
      others[name] = { reader: map ? 'mapScript' : 'screen', evidence: `${member ? 'the game code loads it and never uses it; ' : ''}read in Lua by ${luaWords(luaFiles)}` };
    } else if (member) {
      const getter = memberGetters[0] ?? '(no getter)';
      others[name] = { reader: 'unused', evidence: `CvGlobals.cpp ${lineOf(globalsCpp, assign.index)} loads it into ${member}; nothing calls ${getter}()` };
    } else if (exe.has(name)) {
      others[name] = { reader: 'program', evidence: 'only CivilizationV.exe holds the name' };
    } else {
      others[name] = { reader: 'none', evidence: 'no game code, Lua file or program holds the name' };
    }
  }
  // How the game code reads each rule it reads: CvGlobals.cpp reads all but a few with getDefineINT, which takes the
  // database value as a whole number (GetInt, CvGlobals.cpp getDefineValue(int&)); 0.5 is read as 0.
  const readAs = (fn) => dll.filter((name) => new RegExp(`${fn}\\(\\s*"${name}"`).test(globalsCpp)).sort();
  return { names, dll, others, forNothing, decimals: readAs('getDefineFLOAT'), linked: shipped.linked };
}

const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

function render({ names, dll, others, forNothing, decimals, linked }) {
  const lines = [];
  for (let i = 0; i < dll.length; i += 6) lines.push('  ' + dll.slice(i, i + 6).map((n) => `'${n}'`).join(', ') + ',');
  const counts = {};
  for (const { reader } of Object.values(others)) counts[reader] = (counts[reader] ?? 0) + 1;
  return `// Generated by tools/define-readers.mjs from the released BNW game code and the installed game (its DLL of ${linked}). Do not edit.
// ${names.length} rules: ${dll.length} read by the game code; ${Object.entries(counts).sort().map(([k, v]) => `${v} ${k}`).join(', ')}.

/** Who reads a global rule; see tools/define-readers.mjs for how each is decided. */
export type DefineReader = 'dll' | 'shippedDll' | 'mapScript' | 'screen' | 'fixed' | 'unused' | 'program' | 'none';

/** The rules the game code reads (a reader, not proof of an effect). */
export const DEFINES_READ_BY_DLL: readonly string[] = [
${lines.join('\n')}
];

/**
 * The rules the game code reads as decimals (getDefineFLOAT). Every other rule it reads is read with getDefineINT, as a
 * whole number: a fraction is cut (0.5 is read as 0).
 */
export const DEFINES_READ_AS_DECIMALS: readonly string[] = [
${decimals.map((n) => `  '${n}',`).join('\n')}
];

/**
 * Rules the game code reads for nothing: only a function that nothing calls reads them, they are kept where nothing
 * looks, or the installed DLL has no reading of them left. Each is worded as having no effect (defineWords.ts \`noEffect\`; tests/rule-words.test.tsx).
 */
export const DEFINES_READ_FOR_NOTHING: Readonly<Record<string, string>> = {
${Object.entries(forNothing).map(([name, why]) => `  ${name}: ${quote(why)},`).join('\n')}
};

/** Every other rule, with what was found. No instruction of the installed DLL reads one that is unused, screen or mapScript. */
export const DEFINE_READERS: Readonly<Record<string, { reader: Exclude<DefineReader, 'dll'>; evidence: string }>> = {
${Object.entries(others).map(([name, v]) => `  ${name}: { reader: '${v.reader}', evidence: ${quote(v.evidence)} },`).join('\n')}
};
`;
}

const dllSource = findDllSource();
const assets = findAssets();
if (!dllSource || !existsSync(dllSource) || !assets || !existsSync(assets)) {
  // A --check without the sources fails (npm run check:civ5db), unless it is skipped on purpose: --skip-if-absent or
  // DEFINE_READERS_SKIP=1 (a machine without the game code or the game). Writing without them changes nothing.
  const skip = process.argv.includes('--skip-if-absent') || process.env.DEFINE_READERS_SKIP === '1';
  const where = `game code: ${dllSource ?? 'not found'}; game Assets: ${assets ?? 'not found'}`;
  if (process.argv.includes('--check') && !skip) {
    console.error(`define-readers: cannot check (${where}). Set CIV5_DLL_SOURCE and CIV5_ASSETS or pass --dll-source and --assets; to skip on purpose, pass --skip-if-absent or set DEFINE_READERS_SKIP=1.`);
    process.exit(1);
  }
  console.log(`define-readers: skipped (${where}). Set CIV5_DLL_SOURCE and CIV5_ASSETS or pass --dll-source and --assets.`);
  process.exit(0);
}
const text = render(classify(dllSource, assets));
if (process.argv.includes('--check')) {
  const now = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (now !== text) {
    console.error('define-readers: src/core/schema/defineReaders.generated.ts is out of date; run node tools/define-readers.mjs');
    process.exit(1);
  }
  console.log('define-readers: up to date');
} else {
  writeFileSync(OUT, text);
  console.log(`define-readers: wrote ${relative(ROOT, OUT)} (${text.split('\n')[1].slice(3)})`);
}
