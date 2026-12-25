import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFINES_READ_FOR_NOTHING, DEFINE_READERS } from '../src/core/schema/defineReaders.generated';
import { RULE_WORDS } from '../src/core/schema/defineWords';
import { columnLabel, wordsOf } from '../src/core/schema/tableFields';
// @ts-expect-error a plain script, without types
import { definesReadByDll } from '../tools/shipped-dll.mjs';

/** A made-up DLL: a function that loads each rule by name into a list, and code that reads some of them. */
function madeUpDll(names: string[], readTwice: string, readNever: string): Buffer {
  const BASE = 0x10000000;
  const [TEXT, DATA, RELOC] = [BASE + 0x1000, BASE + 0x3000, BASE + 0x5000];
  const list = DATA + 0x1000;
  const code: number[] = [];
  const held: number[] = [];
  const u32 = (n: number): number[] => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  const address = (n: number): void => { held.push(TEXT + code.length); code.push(...u32(n)); };
  const text = Buffer.alloc(0x1000);
  let at = 0;
  const loader = 0; // what every load calls: the start of the code
  code.push(0xc3);
  names.forEach((name, i) => {
    text.write(`${name}\0`, at, 'latin1');
    code.push(0x6a, 1, 0x68); address(DATA + at); // push 1; push <name>
    code.push(0x8b, 0xce, 0xe8, ...u32(loader - (code.length + 7))); // mov ecx,esi; call
    code.push(0x89, 0x86, ...u32(0x700 + 4 * i)); // mov [esi+place],eax
    at += name.length + 1;
  });
  // The list is handed over twice; a neighbour that fits as well, once.
  for (const start of [list, list, list + 4]) { code.push(0xb9); address(start); } // mov ecx,<start>
  code.push(0x8b, 0x0d); address(list + 0x700 + 4 * names.length); // the number after the last rule
  const reads = names.filter((n) => n !== readNever).flatMap((n) => (n === readTwice ? [n, n] : [n]));
  for (const n of reads) { code.push(0x8b, 0x0d); address(list + 0x700 + 4 * names.indexOf(n)); } // mov ecx,[the rule]
  const pages = new Map<number, number[]>();
  for (const h of held) { const page = (h - BASE) & ~0xfff; pages.set(page, [...(pages.get(page) ?? []), 0x3000 | (h & 0xfff)]); }
  const relocs = [...pages].flatMap(([page, entries]) => [...u32(page), ...u32(8 + 2 * entries.length), ...entries.flatMap((e) => [e & 255, e >> 8])]);
  const out = Buffer.alloc(0x6000);
  const pe = 0x80;
  out.writeUInt32LE(pe, 0x3c);
  out.write('PE\0\0', pe, 'latin1');
  out.writeUInt16LE(3, pe + 6);
  out.writeUInt32LE(Date.UTC(2026, 10, 10) / 1000, pe + 8);
  out.writeUInt16LE(0xe0, pe + 20);
  out.writeUInt16LE(0x10b, pe + 24);
  out.writeUInt32LE(BASE, pe + 52);
  out.writeUInt32LE(RELOC - BASE, pe + 160);
  out.writeUInt32LE(relocs.length, pe + 164);
  ([['.text', TEXT, 0x2000, 0x1000], ['.data', DATA, 0x2000, 0x3000], ['.reloc', RELOC, 0x1000, 0x5000]] as const).forEach(([name, start, size, file], i) => {
    const s = pe + 24 + 0xe0 + 40 * i;
    out.write(name, s, 'latin1');
    [size, start - BASE, size, file].forEach((n, k) => out.writeUInt32LE(n, s + 8 + 4 * k));
  });
  Buffer.from(code).copy(out, 0x1000);
  text.copy(out, 0x3000);
  Buffer.from(relocs).copy(out, 0x5000);
  return out;
}

describe('which rules the installed DLL reads (tools/shipped-dll.mjs)', () => {
  const names = Array.from({ length: 40 }, (_, i) => `RULE_NUMBER_${i}`);
  let folder: string;
  beforeAll(() => { folder = mkdtempSync(join(tmpdir(), 'dll-')); });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  it('finds each reading by its place, and none for a rule that is only loaded', () => {
    const file = join(folder, 'a.dll');
    writeFileSync(file, madeUpDll(names, 'RULE_NUMBER_7', 'RULE_NUMBER_9'));
    const { linked, reads } = definesReadByDll(file, [...names, 'NOT_IN_IT']);
    expect(linked).toBe('2026-11-10');
    expect(reads.get('RULE_NUMBER_7').reads).toHaveLength(2);
    expect(reads.get('RULE_NUMBER_9')).toEqual({ loaded: true, reads: [] });
    expect([...reads.values()].filter((r) => r.reads.length === 1)).toHaveLength(38);
    expect(reads.has('NOT_IN_IT')).toBe(false);
  });

  it('says so when a file is not the DLL', () => {
    const file = join(folder, 'b.dll');
    writeFileSync(file, Buffer.alloc(0x400));
    expect(() => definesReadByDll(file, names)).toThrow('not a 32-bit Windows program file');
  });
});

describe('what the installed DLL has and the released code has not', () => {
  it('is worded for warmonger points: the era’s share, and a city-state’s', () => {
    expect(DEFINE_READERS.WARMONGER_ON_CITY_STATE_MULTIPLIER).toMatchObject({ reader: 'shippedDll', evidence: expect.stringContaining('0x10095fc6') });
    for (const rule of ['WARMONGER_THREAT_MINOR_ATTACKED_WEIGHT', 'WARMONGER_THREAT_MAJOR_ATTACKED_WEIGHT', 'WARMONGER_THREAT_PER_TURN_DECAY', 'WARMONGER_THREAT_MAJOR_CONQUERED_WEIGHT']) {
      expect(RULE_WORDS[rule]!.hint, rule).toContain(columnLabel('Eras', 'WarmongerPercent'));
    }
    expect(wordsOf('Eras', 'WarmongerPercent').hint).not.toContain('not known');
  });

  it('is said of rules the DLL no longer reads', () => {
    expect(Object.keys(DEFINES_READ_FOR_NOTHING)).toEqual(expect.arrayContaining(['OPINION_WEIGHT_GAVE_ASSISTANCE', 'OPINION_WEIGHT_PAID_TRIBUTE']));
  });
});
