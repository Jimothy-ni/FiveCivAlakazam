/**
 * Steam's libraryfolders.vdf may hold `//` line comments. A commented-out library (an old drive still
 * on disk) must not be read as a library, and must never come before the live one. A `//` inside a quoted value (a
 * network path, a URL-like folder name) is part of the value, not a comment.
 */

import { describe, expect, it } from 'vitest';
import { parseLibraryFolders } from '../src/main/civ5Mods';

describe('commented-out Steam libraries are ignored', () => {
  it('skips a commented path before a live one (current format)', () => {
    expect(parseLibraryFolders('// "path" "/old"\n"path" "/current"', 'linux')).toEqual(['/current']);
  });

  it('skips a comment after a value on the same line, and a commented block entry', () => {
    const vdf = [
      '"libraryfolders"',
      '{',
      '\t"0"',
      '\t{',
      '\t\t"path"\t\t"/home/me/.local/share/Steam" // the main one',
      '\t\t// "path"\t\t"/mnt/retired"',
      '\t}',
      '\t"1" { "path" "/mnt/games" }',
      '}',
    ].join('\n');
    expect(parseLibraryFolders(vdf, 'linux')).toEqual(['/home/me/.local/share/Steam', '/mnt/games']);
  });

  it('keeps // inside a quoted value, and escaped quotes and backslashes', () => {
    expect(parseLibraryFolders('"path" "//server/share/Steam"', 'linux')).toEqual(['//server/share/Steam']);
    expect(parseLibraryFolders('"path" "/mnt/a \\"b\\" // c"', 'linux')).toEqual(['/mnt/a "b" // c']);
    expect(parseLibraryFolders('"path" "D:\\\\Games//Steam" // old: "path" "E:\\\\Old"', 'win32')).toEqual(['D:\\Games//Steam']);
  });

  it('skips a commented legacy entry ("1" "D:\\\\...")', () => {
    const vdf = '"LibraryFolders"\n{\n//\t"1"\t\t"D:\\\\OldLibrary"\n\t"2"\t\t"E:\\\\SteamLibrary"\n}';
    expect(parseLibraryFolders(vdf, 'win32')).toEqual(['E:\\SteamLibrary']);
  });
});
