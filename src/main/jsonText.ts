import { readText } from '../core/fileText';

/**
 * The text of a JSON file a person may have edited. Some editors mark a file's encoding with a byte order mark, and
 * Windows Notepad can save as UTF-16 ("Unicode"): both hold the same project, but `JSON.parse` refuses the mark and
 * UTF-16 read as UTF-8 is noise, so a whole file was taken for a damaged one. The app itself writes UTF-8 with no mark.
 * Whoever shows or saves what it reads asks `readText` itself whether the letters are certain.
 */
export function jsonText(bytes: Uint8Array): string {
  return readText(bytes).text;
}
