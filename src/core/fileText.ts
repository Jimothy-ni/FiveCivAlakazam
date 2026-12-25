/**
 * The text of a file a person, or a program of theirs, may have saved: which characters its bytes stand for. A byte
 * order mark, or the zero bytes of its first two letters, says UTF-16; everything else is UTF-8 unless its bytes cannot
 * be. Nothing is lost unseen: `doubt` says when the letters are not certain. Browser-safe.
 */

interface FileText {
  text: string;
  /**
   * `oldEncoding`: not UTF-8, so read as Western European text (Windows-1252), which gives every byte a letter, though
   * perhaps not the one it was saved as. `damaged`: UTF-8 with bytes that are no letter, each shown as �.
   */
  doubt?: 'oldEncoding' | 'damaged';
}

/** UTF-16 when that is certain: its mark, or a first and second letter each with a zero byte (`<?`, `{` and a line break). */
export function utf16Of(b: Uint8Array): 'utf-16le' | 'utf-16be' | undefined {
  if (b[0] === 0xff && b[1] === 0xfe) return 'utf-16le';
  if (b[0] === 0xfe && b[1] === 0xff) return 'utf-16be';
  if (b.length < 4) return undefined;
  if (b[0] && !b[1] && b[2] && !b[3]) return 'utf-16le';
  if (!b[0] && b[1] && !b[2] && b[3]) return 'utf-16be';
  return undefined;
}

export function readText(bytes: Uint8Array): FileText {
  // The decoder drops the mark.
  const wide = utf16Of(bytes);
  if (wide) return { text: new TextDecoder(wide).decode(bytes) };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    // Not whole UTF-8.
  }
  const text = new TextDecoder('utf-8').decode(bytes);
  // Letters of an old encoding hardly ever read as UTF-8 by chance: more of those than of bytes that are no letter
  // means UTF-8 with a few damaged bytes.
  let letters = 0;
  let broken = 0;
  for (const ch of text) {
    if (ch === '\ufffd') broken++;
    else if (ch > '\x7f') letters++;
  }
  return letters > broken ? { text, doubt: 'damaged' } : { text: new TextDecoder('windows-1252').decode(bytes), doubt: 'oldEncoding' };
}

/** What a person is told of a project file whose letters are not certain; `null` when they are. */
export function letterNote(doubt: FileText['doubt']): string | null {
  if (doubt === 'oldEncoding') return 'the file was not saved as UTF-8, as 5CAM saves it, so letters with accents and other special characters may be wrong: check the names and texts';
  if (doubt === 'damaged') return 'some letters in the file were damaged and now show as �: write them again in the names and texts';
  return null;
}
