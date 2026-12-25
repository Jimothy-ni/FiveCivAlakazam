#!/usr/bin/env node
/**
 * Every file of this project that a document or a comment names must exist, so a reader who follows a name finds the
 * file. Looks at the .md files whole and at the comments of the code (not its strings: tests make up file names).
 *
 * A name with a folder in front (`src/core/ids.ts`, `./shared.ts`, `docs/maps.md`) must be that file, read from the
 * project's root, from the folder of the file that names it, or as the end of one path (`validate/shared.ts`). A bare
 * name (`build.ts`) must be the name of some file. Not looked at: names of the game's own files (.lua, .xml, .cpp and so
 * on), and, unless asked for, the general-purpose files in src/core/vendor and public/house.
 *
 * usage: node tools/named-files.mjs [folder]     exit 1 lists the names that lead nowhere
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calledDirectly } from '../scripts/called-directly.mjs';

/** Names that are no file of this repository, and why. */
const ELSEWHERE = new Map([
  ['Node.js', 'the program'],
  ['logo.png', "an example of a person's own picture"],
  ['kept.png', "an example of a person's own picture"],
  ['Notes--r1.md', 'an example of a name the app makes'],
  ['notes--r2.md', 'an example of a name the app makes'],
  ['Plan.md', 'an example of a name the app makes'],
  ['copy.5cam.json', 'an example of a renamed project file'],
  ['FiveCivAlakazam.audit.json', 'written into every exported mod'],
  ['out/main/leaderLinesWorker.js', 'made by npm run build'],
  ['index.js', 'made by npm run build'],
]);
const GENERAL = /^src\/(?:core\/vendor|renderer\/public\/house)\//;
const SKIP = new Set(['node_modules', '.git', 'out', 'dist', 'coverage', 'releases']);
const NAME = /(?<![\w./@\\<>*$~{-])((?:\.{1,2}\/)*(?:[\w.@-]+\/)*[\w.@-]*\w\.(?:tsx?|mjs|cjs|js|md|css|ya?ml|py|csv|png|json))(?![\w*-]|\.\w|\/)/g;

export function projectFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue;
      const path = join(dir, name);
      const stat = lstatSync(path);
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) out.push(relative(root, path).split(sep).join('/'));
    }
  };
  walk(root);
  return out;
}

/** The comments of a code file, line by line; other lines are left empty so line numbers hold. */
export function commentsOf(text) {
  let block = false;
  return text.split('\n').map((line) => {
    if (block) {
      const end = line.indexOf('*/');
      if (end >= 0) block = false;
      return end >= 0 ? line.slice(0, end) : line;
    }
    const start = /(^|[\s{(,;])(\/\*|\/\/)/.exec(line);
    if (!start) return '';
    const at = start.index + start[1].length;
    if (start[2] === '/*') block = line.indexOf('*/', at + 2) < 0;
    return line.slice(at);
  }).join('\n');
}

/** `copies`: look at src/core/vendor and public/house too. */
export function missingNames(root, { copies = false } = {}) {
  const files = projectFiles(root);
  const known = new Set(files);
  const ends = new Set();
  for (const f of files) {
    const parts = f.split('/');
    for (let i = 0; i < parts.length; i++) ends.add(parts.slice(i).join('/'));
  }
  const missing = [];
  for (const file of files) {
    const code = /\.(tsx?|mjs|cjs|js|css|ya?ml|py)$/.test(file);
    if ((!code && !file.endsWith('.md')) || (!copies && GENERAL.test(file))) continue;
    const text = readFileSync(join(root, file), 'utf8');
    const read = !code ? text : /\.(ya?ml|py)$/.test(file) ? text.split('\n').map((l) => (/^\s*#/.test(l) ? l : '')).join('\n') : commentsOf(text);
    read.split('\n').forEach((line, i) => {
      for (const [, name] of line.matchAll(NAME)) {
        // An import of a module written in TypeScript names it with .js.
        if (copies && ends.has(name.replace(/^(\.{1,2}\/)+/, '').replace(/\.js$/, '.ts'))) continue;
        const here = posix.normalize(posix.join(posix.dirname(file), name));
        if (ELSEWHERE.has(name) || known.has(name) || known.has(here) || ends.has(name.replace(/^(\.{1,2}\/)+/, ''))) continue;
        missing.push({ file, line: i + 1, name });
      }
    });
  }
  return missing;
}

if (calledDirectly(import.meta.url)) {
  const root = resolve(process.argv[2] ?? dirname(dirname(fileURLToPath(import.meta.url))));
  if (!existsSync(root)) {
    console.error(`no such folder: ${root}`);
    process.exit(2);
  }
  const missing = missingNames(root);
  for (const m of missing) console.log(`${m.file}:${m.line} names ${m.name}`);
  console.log(`${basename(root)}: ${missing.length} names of files that are not there`);
  process.exit(missing.length ? 1 : 0);
}
