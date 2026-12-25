/**
 * One check for the characters a text of the mod cannot hold (src/core/validate/characters.ts):
 * one message, the true consequence, the place in visible characters, every text the mod writes.
 */
import { describe, expect, it } from 'vitest';
import { badCharacter, characterProblem, printable } from '../src/core/validate/characters';
import { newCivilization, newProject, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { renderModinfo } from '../src/core/modinfo';

describe('the one character check', () => {
  it('counts the place in characters as a reader sees them, not in UTF-16 units', () => {
    expect(badCharacter('😀😀a\u0001', false)).toEqual({ at: 4, codePoint: 1, kind: 'control' });
    expect(printable('a\u0001b\tc')).toBe('a�b�c');
  });

  it('says what each is, and never calls a broken pair or a non-character "invisible"', () => {
    expect(characterProblem('Help text', 'x\uD800y', false)).toMatch(/at character 2, has a broken character \(U\+D800\), half of an emoji or a rare letter \(“x�y”\), which would be dropped when the mod is written/);
    expect(characterProblem('Help text', 'x￾', false)).toMatch(/at character 2, has the code U\+FFFE \(not a character\)/);
    expect(characterProblem('Help text', 'x\uD800y', false)).not.toMatch(/invisible/);
    // A tab or line break is fine in a text of several lines, not in a name.
    expect(characterProblem('Help text', 'a\nb', false)).toBeUndefined();
    expect(characterProblem('Name', 'a\nb', true)).toMatch(/, at character 2, has a line break .*which a name cannot have/);
  });

  it('covers the mod’s own properties, which the .modinfo writer would otherwise drop silently', () => {
    const p = newProject('Mod', 'Me\u0002');
    p.properties.teaser = 'Adds\u0007 things.';
    p.properties.description = 'Line one.\nLine two￿.';
    const fields = validateProject(p)
      .filter((i) => /^Mod properties: the box/.test(i.message))
      .map((i) => i.field)
      .sort();
    expect(fields).toEqual(['authors', 'description', 'teaser']);
    // What it would have done: dropped them.
    expect(renderModinfo({ properties: p.properties, files: [], updateDatabase: [] })).toContain('<Teaser>Adds things.</Teaser>');
  });

  it('reports each box once, with one message, with no capital in mid-sentence grammar', () => {
    const civ = newCivilization('Atlantis');
    civ.texts = { ...civ.texts, Adjective: 'Atlan\u0001tean' };
    civ.lists = { ...civ.lists, Civilization_CityNames: { added: [{ CityName: 'Tide\tReach' }] }, Civilization_SpyNames: { added: [{ SpyName: 'Half\uDC00' }] } };
    const u = newUnit('Ok\u0003');
    const p = newProject('Mod', 'Me');
    p.components.push(civ, u);
    const said = validateProject(p).filter((i) => /the box “/.test(i.message));
    expect(said.map((i) => i.field).sort()).toEqual(['Civilization_CityNames', 'Civilization_SpyNames', 'name', 'texts.Adjective']);
    expect(said.find((i) => i.field === 'texts.Adjective')!.message).toMatch(/^“Atlantis”: the box “Adjective”, at character 6, has an invisible control character \(U\+0001\) \(“Atlan�tean”\), which would be dropped when the mod is written\. Retype it\.$/);
    expect(said.find((i) => i.field === 'name')!.message).toMatch(/^“Ok�”: the box “/);
  });
});

describe('what the character check says of a character', () => {
  it('gives the Windows file-name reason only for C0 controls; DEL, non-characters and half pairs get their own', () => {
    expect(characterProblem('Mod name', 'a\u0001', true, true)).toMatch(/which a file or folder name cannot have on Windows/);
    expect(characterProblem('Mod name', 'a\uFFFF', true, true)).toMatch(/the code U\+FFFF \(not a character\).*which would be dropped when the mod is written/);
    expect(characterProblem('Mod name', 'a\uD800', true, true)).toMatch(/which would be dropped when the mod is written/);
    expect(characterProblem('Mod name', 'a\u007F', true, true)).toMatch(/invisible control character \(U\+007F\).*which a name cannot have/);
  });

  it('has one "which" clause, and shows a text’s allowed line breaks as they are', () => {
    const m = characterProblem('Description', 'Line one.\nLine\u0002 two.', false)!;
    expect(m.match(/\bwhich\b/g)).toHaveLength(1);
    expect(m).toContain('“Line one.\nLine� two.”');
  });
});
