/**
 * What a Lua map script tells game setup, read as text, never run
 * (docs/reference/game-code/art-sounds-map-scripts.md "Map scripts").
 *
 * The game's program runs each enabled mod's map script's GetMapScriptInfo and writes what it returns to MapScripts,
 * MapScriptOptions, MapScriptOptionPossibleValues and MapScriptRequiredDLC (CivilizationV_DX11.exe 0x5a9538-0x5a97e8).
 * So a mod declares its options in Lua, and 5CAM reads that declaration to show what setup will offer and to warn
 * about what the program ignores or cannot use. The reader understands Lua literals only (strings, numbers, true,
 * false, nil, tables); anything computed (a call, a variable other than the game's core options) is reported as
 * worked out when the game runs.
 *
 * Browser-safe.
 */

import { DLC_PACKAGES, cleanGuid } from './schema/packages';
import { isGameTextKey } from './schema/gameTextKeys';
import { plural } from './format';

/** The keys the program reads from GetMapScriptInfo's table, in its order (exe strings after 0x5a95b8). */
export const MAP_SCRIPT_KEYS = ['Name', 'Description', 'IsAdvancedMap', 'SupportsSinglePlayer', 'SupportsMultiplayer', 'DefaultCityStates', 'Hidden', 'IconIndex', 'IconAtlas', 'Folder', 'CustomOptions', 'RequiredDLC'] as const;
/** The keys it reads from each custom option. */
export const MAP_OPTION_KEYS = ['Name', 'Description', 'ReadOnly', 'Hidden', 'DefaultValue', 'SortPriority', 'Values'] as const;
/**
 * The options every game script takes from GetCoreMapOptions (Assets/Gameplay/Lua/MapUtilities.lua), by the local
 * names the game's scripts give them (Continents.lua 21-26), with their number of values and default.
 */
const CORE_OPTIONS: Readonly<Record<string, { name: string; values: number }>> = {
  world_age: { name: 'World age', values: 4 },
  temperature: { name: 'Temperature', values: 4 },
  rainfall: { name: 'Rainfall', values: 4 },
  sea_level: { name: 'Sea level', values: 4 },
  resources: { name: 'Resources', values: 5 },
};

interface MapScriptOption {
  /** Its name as written (a text key or words), or the core option's words. */
  name: string;
  /** Its values' names, as written; empty for a tick box. */
  values: string[];
  defaultValue?: number | undefined;
  /** A core option of the game (world age, temperature, …). */
  core?: boolean | undefined;
  /** Which of Name, Values and DefaultValue the script works out when the game runs: not known here, not missing. */
  computed?: string[] | undefined;
}

export interface MapScriptInfo {
  /** Whether GetMapScriptInfo returns a table 5CAM could read. */
  readable: boolean;
  name?: string | undefined;
  description?: string | undefined;
  singlePlayer?: boolean | undefined;
  multiplayer?: boolean | undefined;
  options: MapScriptOption[];
  /** Options worked out when the game runs (not literals). */
  computedOptions: number;
  /** RequiredDLC entries, as written. */
  requiredDlc: string[];
  /** Keys the program does not read. */
  unknownKeys: string[];
  /** Keys whose value the script works out when the game runs (a call, a variable): not known here, not missing. */
  computed?: string[] | undefined;
  /** The file holds no GetMapScriptInfo of its own: a helper, or a script that takes it from another file. */
  missing?: true | undefined;
  /** The script opens a block or bracket it never closes ({@link scriptIsWhole}): cut short, or broken. */
  open?: true | undefined;
}

type LuaValue = string | number | boolean | null | LuaTable | { ref: string } | { computed: true };
interface LuaTable {
  list: LuaValue[];
  fields: Map<string, LuaValue>;
  /** It has a key the script works out ([KEY] = …), so what it seems to lack may be there. */
  computedKey?: boolean;
  /** Its last item is a call or "...", which stands for any number of items (Lua 5.1 manual 2.5.7). */
  open?: boolean;
}
const isTable = (v: LuaValue | undefined): v is LuaTable => !!v && typeof v === 'object' && 'list' in v;

const isComputed = (v: LuaValue | undefined) => !!v && typeof v === 'object' && !isTable(v);

/** Words that open a block, which "end" or "until" closes. */
const BLOCK_WORDS: readonly string[] = ['function', 'if', 'do', 'repeat'];

interface Token { t: 'str' | 'num' | 'name' | 'op'; v: string }
/** Whether a token is this name or sign, and not a string of the same letters. */
const is = (t: Token | undefined, v: string): boolean => !!t && t.v === v && t.t !== 'str';

/** Lua's own escapes (Lua 5.1 manual 2.1); after any other letter the letter itself. */
const ESCAPES: Readonly<Record<string, string>> = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };

/**
 * A quoted Lua string from its opening quote: its words, and where it ends. \ddd is one byte, so a letter outside
 * English can take several ("\195\142" is Î): the string is put together in bytes and read as UTF-8. Bytes that are
 * not UTF-8 become U+FFFD.
 */
function quotedString(src: string, at: number): { value: string; end: number } {
  const quote = src[at];
  const bytes: number[] = [];
  let plain = '';
  const flush = () => { for (const b of new TextEncoder().encode(plain)) bytes.push(b); plain = ''; };
  let j = at + 1;
  while (j < src.length && src[j] !== quote && src[j] !== '\n') {
    if (src[j] !== '\\' || j + 1 >= src.length) { plain += src[j++]; continue; }
    const code = /^\d{1,3}/.exec(src.slice(j + 1, j + 4))?.[0];
    if (code) {
      flush();
      bytes.push(Math.min(Number(code), 255));
      j += 1 + code.length;
    } else if (src.startsWith('\r\n', j + 1)) { plain += '\n'; j += 3; }
    else { plain += ESCAPES[src[j + 1]!] ?? src[j + 1]!; j += 2; }
  }
  // The usual case, with no \ddd: the words as they are.
  if (!bytes.length) return { value: plain, end: j + 1 };
  flush();
  return { value: new TextDecoder('utf-8', { ignoreBOM: true }).decode(Uint8Array.from(bytes)), end: j + 1 };
}

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const longBracket = (at: number): number => {
    const m = /^\[(=*)\[/.exec(src.slice(at, at + 20));
    if (!m) return -1;
    const close = `]${m[1]}]`;
    const end = src.indexOf(close, at + m[0].length);
    return end < 0 ? src.length : end + close.length;
  };
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('--', i)) {
      const end = longBracket(i + 2);
      if (end > 0) i = end;
      else { const nl = src.indexOf('\n', i); i = nl < 0 ? src.length : nl + 1; }
      continue;
    }
    if (c === '"' || c === "'") {
      const { value, end } = quotedString(src, i);
      out.push({ t: 'str', v: value });
      i = end;
      continue;
    }
    if (c === '[') {
      const end = longBracket(i);
      if (end > 0) {
        const open = /^\[=*\[/.exec(src.slice(i))![0].length;
        out.push({ t: 'str', v: src.slice(i + open, end - open).replace(/^\r?\n/, '') });
        i = end;
        continue;
      }
    }
    const num = /^(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)/.exec(src.slice(i, i + 40));
    if (num) { out.push({ t: 'num', v: num[0] }); i += num[0].length; continue; }
    const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i, i + 200));
    if (name) { out.push({ t: 'name', v: name[0] }); i += name[0].length; continue; }
    const op = /^(?:\.\.\.|\.\.|==|~=|<=|>=|[{}()[\],;=.:+\-*/%^#<>])/.exec(src.slice(i, i + 3));
    out.push({ t: 'op', v: op ? op[0] : c });
    i += op ? op[0].length : 1;
  }
  return out;
}

/**
 * Where the script defines the game-wide function GetMapScriptInfo: the index of its parameters' "(", 'computed' when
 * it is set to something else (GetMapScriptInfo = Shared.Info), undefined when nothing here defines it. A comment, a
 * string, a call, a local function or another table's field of that name is not a definition.
 */
function definition(tokens: Token[]): number | 'computed' | undefined {
  const set = (k: number): number | 'computed' => (is(tokens[k], 'function') && is(tokens[k + 1], '(') ? k + 1 : 'computed');
  for (let k = 0; k < tokens.length; k++) {
    if (tokens[k]!.v !== 'GetMapScriptInfo') continue;
    // _G["GetMapScriptInfo"] = …
    if (tokens[k]!.t === 'str') {
      if (is(tokens[k - 1], '[') && is(tokens[k - 2], '_G') && is(tokens[k + 1], ']') && is(tokens[k + 2], '=')) return set(k + 3);
      continue;
    }
    // Its own name, or the same through the table of globals (_G.GetMapScriptInfo).
    const at = is(tokens[k - 1], '.') && is(tokens[k - 2], '_G') ? k - 2 : k;
    const before = tokens[at - 1];
    if (is(before, 'function') && is(tokens[k + 1], '(') && !is(tokens[at - 2], 'local')) return k + 1;
    if (is(tokens[k + 1], '=') && !['.', 'local', '{', ','].some((v) => is(before, v))) return set(k + 2);
  }
  return undefined;
}

/** The table GetMapScriptInfo returns, if its return is a table constructor; undefined when there is no such function. */
function returnedTable(tokens: Token[]): LuaTable | 'computed' | undefined {
  const at = definition(tokens);
  if (typeof at !== 'number') return at;
  // Walk the function's body to its `return` at depth 0 (blocks opened by function/if/do/for/while, closed by end).
  let depth = 0;
  for (let k = at + 1; k < tokens.length; k++) {
    const t = tokens[k]!;
    if (t.t === 'name' && BLOCK_WORDS.includes(t.v)) depth++;
    else if (t.t === 'name' && (t.v === 'end' || t.v === 'until')) {
      if (depth === 0) return 'computed';
      depth--;
    } else if (t.t === 'name' && t.v === 'return' && depth === 0) {
      if (!is(tokens[k + 1], '{')) return 'computed';
      const parsed = parseTable(tokens, k + 1);
      return parsed ? parsed.table : 'computed';
    }
  }
  return 'computed';
}

function parseValue(tokens: Token[], k: number): { value: LuaValue; next: number } | undefined {
  const t = tokens[k];
  if (!t) return undefined;
  let value: LuaValue;
  let next = k + 1;
  if (t.t === 'str') value = t.v;
  else if (t.t === 'num') value = Number(t.v);
  else if (t.v === '-' && tokens[k + 1]?.t === 'num') { value = -Number(tokens[k + 1]!.v); next = k + 2; }
  else if (t.t === 'name' && (t.v === 'true' || t.v === 'false')) value = t.v === 'true';
  else if (t.t === 'name' && t.v === 'nil') value = null;
  else if (t.v === '{') {
    const p = parseTable(tokens, k);
    if (!p) return undefined;
    value = p.table;
    next = p.next;
  } else if (t.t === 'name' && t.v !== 'function') value = { ref: t.v };
  // -x, #list, (a or b), "..." and function … end are values too, worked out when the game runs.
  else if (['-', '#', '(', '...', 'function'].some((v) => is(t, v))) { value = { computed: true }; next = k; }
  else return undefined;
  // An expression continues (a call, an operator, a field): the value is worked out when the game runs.
  const after = tokens[next];
  if (after && ![',', ';', '}'].some((v) => is(after, v))) {
    let depth = 0;
    let j = next;
    for (; j < tokens.length; j++) {
      const at = (v: string) => is(tokens[j], v);
      // What is inside a function's body is not the table's: its commas and names end nothing here.
      if (at('{') || at('(') || at('[') || BLOCK_WORDS.some(at)) depth++;
      else if (at('}') || at(')') || at(']') || at('end') || at('until')) { if (depth === 0) break; depth--; }
      else if ((at(',') || at(';')) && depth === 0) break;
    }
    return { value: { computed: true }, next: j };
  }
  return { value, next };
}

/** Whether an item stands for any number of items: "..." alone, or a call but for the game's look-up of one text (Locale.…). */
const manyValues = (item: Token[]): boolean => is(item[0], '...') ? item.length === 1 : item[0]!.t === 'name' && !is(item[0], 'Locale') && endsInCall(item);

/** Whether an item ends in a call, written f(x), f"x" or f{ x }: something that can be called stands before what is given to it. */
function endsInCall(item: Token[]): boolean {
  let k = item.length - 1;
  if (item[k]!.t !== 'str') {
    if (!is(item[k], ')') && !is(item[k], '}')) return false;
    for (let depth = 0; k >= 0; k--) {
      if ([')', '}', ']'].some((v) => is(item[k], v))) depth++;
      else if (['(', '{', '['].some((v) => is(item[k], v)) && --depth === 0) break;
    }
  }
  const called = item[k - 1];
  return called?.t === 'name' ? !['and', 'or', 'not'].includes(called.v) : called?.t === 'str' || [')', '}', ']'].some((v) => is(called, v));
}

function parseTable(tokens: Token[], k: number): { table: LuaTable; next: number } | undefined {
  const table: LuaTable = { list: [], fields: new Map() };
  // Values given a place by number ([2] = "Large"), put after the plain ones once all are read.
  const placed = new Map<number, LuaValue>();
  let i = k + 1;
  while (i < tokens.length && !is(tokens[i], '}')) {
    const t = tokens[i]!;
    if (is(t, ',') || is(t, ';')) { i++; continue; }
    if (t.t === 'name' && is(tokens[i + 1], '=')) {
      const p = parseValue(tokens, i + 2);
      if (!p) return undefined;
      table.fields.set(t.v, p.value);
      i = p.next;
      continue;
    }
    if (is(t, '[')) {
      // ["Name"] = value is Name = value; [2] = value is the second of the list; any other key is worked out.
      const key = tokens[i + 1];
      const literal = is(tokens[i + 2], ']') ? key : undefined;
      let j = i + 1;
      for (let depth = 0; j < tokens.length && !(depth === 0 && is(tokens[j], ']')); j++) {
        if (is(tokens[j], '[')) depth++;
        else if (is(tokens[j], ']')) depth--;
      }
      const p = parseValue(tokens, j + 2);
      if (!p) return undefined;
      if (literal?.t === 'str') table.fields.set(literal.v, p.value);
      else if (literal?.t === 'num') placed.set(Number(literal.v), p.value);
      else table.computedKey = true;
      i = p.next;
      continue;
    }
    const p = parseValue(tokens, i);
    if (!p) return undefined;
    table.list.push(p.value);
    // One followed by another item is one value, so only the last can be more.
    table.open = manyValues(tokens.slice(i, p.next));
    i = p.next;
  }
  for (let n = table.list.length + 1; placed.has(n); n++) table.list.push(placed.get(n)!);
  return i < tokens.length ? { table, next: i + 1 } : undefined;
}

const words = (v: LuaValue | undefined): string | undefined => (typeof v === 'string' ? v : undefined);
const flag = (v: LuaValue | undefined): boolean | undefined => (typeof v === 'boolean' ? v : typeof v === 'number' ? v !== 0 : undefined);

/** Of these keys, the ones whose value the script works out when the game runs, and so is not known here. */
const computedOf = (table: LuaTable, keys: readonly string[]) =>
  keys.filter((k) => isComputed(table.fields.get(k)) || (table.computedKey && !table.fields.has(k)));

/** Read GetMapScriptInfo's declaration from a script's text. */
export const readMapScriptInfo = (script: string): MapScriptInfo => ({ ...declared(script), ...(scriptIsWhole(script) ? {} : { open: true }) });

function declared(script: string): MapScriptInfo {
  const empty: MapScriptInfo = { readable: false, options: [], computedOptions: 0, requiredDlc: [], unknownKeys: [] };
  const table = returnedTable(tokenize(script));
  if (!table) return { ...empty, missing: true };
  if (table === 'computed') return empty;
  const known = new Set<string>(MAP_SCRIPT_KEYS);
  const info: MapScriptInfo = {
    readable: true,
    name: words(table.fields.get('Name')),
    description: words(table.fields.get('Description')),
    singlePlayer: flag(table.fields.get('SupportsSinglePlayer')),
    multiplayer: flag(table.fields.get('SupportsMultiplayer')),
    options: [],
    computedOptions: 0,
    requiredDlc: [],
    unknownKeys: [...table.fields.keys()].filter((k) => !known.has(k)),
  };
  const computed = [...computedOf(table, ['Name', 'SupportsSinglePlayer', 'SupportsMultiplayer']),
    ...['Description', 'RequiredDLC'].filter((k) => isComputed(table.fields.get(k)))];
  if (computed.length) info.computed = computed;
  const custom = table.fields.get('CustomOptions');
  if (isTable(custom)) {
    for (const o of custom.list) {
      if (isTable(o)) {
        const list = o.fields.get('Values');
        // With a list of any length neither its values nor what is past its end are known.
        const open = isTable(list) && list.open;
        const values = (isTable(list) && !open ? list.list : []).map((v) =>
          typeof v === 'string' ? v : isTable(v) ? words(v.list[0]) ?? '?' : '?');
        const d = o.fields.get('DefaultValue');
        const unknown = [...computedOf(o, ['Name', 'Values', 'DefaultValue']), ...(open ? ['Values'] : [])];
        info.options.push({ name: words(o.fields.get('Name')) ?? '', values, defaultValue: typeof d === 'number' ? d : undefined, ...(unknown.length ? { computed: unknown } : {}) });
        for (const k of o.fields.keys()) if (!(MAP_OPTION_KEYS as readonly string[]).includes(k)) info.unknownKeys.push(`${k} (in an option)`);
      } else if (o && typeof o === 'object' && 'ref' in o && CORE_OPTIONS[o.ref]) {
        const core = CORE_OPTIONS[o.ref]!;
        info.options.push({ name: core.name, values: Array.from({ length: core.values }, (_, i) => String(i + 1)), core: true });
      } else info.computedOptions++;
    }
  } else if (custom !== undefined && custom !== null) info.computedOptions++;
  const dlc = table.fields.get('RequiredDLC');
  if (isTable(dlc)) {
    for (const v of dlc.list) if (typeof v === 'string') info.requiredDlc.push(v);
    if (dlc.list.some(isComputed)) info.computed = [...computed, 'RequiredDLC'];
  }
  else if (typeof dlc === 'string') info.requiredDlc.push(dlc);
  return info;
}

/**
 * Whether every block and bracket the script opens is closed. One cut short stops inside a function or a table, and the
 * game runs none of it.
 */
export function scriptIsWhole(script: string): boolean {
  let blocks = 0;
  let brackets = 0;
  for (const t of tokenize(script)) {
    if (t.t === 'name' && BLOCK_WORDS.includes(t.v)) blocks++;
    else if (t.t === 'name' && (t.v === 'end' || t.v === 'until')) blocks--;
    else if (t.t === 'op' && '([{'.includes(t.v)) brackets++;
    else if (t.t === 'op' && ')]}'.includes(t.v)) brackets--;
    if (blocks < 0 || brackets < 0) return false;
  }
  return blocks === 0 && brackets === 0;
}

/** What is said of a script that is not whole. */
export const openEndWords = (name: string): string =>
  `${name} may not work in the game: it opens a part it never closes, as a script cut short does, and the game would run none of it.`;

/** A required download by the id a script writes, or undefined for one the game does not have. */
const requiredPackage = (id: string) => DLC_PACKAGES.find((p) => cleanGuid(p.guid).replace(/-/g, '') === cleanGuid(id).replace(/-/g, ''));

/**
 * Keys the program does not read but that do no harm: the game's own scripts set SortIndex (14 of them), and setup
 * orders the scripts by name anyway. Not warned about.
 */
const HARMLESS_KEYS = new Set(['SortIndex']);

/** One line of what setup will show, with the warnings about that line beside it. */
interface SetupLine { text: string; warnings: string[] }

/**
 * What setup will show, in words, a line each, each with its own warnings (plain words: a key of the script is named
 * only where the script must be changed at that key). The script still loads with any of them.
 */
export function mapScriptLines(info: MapScriptInfo): SetupLine[] {
  if (info.missing) return [{
    text: '5CAM cannot find the part of this script that tells setup about the map.',
    warnings: ['This file does not hold the part that tells setup about the map. If it is a helper for another map script, set “Use as” to “Supporting file”. If it takes that part from another file, leave it as the map and check that setup lists it.'],
  }];
  if (!info.readable) return [{ text: '5CAM cannot read what this script tells setup: the script works it out when the game runs.', warnings: [] }];
  const keyWarning = (what: 'name' | 'description', text: string | undefined) =>
    text && /^TXT_KEY_[A-Z0-9_]+$/.test(text) && !isGameTextKey(text)
      ? [`The map’s ${what} is the name of a text the game does not have (${text}): setup shows the key itself. Write the words in the script instead.`]
      : [];
  const later = 'worked out when the game runs';
  const unknown = (key: string) => !!info.computed?.includes(key);
  const lines: SetupLine[] = [{
    text: `Name: ${unknown('Name') ? later : info.name || '(none)'}`,
    warnings: unknown('Name') ? [] : info.name ? keyWarning('name', info.name) : ['The script gives the map no name: setup lists it without one. Give it a name in the script.'],
  }];
  if (info.description) lines.push({ text: `Description: ${info.description}`, warnings: keyWarning('description', info.description) });
  else if (unknown('Description')) lines.push({ text: `Description: ${later}`, warnings: [] });
  const modes = [
    { key: 'SupportsSinglePlayer', words: 'single player', on: info.singlePlayer },
    { key: 'SupportsMultiplayer', words: 'multiplayer', on: info.multiplayer },
  ];
  const named = (which: typeof modes) => which.map((m) => m.words).join(' and ');
  const unsure = modes.filter((m) => unknown(m.key));
  const offered = modes.filter((m) => !unsure.includes(m) && m.on !== false);
  const off = modes.filter((m) => !unsure.includes(m) && m.on === false);
  if (off.length === modes.length) lines.push({
    text: 'Offered for no game: both kinds are off',
    warnings: ['The script turns the map off for both single player and multiplayer, so no player is offered it. Turn on at least one of them in the script.'],
  });
  else lines.push({
    text: [
      ...(offered.length ? [`Offered for ${named(offered)}`] : unsure.length ? off.map((m) => `Not offered for ${m.words}`) : []),
      ...(unsure.length ? [`Whether it is offered for ${named(unsure)} is ${later}`] : []),
    ].join('. '),
    warnings: [],
  });
  info.options.forEach((o, i) => {
    if (o.core) {
      lines.push({ text: `Option: ${o.name} (the game’s own)`, warnings: [] });
      return;
    }
    const notKnown = (key: string) => !!o.computed?.includes(key);
    const label = o.name || `Option ${i + 1}`;
    const name = o.name || (notKnown('Name') ? `(name ${later})` : '(no name)');
    const warnings: string[] = [];
    if (!o.name && !notKnown('Name')) warnings.push(`This option has no name: setup calls it “Option ${i + 1}”.`);
    if (o.values.length > 0 && o.defaultValue === undefined && !notKnown('DefaultValue')) warnings.push(`The option “${label}” does not say which value it starts on. Give it the number of that value.`);
    if (o.values.length > 0 && o.defaultValue !== undefined && (!Number.isInteger(o.defaultValue) || o.defaultValue < 1 || o.defaultValue > o.values.length))
      warnings.push(`The option “${label}” starts on value ${o.defaultValue}, but it has ${o.values.length} value${o.values.length === 1 ? '' : 's'}: use a number from 1 to ${o.values.length}.`);
    const text = notKnown('Values')
      ? `Option: ${name}, values ${later}`
      : o.values.length === 0
        ? `Option: ${name}, a tick box`
        : `Option: ${name}, ${plural(o.values.length, 'value', 'values')}${o.defaultValue !== undefined ? `, starts on ${o.values[o.defaultValue - 1] ?? `value ${o.defaultValue}`}` : ''}`;
    lines.push({ text, warnings });
  });
  if (info.computedOptions) lines.push({ text: `${info.computedOptions} more option${info.computedOptions === 1 ? '' : 's'} worked out when the game runs`, warnings: [] });
  for (const id of info.requiredDlc) {
    const p = requiredPackage(id);
    // Unknown until game test G412: no source read shows what the program does with a script's downloads.
    lines.push(p
      ? { text: /* game test G412 */ `Needs ${p.name}. Whether setup offers the map to a player without it is not known.`, warnings: [] }
      : { text: `Needs a download the game does not know (${id})`, warnings: [`The script asks for a download that is not one of the game’s expansions or packs (${id}). Check the id in the script.`] });
  }
  if (unknown('RequiredDLC')) lines.push({ text: `Needs downloads ${later}`, warnings: [] });
  const ignored = info.unknownKeys.filter((k) => !HARMLESS_KEYS.has(k));
  if (ignored.length) lines.push({
    text: `Also in the script: ${ignored.join(', ')}`,
    warnings: ignored.map((k) => k.endsWith(' (in an option)')
      ? `An option in the script has “${k.slice(0, -' (in an option)'.length)}”, which setup does not read: it does nothing.`
      : `The script tells setup “${k}”, which setup does not read: it does nothing.`),
  });
  return lines;
}

/** Every warning about a script's declaration (the script still loads). */
export function mapScriptWarnings(info: MapScriptInfo): string[] {
  return mapScriptLines(info).flatMap((l) => l.warnings);
}
