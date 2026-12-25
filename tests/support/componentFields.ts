/**
 * Every field of every component kind, read from src/core/types.ts with the
 * TypeScript compiler, for the field walk in tests/db-state-baselines.test.ts:
 * each member of `ModComponent` (by its kind: a new item's `area` literal, a change's existing `row`), its properties and
 * those of the interfaces it holds, into nested records (a civilization's
 * `trait`, `personality`) and into the records of its arrays (a building's
 * `freeUnits[]`, a trait's `improvementYieldChanges[]`). A record keyed by data
 * (an index signature or a mapped type: Partial<Record<YieldKey, number>>,
 * `childRows`, `changes`) is one field: its keys are data, not fields.
 *
 * Paths: "trait.modifiers", "freeUnits[].count", "availability.mode" (a union
 * of records gives the properties of all its members).
 */

import ts from 'typescript';
import { join } from 'node:path';

const TYPES = join(__dirname, '../../src/core/types.ts');

let cache: Map<string, string[]> | undefined;

/** Field paths by component kind. */
export function componentFieldPaths(): Map<string, string[]> {
  if (cache) return cache;
  const program = ts.createProgram([TYPES], { strict: true, exactOptionalPropertyTypes: true, noEmit: true, skipLibCheck: true });
  const checker = program.getTypeChecker();
  const file = program.getSourceFile(TYPES)!;
  const alias = file.statements.find((s): s is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(s) && s.name.text === 'ModComponent');
  if (!alias) throw new Error('ModComponent not found in src/core/types.ts');
  const union = checker.getTypeAtLocation(alias.name);

  /** The record types a field holds (null and undefined dropped), or [] for a leaf. */
  const recordsOf = (type: ts.Type): ts.Type[] | 'array' => {
    const parts = type.isUnion() ? type.types : [type];
    const kept = parts.filter((t) => !(t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
    if (kept.length === 1 && checker.isArrayType(kept[0]!)) return 'array';
    return kept.filter(
      (t) =>
        t.flags & ts.TypeFlags.Object &&
        !checker.isArrayType(t) &&
        checker.getIndexInfosOfType(t).length === 0 &&
        // A mapped record (Partial<Record<YieldKey, number>>) is keyed by data, like an index signature.
        !((t as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped) &&
        t.getProperties().length > 0
    );
  };

  const walk = (types: readonly ts.Type[], prefix: string, depth: number, out: string[]) => {
    const props = new Map<string, ts.Symbol>();
    for (const type of types) for (const t of type.isUnion() ? type.types : [type]) for (const p of t.getProperties()) if (!props.has(p.name)) props.set(p.name, p);
    for (const [name, sym] of props) {
      const decl = sym.valueDeclaration ?? sym.declarations?.[0];
      const fieldType = decl ? checker.getTypeOfSymbolAtLocation(sym, decl) : checker.getDeclaredTypeOfSymbol(sym);
      const path = `${prefix}${name}`;
      const records = recordsOf(fieldType);
      if (records === 'array') {
        const parts = fieldType.isUnion() ? fieldType.types : [fieldType];
        const arr = parts.find((t) => checker.isArrayType(t))!;
        const element = checker.getTypeArguments(arr as ts.TypeReference)[0]!;
        const elementRecords = recordsOf(element);
        if (Array.isArray(elementRecords) && elementRecords.length > 0 && depth < 4) walk(elementRecords, `${path}[].`, depth + 1, out);
        else out.push(path);
      } else if (records.length > 0 && depth < 4) {
        walk(records, `${path}.`, depth + 1, out);
      } else out.push(path);
    }
  };

  cache = new Map();
  for (const member of union.isUnion() ? union.types : [union]) {
    // Its kind: a new item's `area` literal; a change's row is an existing one ('tweak').
    const areaSym = member.getProperty('area');
    const rowSym = member.getProperty('row');
    const areaType = areaSym && checker.getTypeOfSymbolAtLocation(areaSym, areaSym.valueDeclaration!);
    const rowType = rowSym && checker.getTypeOfSymbolAtLocation(rowSym, rowSym.valueDeclaration!);
    const kind = rowType?.getProperty('existing') ? 'tweak' : areaType?.isStringLiteral() ? areaType.value : undefined;
    if (!kind) throw new Error(`a ModComponent member has no kind: ${checker.typeToString(member)}`);
    const out: string[] = [];
    walk([member], '', 0, out);
    cache.set(kind, out.sort());
  }
  return cache;
}
