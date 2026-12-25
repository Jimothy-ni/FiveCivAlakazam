/** A name that starts with "The" (or "A") never gets a second article, in the exported text, the summary or a sentence. */
import { expect, it } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { empireName, withArticle, withThe } from '../src/core/format';
import { generateMod } from '../src/core/generate';
import type { ModComponent, Translation } from '../src/core/types';
import { validateProject } from '../src/core/validate';

const words = (c: ModComponent) => {
  const p = newProject('Names', 'T');
  p.components = [c];
  const g = generateMod(p);
  return { files: g.files.map((f) => f.content).join('\n'), said: g.explain.flatMap((e) => e.details).join(' ') };
};

it('adds an article only to a name without one', () => {
  expect([withThe('Atlantis'), withThe('The Elves'), withThe('the Elves', 'The'), withThe('Thebes', 'The')]).toEqual(['the Atlantis', 'The Elves', 'the Elves', 'The Thebes']);
  expect([withArticle('Farm'), withArticle('The Dyke'), withArticle('A Long Wall'), withArticle('Anvil')]).toEqual(['a Farm', 'The Dyke', 'A Long Wall', 'an Anvil']);
  expect([empireName('Atlantis'), empireName('The Storm Clan')]).toEqual(['Atlantis Empire', 'Storm Clan Empire']);
});

it('a civilization called "The …" with no full name', () => {
  const w = words(newCivilization('The Storm Clan'));
  expect(w.files).toContain('<Text>Storm Clan Empire</Text>');
  expect(w.said).toContain('full name Storm Clan Empire; adjective Storm Clan.');
  expect(`${w.files} ${w.said}`).not.toMatch(/\bthe the\b/i);
});

it('an improvement called "The …"', () => {
  const w = words(newImprovement('The Dyke'));
  expect(w.files).toContain('Build The Dyke.');
  expect(w.files).not.toMatch(/\b(?:a|an|the) the\b/i);
});

/** What validation says of an item's article, by its box. */
const said = (c: ModComponent) => {
  const p = newProject('Names', 'T');
  p.components = [c];
  return validateProject(p).filter((i) => i.message.includes('The player would read')).map((i) => `${i.field}: ${i.message}`);
};

it('a name typed with “The” where the game’s sentences add one: what the player would read', () => {
  const civ = newCivilization('The Elves');
  expect(said(civ)).toEqual([]);
  civ.texts = { ...civ.texts, Description: 'The Elven Empire', Adjective: 'The Elven' };
  const [full, adjective] = said(civ);
  expect(full).toContain('texts.Description: ');
  expect(full).toContain('“The flame of the The Elven Empire, once extinguished, burns again”. Make it “Elven Empire”.');
  expect(adjective).toContain('texts.Adjective: ');
  for (const [c, words] of [[newUnit('The Guard'), 'access to the The Guard'], [newBuilding('The Altar'), 'construct the The Altar'], [newResource('A Pearl'), 'improve the A Pearl'], [newImprovement('The Dyke'), 'from the The Dyke']] as const) {
    expect(said(c).join(), c.name).toContain(`name: “${c.name}”`);
    expect(said(c).join(), c.name).toContain(words);
  }
  // The game's own: "The Wheel".
  expect(said(newTechnology('The Loom'))).toEqual([]);
});

it('a change that renames a game item is checked too, on its own box', () => {
  const t = newTweak('Louder');
  t.area = 'unit';
  t.row = { existing: 'UNIT_WARRIOR' };
  t.texts = { Description: 'The Brute' };
  expect(said(t).join()).toMatch(/^texts\.Description: .*access to the The Brute/);
});

it.each([
  ['fr_FR', { gender: 'masculine' }, 'Le pôle Nord', '“Le Le pôle Nord”'],
  ['fr_FR', { gender: 'masculine', article: 'none' }, 'Le pôle Nord', undefined],
  ['fr_FR', { gender: 'masculine' }, 'Pôle Nord', undefined],
  ['fr_FR', { gender: 'masculine' }, 'Lesotho', undefined],
  ['fr_FR', { gender: 'feminine', plural: true }, 'Les Elfes', '“Les Les Elfes”'],
  ['es_ES', { gender: 'masculine' }, 'El Polo Norte', undefined],
  ['es_ES', { gender: 'masculine', plural: true }, 'Los elfos', '“Los Los elfos”'],
  ['de_DE', { gender: 'masculine' }, 'Der Nordpol', undefined],
  ['de_DE', { gender: 'feminine' }, 'Die Mark', '“Die Die Mark”'],
  ['it_IT', { gender: 'masculine' }, 'Il Polo Nord', undefined],
] as const)('a civilization’s name in %s, %o: %s', (code, grammar: { gender: string; article?: string; plural?: boolean }, words, read) => {
  const civ = newCivilization('The North Pole');
  const t: Translation = { key: 'TXT_KEY_CIVILIZATION_{ITEM}_SHORT_DESC', of: 'The North Pole', words: { [code]: words }, gender: { [code]: grammar.gender } };
  if (grammar.article) t.article = { [code]: grammar.article };
  if (grammar.plural) t.plural = { [code]: true };
  civ.translations = [t];
  if (read) expect(said(civ).join()).toContain(read);
  else expect(said(civ)).toEqual([]);
});
