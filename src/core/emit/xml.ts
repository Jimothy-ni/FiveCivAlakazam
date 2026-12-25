/**
 * Emitter for Civ V "GameData" XML update files — the format consumed by
 * <UpdateDatabase> actions in a .modinfo. Browser-safe (no Node imports) so
 * the GUI can render live previews of exactly what will ship in the mod.
 */

type CellValue = string | number | boolean | null;

interface GameDataRow {
  [column: string]: CellValue;
}

export interface GameDataTable {
  name: string;
  rows: GameDataRow[];
  /**
   * Rows of the game's own to delete first, by their key columns
   * (`<Delete Tag="…"/>`): with a row of `rows` for the same key, a game row
   * replaced (a text of the game's the mod rewrites). Inserting a key the game
   * already has would stop the whole file.
   */
  deletes?: GameDataRow[] | undefined;
  /** One line for whoever reads the file, written as a comment above the table. */
  comment?: string | undefined;
}

/**
 * Characters XML 1.0 forbids anywhere in a document (control characters other
 * than tab, newline and carriage return; U+FFFE/U+FFFF; unpaired surrogates).
 * One of them makes the game's parser reject the whole file, so they are
 * dropped rather than escaped — XML has no escape for them.
 */
// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Remove the characters XML 1.0 cannot carry (see {@link INVALID_XML_CHARS}). */
export function stripInvalidXmlChars(value: string): string {
  return value.replace(INVALID_XML_CHARS, '');
}

/**
 * Text safe inside an XML comment: escaped, and with no `--` (which ends the
 * comment early and makes the whole file unreadable) and no trailing `-`.
 */
function xmlCommentText(value: string): string {
  let text = escapeXml(value);
  while (text.includes('--')) text = text.replace(/--/g, '- -');
  return text.endsWith('-') ? `${text} ` : text;
}

export function escapeXml(value: string): string {
  return stripInvalidXmlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cellToText(value: Exclude<CellValue, null>): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  return escapeXml(value);
}

/**
 * Render a list of tables into one GameData XML document. Null cells are
 * omitted so the game's column defaults apply. Tables with the same name are
 * merged in order.
 */
export function renderGameDataXml(tables: GameDataTable[], headerComment?: string): string {
  const merged = new Map<string, GameDataRow[]>();
  const deletes = new Map<string, GameDataRow[]>();
  const comments = new Map<string, string[]>();
  for (const t of tables) {
    if (t.rows.length === 0 && !t.deletes?.length) continue;
    const rows = merged.get(t.name) ?? [];
    rows.push(...t.rows);
    merged.set(t.name, rows);
    if (t.comment) comments.set(t.name, [...(comments.get(t.name) ?? []), t.comment]);
    if (t.deletes?.length) deletes.set(t.name, [...(deletes.get(t.name) ?? []), ...t.deletes]);
  }

  const lines: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];
  if (headerComment) {
    for (const c of headerComment.split('\n')) lines.push(`<!-- ${xmlCommentText(c)} -->`);
  }
  lines.push('<GameData>');
  for (const [name, rows] of merged) {
    // Localization rows ship as <Row Tag="…"><Text>…</Text></Row> — the form
    // ModBuddy produces.
    const tagAsAttribute = name.startsWith('Language_');
    for (const c of comments.get(name) ?? []) lines.push(`\t<!-- ${xmlCommentText(c)} -->`);
    lines.push(`\t<${name}>`);
    for (const key of deletes.get(name) ?? []) {
      const attrs = Object.entries(key).filter(([, v]) => v !== null && v !== undefined) as [string, Exclude<CellValue, null>][];
      lines.push(`\t\t<Delete ${attrs.map(([col, v]) => `${col}="${cellToText(v)}"`).join(' ')}/>`);
    }
    for (const row of rows) {
      const entries = Object.entries(row).filter(([, v]) => v !== null && v !== undefined) as [string, Exclude<CellValue, null>][];
      const tagEntry = tagAsAttribute ? entries.find(([col]) => col === 'Tag') : undefined;
      if (tagEntry) {
        lines.push(`\t\t<Row Tag="${cellToText(tagEntry[1])}">`);
      } else {
        lines.push('\t\t<Row>');
      }
      for (const [col, value] of entries) {
        if (col === tagEntry?.[0]) continue;
        lines.push(`\t\t\t<${col}>${cellToText(value)}</${col}>`);
      }
      lines.push('\t\t</Row>');
    }
    lines.push(`\t</${name}>`);
  }
  lines.push('</GameData>');
  lines.push('');
  return lines.join('\n');
}
