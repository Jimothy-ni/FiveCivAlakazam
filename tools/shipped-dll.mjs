/**
 * Which global rules the installed game's own DLL reads, and where. The released code is of 2014 and the installed
 * CvGameCore_Expansion2.dll is newer, so tools/define-readers.mjs asks this too. How it works, and what it can and cannot
 * show: docs/reference/game-code/installed-dll.md.
 *
 * The DLL lists every place in it that holds an address (its relocation table). One function loads each rule by its name
 * and stores the number in a list; an instruction that later uses the rule names the address of its place in that list.
 */

import { readFileSync } from 'node:fs';

const hex = (n) => `0x${n.toString(16)}`;

/** The sections of a 32-bit Windows DLL, and the addresses it holds: target → the places that hold it. */
export function readDll(bytes) {
  const pe = bytes.readUInt32LE(0x3c);
  if (bytes.toString('latin1', pe, pe + 4) !== 'PE\0\0' || bytes.readUInt16LE(pe + 24) !== 0x10b) throw new Error('not a 32-bit Windows program file');
  const base = bytes.readUInt32LE(pe + 52);
  const table = pe + 24 + bytes.readUInt16LE(pe + 20);
  const sections = Array.from({ length: bytes.readUInt16LE(pe + 6) }, (_, i) => {
    const at = table + 40 * i;
    return { name: bytes.toString('latin1', at, at + 8).replace(/\0+$/, ''), start: base + bytes.readUInt32LE(at + 12), size: bytes.readUInt32LE(at + 8), stored: bytes.readUInt32LE(at + 16), file: bytes.readUInt32LE(at + 20) };
  });
  const offsetOf = (address) => {
    const s = sections.find((x) => address >= x.start && address < x.start + x.stored);
    return s && s.file + address - s.start;
  };
  const held = new Map();
  let at = offsetOf(base + bytes.readUInt32LE(pe + 160));
  const end = at + bytes.readUInt32LE(pe + 164);
  while (at < end) {
    const page = base + bytes.readUInt32LE(at);
    const size = bytes.readUInt32LE(at + 4);
    if (size < 8) break;
    for (let k = 8; k < size; k += 2) {
      const entry = bytes.readUInt16LE(at + k);
      if (entry >> 12 !== 3) continue;
      const place = page + (entry & 0xfff);
      const target = bytes.readUInt32LE(offsetOf(place));
      if (!held.has(target)) held.set(target, []);
      held.get(target).push(place);
    }
    at += size;
  }
  return { bytes, base, sections, offsetOf, held, linked: new Date(bytes.readUInt32LE(pe + 8) * 1000) };
}

/**
 * For each name: `loaded`, and `reads`, the addresses of the instructions that use its number (or its name, outside the
 * function that loads the rules). A name the DLL does not hold is absent.
 */
export function definesReadByDll(path, names) {
  const { bytes, sections, offsetOf, held, linked } = readDll(readFileSync(path));
  const text = sections.find((s) => s.name === '.text');
  const inText = (a) => a >= text.start && a < text.start + text.size;
  const wanted = new Set(names);
  const named = new Map();
  for (const [target, places] of held) {
    const from = inText(target) ? undefined : offsetOf(target);
    if (from === undefined) continue;
    const to = bytes.indexOf(0, from);
    const word = to - from < 100 ? bytes.toString('latin1', from, to) : '';
    if (wanted.has(word)) named.set(word, [...(named.get(word) ?? []), ...places.filter(inText)]);
  }
  // push <name> … call <read it> … mov [esi+place],eax (89 86) or, for a decimal, fstp [esi+place] (d9 9e)
  const slot = new Map();
  const loadedAt = new Map();
  for (const [name, places] of named) {
    for (const place of places) {
      const from = offsetOf(place) + 4;
      // The call: an e8 whose target is code (one inside another instruction's number points nowhere).
      let call = -1;
      for (let i = 0; i < 24 && call < 0; i++) if (bytes[from + i] === 0xe8 && inText(place + 4 + i + 5 + bytes.readInt32LE(from + i + 1))) call = i;
      if (call < 0) continue;
      const after = bytes.subarray(from + call + 5, from + call + 40);
      for (let i = 0; i + 6 <= after.length; i++) {
        if ((after[i] === 0x89 && after[i + 1] === 0x86) || (after[i] === 0xd9 && after[i + 1] === 0x9e)) {
          slot.set(name, after.readUInt32LE(i + 2));
          loadedAt.set(name, place);
          break;
        }
      }
      if (slot.has(name)) break;
    }
  }
  // Where the list starts: the object the code hands to its own functions most often (b9: mov ecx,<address>) among those
  // from which most places are ones that instructions name. The numbers lie side by side, so a neighbour fits nearly as well.
  let start = 0;
  let most = 0;
  let handed = 0;
  for (const [a, places] of held) {
    if (inText(a)) continue;
    const given = places.filter((p) => inText(p) && bytes[offsetOf(p) - 1] === 0xb9).length;
    if (given <= handed) continue;
    const fit = [...slot.values()].filter((s) => held.has(a + s)).length;
    if (fit > slot.size * 0.7) [start, most, handed] = [a, fit, given];
  }
  if (slot.size < names.length * 0.9 || most < slot.size * 0.7) throw new Error(`${path}: the list of rules was not found (${slot.size} loaded, ${most} read)`);
  const instruction = (place) => place - ([0xa1, 0xa3].includes(bytes[offsetOf(place) - 1]) ? 1 : 2);
  const reads = new Map();
  for (const [name, places] of named) {
    const byNumber = slot.has(name) ? (held.get(start + slot.get(name)) ?? []).filter(inText).map(instruction) : [];
    const byName = places.filter((p) => p !== loadedAt.get(name)).map((p) => p - 1);
    reads.set(name, { loaded: slot.has(name), reads: [...byNumber, ...byName].sort((a, b) => a - b).map(hex) });
  }
  return { linked: linked.toISOString().slice(0, 10), reads };
}
