/**
 * CSV tables: a general-purpose module, with none of 5CAM's own rules in it. Parse CSV / TSV without a dependency,
 * and write it.
 */
/**
 * csv.ts — a minimal, dependency-free CSV/TSV parser (RFC 4180-ish), and its writer.
 *
 * Handles quoted fields, embedded commas/newlines, doubled quotes ("" → "), and
 * CRLF / bare-CR / LF line endings. It never evaluates content.
 * Pass a delimiter of "\t" for TSV.
 *
 * Blank-line rule: a truly empty physical line is dropped; a line holding an
 * explicit quoted-empty field ("") is preserved as [""], because the quote is
 * content the caller meant.
 */

/**
 * Thrown only in strict mode. `line` is the 1-based physical line the
 * problem is on — for an unterminated quote, the line the quote OPENED on, not the end of
 * the file, because that is where the stray quote is.
 */
export class CsvError extends Error {
  readonly line: number;
  constructor(message: string, line: number) {
    super(`line ${line}: ${message}`);
    this.name = "CsvError";
    this.line = line;
  }
}

export interface CsvOptions {
  /**
   * Refuse malformed quoting instead of absorbing it. Throws `CsvError` for an
   * unterminated quote, a quote that opens mid-field (`a,b"c`) and text after a closing quote
   * (`"a"b`). Off by default.
   */
  strict?: boolean;
}

/** One parsed record and the 1-based physical line it starts on. */
export interface CsvRecord {
  fields: string[];
  line: number;
}

/**
 * Parse CSV/TSV and keep, with each record, the physical line it starts on.
 * A single leading BOM is stripped. Use this whenever a caller reports a position
 * back to a person: record index + 1 is NOT the file line once a blank line is
 * dropped or a quoted field spans lines.
 */
export function parseCsvRecords(
  text: string,
  delimiter = ",",
  options: CsvOptions = {},
): CsvRecord[] {
  return parse(text, delimiter, true, flag(checkOptions(options).strict, "strict"));
}

/** Parse CSV/TSV into rows of fields. A leading BOM is kept in the first field. */
export function parseCsv(text: string, delimiter = ",", options: CsvOptions = {}): string[][] {
  return parse(text, delimiter, false, flag(checkOptions(options).strict, "strict")).map((r) => r.fields);
}

function checkOptions<T extends object>(options: T): T {
  if (typeof options !== "object" || options === null) {
    throw new TypeError(`options must be an object, got ${options === null ? "null" : typeof options}`);
  }
  return options;
}

/** An option flag: omitted is false; anything but `true` or `false` (`1`, `"false"`, `null`) is a
 * `TypeError`, where `=== true` would read `"true"` as false. */
function flag(value: unknown, name: string): boolean {
  if (value === undefined) return false;
  if (typeof value !== "boolean") {
    const got = value === null ? "null" : typeof value;
    throw new TypeError(`${name} must be true or false, got ${got}`);
  }
  return value;
}

/** One character (one code point, so an emoji counts as one) other than `"`, CR, LF or
 * U+FEFF, and never half a surrogate pair, or a `RangeError` — for the parsers and the writer
 * alike (a parser delimiter it could never match split nothing, silently). U+FEFF is refused
 * because `parseCsvRecords` strips one at the start as a BOM: a row starting with an empty
 * cell would lose it. */
function checkDelimiter(delimiter: unknown): void {
  const text = typeof delimiter === "string" ? delimiter : ""; // "" is refused below
  const points = Array.from(text);
  const cp = text.codePointAt(0) ?? 0;
  if (
    points.length !== 1 ||
    (cp >= 0xd800 && cp <= 0xdfff) ||
    cp === 0xfeff ||
    delimiter === '"' ||
    delimiter === "\r" ||
    delimiter === "\n"
  ) {
    throw new RangeError(`delimiter must be one character other than '"', CR, LF or U+FEFF`);
  }
}

function parse(text: string, delimiter: string, stripBom: boolean, strict: boolean): CsvRecord[] {
  checkDelimiter(delimiter);
  const records: CsvRecord[] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  let sawAny = false; // did this physical line contain any content / quote / delimiter?
  let line = 1; // the physical line the cursor is on
  let start = 1; // the physical line the current record started on
  let quoteLine = 0; // strict: the line the open quote started on
  let closed = false; // strict: the current field's quoted part has closed
  let i = stripBom && text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const endRow = () => {
    if (sawAny || row.length > 0) {
      row.push(field);
      records.push({ fields: row, line: start });
    }
    field = "";
    row = [];
    sawAny = false;
    closed = false;
  };
  while (i < text.length) {
    const c = text[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        closed = true;
        i++;
        continue;
      }
      // A newline inside a quoted field is content, but it is still a physical line.
      // CRLF counts once: the LF of a CR-LF pair was counted at the CR.
      if (c === "\r" || (c === "\n" && text[i - 1] !== "\r")) line++;
      field += c;
      i++;
      continue;
    }
    if (c === '"') {
      // Strict: a quote opens a field only at its start. Anywhere else the permissive
      // parser DROPS it and absorbs what follows — how `Al"ice` swallows the file.
      // (Never just after a closing quote: that pair is a `"`.)
      if (strict && field.length > 0) {
        throw new CsvError(
          "a quote in the middle of an unquoted field (quote the whole field, and double the quote)",
          line,
        );
      }
      inQuotes = true;
      quoteLine = line;
      sawAny = true;
      i++;
    } else if (c === delimiter || (delimiter.length === 2 && text.startsWith(delimiter, i))) {
      sawAny = true;
      row.push(field);
      field = "";
      closed = false;
      i += delimiter.length;
    } else if (c === "\n" || c === "\r") {
      endRow(); // LF, bare CR and CRLF each terminate a record
      i += c === "\r" && text[i + 1] === "\n" ? 2 : 1;
      line++;
      start = line; // a dropped blank line moves the next record's start on too
    } else {
      if (strict && closed) {
        throw new CsvError("text after a quoted field's closing quote", line);
      }
      sawAny = true;
      field += c;
      i++;
    }
  }
  if (strict && inQuotes) {
    throw new CsvError(
      "unterminated quote: the input ends inside a quoted field that opened on this line",
      quoteLine,
    );
  }
  if (sawAny || field.length > 0 || row.length > 0) endRow();
  return records;
}

// ── Writing ─────────────────────────────────────────────────────

/** One cell for `formatCsv`. `null` / `undefined` write as an empty field. */
export type CsvCell = string | number | null | undefined;

export interface CsvWriteOptions {
  /** One character, not `"`, CR, LF or U+FEFF. Default `","`; `"\t"` for TSV. */
  delimiter?: string;
  /** Record terminator. Default `"\r\n"` (RFC 4180). A trailing one is always written. */
  lineEnding?: "\r\n" | "\n";
  /** Prefix U+FEFF, which Excel reads as "this file is UTF-8". Default false. */
  bom?: boolean;
  /**
   * Neutralise spreadsheet formula prefixes: a STRING cell starting with
   * `=`, `+`, `-`, `@`, tab or CR is written with a leading `'`, so a spreadsheet shows it
   * as text instead of evaluating it. Number cells are never touched. Off by default
   * because it changes the data: turn it on when the file will be opened in a
   * spreadsheet and any cell holds text someone else wrote.
   */
  guardFormulas?: boolean;
}

/** The prefixes OWASP lists for CSV injection. Nothing more is claimed. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Serialise rows to CSV/TSV. The inverse of `parseCsvRecords`: for rows of strings,
 * `parseCsvRecords(formatCsv(rows)).map((r) => r.fields)` gives the rows back (without
 * the guard — a guarded cell comes back with its `'`).
 *
 * A field is quoted when it holds the delimiter, a quote, CR or LF; quotes are doubled.
 * A row that is one empty field is written `""`, because a truly empty line is dropped
 * by the parser. Throws `RangeError` for a row with no fields (no CSV line means that),
 * a non-finite number, a bad delimiter or a bad `lineEnding`; `TypeError` for a cell of another type.
 */
export function formatCsv(
  rows: readonly (readonly CsvCell[])[],
  options: CsvWriteOptions = {},
): string {
  const bom = flag(checkOptions(options).bom, "bom");
  const guard = flag(options.guardFormulas, "guardFormulas");
  const delimiter = options.delimiter ?? ",";
  checkDelimiter(delimiter);
  const eol = options.lineEnding ?? "\r\n";
  if (eol !== "\r\n" && eol !== "\n") throw new RangeError('lineEnding must be "\\r\\n" or "\\n"');
  const out: string[] = [];
  if (!Array.isArray(rows)) throw new TypeError("rows must be an array of rows");
  // By index: forEach and map skip a hole, which would lose the record.
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) throw new TypeError(`row ${r} is not an array`);
    if (row.length === 0) {
      throw new RangeError(`row ${r} has no fields; a CSV line cannot express that`);
    }
    const fields: string[] = [];
    for (let c = 0; c < row.length; c++) fields.push(formatCell((row as readonly CsvCell[])[c], r, c, delimiter, guard));
    out.push(fields.length === 1 && fields[0] === "" ? '""' : fields.join(delimiter));
  }
  return (bom ? "\ufeff" : "") + out.map((line) => line + eol).join("");
}

function formatCell(
  cell: CsvCell,
  r: number,
  c: number,
  delimiter: string,
  guard: boolean,
): string {
  let text: string;
  if (cell === null || cell === undefined) {
    text = "";
  } else if (typeof cell === "number") {
    if (!Number.isFinite(cell)) {
      throw new RangeError(`row ${r}, field ${c}: ${String(cell)} is not a finite number`);
    }
    text = String(cell); // a number is never a formula, so never guarded
  } else if (typeof cell === "string") {
    text = guard && FORMULA_START.test(cell) ? `'${cell}` : cell;
  } else {
    throw new TypeError(`row ${r}, field ${c}: expected string, number, null or undefined, got ${typeof cell}`);
  }
  // A leading U+FEFF is quoted too: unquoted at the start of the file, the parser would
  // strip it as a BOM.
  const needsQuotes =
    text.includes(delimiter) ||
    text.includes('"') ||
    text.includes("\r") ||
    text.includes("\n") ||
    text.startsWith("\uFEFF");
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}
