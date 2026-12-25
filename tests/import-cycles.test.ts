/**
 * src/core has no runtime import cycles. In a cycle, which module runs first depends on who was imported first, so a
 * constant can be read before it exists, and none of the files can be understood or tested without the others. Type
 * imports (`import type`) leave nothing behind when compiled, so they may go round.
 */

import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const ROOT = join(__dirname, '../src/core');

/** What a file imports when it runs: the relative paths of its imports and re-exports, less the type-only ones. */
function runtimeImports(source: string): string[] {
  return [...source.matchAll(/^(?:import|export)\s+(?!type\b)(?:[\w*\s{},$]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)].map((m) => m[1]!);
}

/** The groups of files that import each other round in a circle (Tarjan's strongly connected components). */
function cycles(graph: ReadonlyMap<string, readonly string[]>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const found: string[][] = [];
  const visit = (file: string): void => {
    index.set(file, index.size);
    low.set(file, index.get(file)!);
    stack.push(file);
    for (const next of graph.get(file)!) {
      if (!index.has(next)) visit(next);
      if (stack.includes(next)) low.set(file, Math.min(low.get(file)!, low.get(next)!));
    }
    if (low.get(file) !== index.get(file)) return;
    const group = stack.splice(stack.indexOf(file));
    if (group.length > 1) found.push(group.sort());
  };
  for (const file of graph.keys()) if (!index.has(file)) visit(file);
  return found;
}

describe('imports in src/core', () => {
  it('reads runtime imports, not type imports or comments', () => {
    const source = [
      "import { a } from './a';",
      "import type { B } from './b';",
      "import {\n  c,\n  type C,\n} from './c';",
      "import './d';",
      "export { e } from './e';",
      "export * from './f';",
      "export type { G } from './g';",
      " * import { h } from './h';",
      "import i, * as j from './i';",
      "import fs from 'node:fs';",
      "export const k = 1;\nexport function l() { return './l'; }",
    ].join('\n');
    expect(runtimeImports(source)).toEqual(['./a', './c', './d', './e', './f', './i']);
  });

  it('finds a circle, and only the files in it', () => {
    expect(cycles(new Map([['a', ['b']], ['b', ['c']], ['c', ['b', 'd']], ['d', []]]))).toEqual([['b', 'c']]);
  });

  it('go one way: no file imports itself back through others', () => {
    const files = readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.ts'));
    const known = new Set(files);
    const graph = new Map(files.map((file) => {
      const imports = runtimeImports(readFileSync(join(ROOT, file), 'utf8')).map((to) => {
        const path = posix.join(posix.dirname(file), to.replace(/\.js$/, ''));
        return [path, `${path}.ts`, `${path}/index.ts`].find((p) => known.has(p));
      });
      return [file, imports.filter((p) => p !== undefined)] as const;
    }));
    // The reading works at all: the build goes through the generators.
    expect(graph.get('build.ts')).toContain('generate/index.ts');
    expect(cycles(graph)).toEqual([]);
  });
});
