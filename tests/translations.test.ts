/**
 * An item's words in the game's other languages: src/core/languages.ts, the rows
 * generate/index.ts writes (XML/GameTextTranslations.xml, every text in every language), the checks of
 * validate/translations.ts, the load check of migrate.ts, and the example that shows it (Frontier Folk). The game's
 * lookup itself (CvLocalizationWin32Final Release.dll) is run on a stand-in localization database below.
 */

import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { newCivilization, newEra, newLeagueName, newProject, newTweak, newUnit } from '../src/core/factory';
import { generateMod, roleKey, TRANSLATIONS_FILE } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { loadProject } from '../src/core/migrate';
import { FIXTURE_PROJECTS } from './support/fixtureProjects';
import {
  GAME_LANGUAGES,
  markupDifferences,
  reviewedTranslation,
  samePlaceholders,
  shaped,
  textPlaceholders,
  withoutTranslation,
  withTranslation,
  writtenTranslation,
} from '../src/core/languages';
import { itemTranslatables } from '../src/core/translationTexts';
import type { ModComponent, ModProject, Translation, TweakComponent } from '../src/core/types';
import { applyUpdateFiles, freshRealDb } from './support/civ5dbState';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Words', 'Test');
  p.components.push(...components);
  return p;
};
const translationsFile = (p: ModProject) => generateMod(p).files.find((f) => f.path === TRANSLATIONS_FILE)?.content;
const warnings = (p: ModProject) => validateProject(p).filter((i) => i.field?.startsWith('translations'));
/** The rows of one language's table in the translations file, by tag. */
function rowsOf(xml: string, table: string): Map<string, { Text: string; Gender?: string; Plurality?: string }> {
  const block = new RegExp(`<${table}>([\\s\\S]*?)</${table}>`).exec(xml)?.[1] ?? '';
  const out = new Map<string, { Text: string; Gender?: string; Plurality?: string }>();
  for (const m of block.matchAll(/<Row Tag="([^"]+)">([\s\S]*?)<\/Row>/g)) {
    const cell = (c: string) => new RegExp(`<${c}>([\\s\\S]*?)</${c}>`).exec(m[2]!)?.[1];
    out.set(m[1]!, { Text: cell('Text') ?? '', ...(cell('Gender') ? { Gender: cell('Gender')! } : {}), ...(cell('Plurality') ? { Plurality: cell('Plurality')! } : {}) });
  }
  return out;
}
const ranger = (translations?: ModComponent['translations']) => {
  const unit = newUnit('Ranger');
  unit.row = { ...unit.row, new: 'UNIT_MUSKETMAN' };
  unit.texts = { Help: 'Gains {1_Num} [ICON_GOLD] Gold.' };
  unit.translations = translations;
  return unit;
};
/** A help text's translation as the editor keeps it: the same for its blank Strategy and Civilopedia texts, which repeat it. */
const helpRoles = (t: Omit<Translation, 'key'>): Translation[] => ['HELP', 'STRATEGY', 'PEDIA'].map((r) => ({ ...t, key: `TXT_KEY_UNIT_{ITEM}_${r}` }));
const change = (area: TweakComponent['area'], row: string, texts: Record<string, string>): TweakComponent => ({ ...newTweak(), area, row: { existing: row }, texts });

describe('the game’s languages', () => {
  it('are the nine Brave New World ships beside English, each with the table its schema names', () => {
    expect(GAME_LANGUAGES.map((l) => l.code)).toEqual(['fr_FR', 'de_DE', 'es_ES', 'it_IT', 'pl_PL', 'ru_RU', 'ja_JP', 'ko_KR', 'zh_Hant_HK']);
    expect(GAME_LANGUAGES.map((l) => l.table)).toContain('Language_ZH_HANT_HK');
  });

  it('compares the value parts of a text by what is before a “:”, nested grammar by its outer part', () => {
    expect(textPlaceholders('{1_Num} points for {2_CivName:the}')).toEqual(['1_Num', '2_CivName']);
    expect(textPlaceholders('{@2: gender feminine?{@2}; other?x;}{2_CivName:textkey}')).toEqual(['2_CivName', '@2']);
    expect(samePlaceholders('{1_Num} points for {2_CivName:the}', '{2_CivName:le} gagne {1_Num} points')).toBe(true);
    expect(samePlaceholders('{1_Num} points', 'points')).toBe(false);
    expect(samePlaceholders('{1_Num} points', '{1_Num points')).toBe(false);
  });

  it('a softer check: icons, colours left open and line breaks', () => {
    expect(markupDifferences('[COLOR_POSITIVE_TEXT]+2[ENDCOLOR] [ICON_GOLD] Gold', '+2 Or')).toEqual([expect.stringMatching(/its icons \(\[ICON_GOLD\]/)]);
    expect(markupDifferences('[COLOR_POSITIVE_TEXT]+2[ENDCOLOR]', '[COLOR_POSITIVE_TEXT]+2')).toEqual([expect.stringMatching(/where its colours end/)]);
    expect(markupDifferences('a[NEWLINE]b', 'a b')).toEqual([expect.stringMatching(/line breaks \(1 in the English\)/)]);
    expect(markupDifferences('[ICON_GOLD] Gold', '[ICON_GOLD] Or')).toEqual([]);
  });

  it('writes a translation as its English is made: paragraphs, a part before it, its blanks, its capitals', () => {
    expect(writtenTranslation('Un.\nDeux.\n\nTrois.')).toBe('Un.[NEWLINE]Deux.[NEWLINE][NEWLINE]Trois.');
    expect(shaped('Il faut une caserne.', { before: '[NEWLINE]' })).toBe('[NEWLINE]Il faut une caserne.');
    expect(shaped('[Number] Diète de [city]', { blanks: { '[number]': '{@1_Ordinal}', '[city]': '{@2_CityName}' } })).toBe('{@1_Ordinal} Diète de {@2_CityName}');
    expect(shaped('Arts éclairés', { upper: true }, 'fr_FR')).toBe('ARTS ÉCLAIRÉS');
    expect(shaped('istanbul', { upper: true }, 'tr_TR')).toBe('İSTANBUL');
  });

  it('edits one language of every role of an entry, records its English, and takes out what ends empty', () => {
    let list = withTranslation(undefined, ['A', 'B'], 'Ranger', 'fr_FR', { words: 'Rôdeur' });
    list = withTranslation(list, ['A', 'B'], 'Ranger', 'fr_FR', { gender: 'masculine' });
    expect(list).toEqual([
      { key: 'A', of: 'Ranger', words: { fr_FR: 'Rôdeur' }, gender: { fr_FR: 'masculine' } },
      { key: 'B', of: 'Ranger', words: { fr_FR: 'Rôdeur' }, gender: { fr_FR: 'masculine' } },
    ]);
    expect(reviewedTranslation([{ key: 'A', of: 'Old', words: { fr_FR: 'x' } }], ['A'], 'New')).toEqual([{ key: 'A', of: 'New', words: { fr_FR: 'x' } }]);
    expect(withoutTranslation([{ key: 'A', of: 'x', words: { fr_FR: 'a', pt_BR: 'b' } }], 'A', 'pt_BR')).toEqual([{ key: 'A', of: 'x', words: { fr_FR: 'a' } }]);
    expect(withoutTranslation([{ key: 'A', of: 'x', words: { fr_FR: 'a' } }], 'A')).toBeUndefined();
  });
});

describe('a text’s role', () => {
  it('is its key with the item’s own names as tokens, so a rename or a new prefix keeps it', () => {
    expect(roleKey('TXT_KEY_UNIT_ABC_RANGER_HELP', [['ABC_RANGER', '{ITEM}'], ['RANGER', '{ITEM}'], ['ABC', '{PREFIX}']])).toBe('TXT_KEY_UNIT_{ITEM}_HELP');
    expect(roleKey('TXT_KEY_UNIT_HELP_HELP', [['HELP', '{ITEM}']])).toBe('TXT_KEY_UNIT_{ITEM}_HELP');
    const unit = ranger(helpRoles({ of: 'Gains {1_Num} [ICON_GOLD] Gold.', words: { fr_FR: 'Gagne {1_Num} [ICON_GOLD] or.' } }));
    const before = rowsOf(translationsFile(projectOf(unit))!, 'Language_FR_FR');
    expect(before.get('TXT_KEY_UNIT_RANGER_HELP')!.Text).toBe('Gagne {1_Num} [ICON_GOLD] or.');
    unit.name = 'Scout Rider';
    const p = projectOf(unit);
    p.properties.typePrefix = 'ABC';
    expect(rowsOf(translationsFile(p)!, 'Language_FR_FR').get('TXT_KEY_UNIT_ABC_SCOUT_RIDER_HELP')!.Text).toBe('Gagne {1_Num} [ICON_GOLD] or.');
    expect(warnings(p)).toEqual([]);
  });
});

describe('every text in every language', () => {
  it('writes each text the mod has in all nine tables: its translation with its grammar, else its English', () => {
    const unit = ranger([{ key: 'TXT_KEY_UNIT_{ITEM}', of: 'Ranger', words: { fr_FR: 'Rôdeur', de_DE: 'Waldläufer', ja_JP: 'レンジャー' }, gender: { fr_FR: 'masculine', ja_JP: 'feminine' }, plural: { de_DE: true }, article: { fr_FR: 'none' } }]);
    const xml = translationsFile(projectOf(unit))!;
    const english = generateMod(projectOf(unit)).writtenTexts!;
    for (const l of GAME_LANGUAGES) expect([...rowsOf(xml, l.table).keys()].sort(), l.code).toEqual(english.map((w) => w.tag).sort());
    expect(rowsOf(xml, 'Language_FR_FR').get('TXT_KEY_UNIT_RANGER')).toEqual({ Text: 'Rôdeur', Gender: 'masculine:no_article', Plurality: '1' });
    expect(rowsOf(xml, 'Language_DE_DE').get('TXT_KEY_UNIT_RANGER')).toEqual({ Text: 'Waldläufer', Plurality: '2' });
    // Japanese gives a name no gender: none is written.
    expect(rowsOf(xml, 'Language_JA_JP').get('TXT_KEY_UNIT_RANGER')).toEqual({ Text: 'レンジャー' });
    // Its help text has no translation: its English, in every language.
    expect(rowsOf(xml, 'Language_FR_FR').get('TXT_KEY_UNIT_RANGER_HELP')).toEqual({ Text: 'Gains {1_Num} [ICON_GOLD] Gold.' });
    expect(rowsOf(xml, 'Language_KO_KR').get('TXT_KEY_UNIT_RANGER')).toEqual({ Text: 'Ranger' });
  });

  it('keeps the leading line break of a unit’s requirements line, and a congress name’s blanks', () => {
    const unit = newUnit('Ranger');
    unit.row = { ...unit.row, new: 'UNIT_MUSKETMAN' };
    unit.texts = { Requirements: 'Needs a Barracks nearby.' };
    unit.translations = [{ key: 'TXT_KEY_UNIT_{ITEM}_REQUIREMENTS', of: 'Needs a Barracks nearby.', words: { fr_FR: 'Il faut une caserne.' } }];
    const name = newLeagueName('[number] Moot of [city]');
    const texts = itemTranslatables(name, generateMod(projectOf(name)))!;
    expect(texts[0]).toMatchObject({ of: '[number] Moot of [city]', written: '{@1_Ordinal} Moot of {@2_CityName}' });
    name.translations = [{ key: texts[0]!.keys[0]!, of: '[number] Moot of [city]', words: { fr_FR: '[number] Diète de [city]' } }];
    const p = projectOf(unit, name);
    const fr = rowsOf(translationsFile(p)!, 'Language_FR_FR');
    expect(fr.get('TXT_KEY_UNIT_RANGER_REQUIREMENTS')!.Text).toBe('[NEWLINE]Il faut une caserne.');
    expect([...fr.values()].map((r) => r.Text)).toContain('{@1_Ordinal} Diète de {@2_CityName}');
    expect(warnings(p)).toEqual([]);
  });

  it('a renamed policy branch: its screen title is the name’s translation in capitals, not listed on its own', () => {
    const t = change('policyBranch', 'POLICY_BRANCH_AESTHETICS', { Description: 'Arts' });
    const texts = itemTranslatables(t, generateMod(projectOf(t)))!;
    expect(texts.map((x) => x.of)).toEqual(['Arts']);
    t.translations = [{ key: texts[0]!.keys[0]!, of: 'Arts', words: { fr_FR: 'Arts éclairés' } }];
    const fr = rowsOf(translationsFile(projectOf(t))!, 'Language_FR_FR');
    expect(fr.get('TXT_KEY_POLICY_BRANCH_AESTHETICS_CAP')!.Text).toBe('ARTS ÉCLAIRÉS');
    expect(fr.get('TXT_KEY_POLICY_BRANCH_AESTHETICS_CAP_5CAM_NAME') ?? [...fr.entries()].find(([k]) => k.endsWith('5CAM_NAME'))![1]).toEqual({ Text: 'Arts éclairés' });
    const xml = translationsFile(projectOf(t))!;
    for (const l of GAME_LANGUAGES) expect(xml).toMatch(new RegExp(`<${l.table}>\\n\\t\\t<Delete Tag="TXT_KEY_POLICY_BRANCH_AESTHETICS_CAP"/>`));
  });

  it('a name the game also uses as the adjective is two entries, said so; an era’s name, abbreviation and strategy likewise', () => {
    const civ = newCivilization('Frontier Folk');
    const texts = itemTranslatables(civ, generateMod(projectOf(civ)))!;
    const folk = texts.filter((x) => x.of === 'Frontier Folk');
    expect(folk.map((x) => [x.use, x.shared])).toEqual([['words', true], ['adjective', true]]);
    const era = newEra('Space Age');
    const eraTexts = itemTranslatables(era, generateMod(projectOf(era)))!.filter((x) => x.of === 'Space Age');
    expect(eraTexts.map((x) => x.use).sort()).toEqual(['abbreviation', 'words']);
    // Its name, short name and strategy are the same words used the same way: one entry, three roles.
    expect(eraTexts.find((x) => x.use === 'words')!.keys.length).toBeGreaterThan(1);
  });

  it('applied as the game would: the language tables take the delete and the rows', () => {
    const t = change('historicRanking', 'TXT_KEY_DQ_LEADER_NAME_2', { HistoricLeader: 'Brave' });
    t.translations = [{ key: 'TXT_KEY_DQ_LEADER_NAME_2', of: 'Brave', words: { fr_FR: 'Brave guerrier' } }];
    const p = projectOf(t);
    const db = freshRealDb();
    try {
      const files = generateMod(p).files.filter((f) => f.updateDatabase).map(({ path, content }) => ({ path, content }));
      expect(applyUpdateFiles(db, files)).toEqual([]);
      expect(db.prepare('SELECT Text FROM Language_FR_FR WHERE Tag = ?').all('TXT_KEY_DQ_LEADER_NAME_2')).toEqual([{ Text: 'Brave guerrier' }]);
      expect(db.prepare('SELECT Text FROM Language_ZH_HANT_HK WHERE Tag = ?').all('TXT_KEY_DQ_LEADER_NAME_2')).toEqual([{ Text: 'Brave' }]);
    } finally {
      db.close();
    }
  });
});

/**
 * The game's lookup on a stand-in of its localization database (Civ5LocalizationDatabaseSchema.sql; the view and
 * triggers CivilizationV.exe makes for each installed language; the lookup query of CvLocalizationWin32Final
 * Release.dll), holding, as an English install does, German, French and Chinese rows of a game text. A mod renames
 * the city-state Geneva: whatever the player's language, they see the mod's words, never another language's.
 */
describe('the game’s lookup after the mod (a stand-in database)', () => {
  const LOOKUP =
    'select Text from LocalizedText where rowid = (select rowid from (select rowid, Language from LocalizedText where Tag = ?2) as T1 left join (select Language, Priority from LanguagePriorities where LanguageSet = ?1) as Priorities on T1.Language = Priorities.Language order by Priority DESC LIMIT 1)';
  function gameWith(installed: string, xml: string, english: string) {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE LocalizedText(Language TEXT, Tag TEXT, Text TEXT, Gender TEXT, Plurality TEXT, PRIMARY KEY(Language, Tag)); CREATE TABLE LanguagePriorities(LanguageSet TEXT, Language TEXT, Priority INT)');
    const view = (table: string, code: string) =>
      db.exec(
        `CREATE VIEW ${table} AS SELECT Tag, Text, Gender, Plurality FROM LocalizedText WHERE Language = '${code}';` +
          `CREATE TRIGGER ${table}_i INSTEAD OF INSERT ON ${table} BEGIN INSERT INTO LocalizedText VALUES('${code}', NEW.Tag, NEW.Text, NEW.Gender, NEW.Plurality); END;` +
          `CREATE TRIGGER ${table}_d INSTEAD OF DELETE ON ${table} BEGIN DELETE FROM LocalizedText WHERE Language = '${code}' AND Tag = OLD.Tag; END;`
      );
    // English and the installed language are views; the rest are plain tables (an install's Languages rows).
    view('Language_en_US', 'en_US');
    for (const l of GAME_LANGUAGES) {
      if (l.code === installed) view(l.table, l.code);
      else db.exec(`CREATE TABLE ${l.table}(ID INTEGER PRIMARY KEY AUTOINCREMENT, Tag TEXT UNIQUE NOT NULL, Text TEXT NOT NULL, Gender TEXT, Plurality TEXT)`);
    }
    db.prepare('INSERT INTO LanguagePriorities VALUES(?, ?, 100)').run(installed, installed);
    // The game's own rows of the tag, in English and in languages the expansions ship (an English install holds them).
    for (const [code, text] of [['en_US', 'Geneva'], ['de_DE', 'Genf'], ['fr_FR', 'Genève'], ['zh_Hant_HK', '日內瓦']] as const) db.prepare('INSERT INTO LocalizedText VALUES(?, ?, ?, NULL, NULL)').run(code, 'TXT_KEY_CITYSTATE_GENEVA', text);
    const apply = (content: string) => {
      for (const block of content.matchAll(/<(Language_\w+)>([\s\S]*?)<\/\1>/g)) {
        for (const d of block[2]!.matchAll(/<Delete Tag="([^"]+)"\/>/g)) db.prepare(`DELETE FROM ${block[1]} WHERE Tag = ?`).run(d[1]!);
        for (const r of block[2]!.matchAll(/<Row Tag="([^"]+)">\s*<Text>([\s\S]*?)<\/Text>/g)) db.prepare(`INSERT INTO ${block[1]} (Tag, Text) VALUES (?, ?)`).run(r[1]!, r[2]!);
      }
    };
    apply(english);
    apply(xml);
    return (tag: string) => (db.prepare(LOOKUP).get(installed, tag) as { Text: string } | undefined)?.Text;
  }

  it('shows the translation, or else the English, in every language; never another language’s words', () => {
    const t = change('cityState', 'MINOR_CIV_GENEVA', { Description: 'Lakeside' });
    t.translations = [{ key: 'TXT_KEY_CITYSTATE_GENEVA', of: 'Lakeside', words: { fr_FR: 'Bord-du-Lac' } }];
    const g = generateMod(projectOf(t));
    const xml = g.files.find((f) => f.path === TRANSLATIONS_FILE)!.content;
    const english = g.files.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(gameWith('fr_FR', xml, english)('TXT_KEY_CITYSTATE_GENEVA')).toBe('Bord-du-Lac');
    expect(gameWith('de_DE', xml, english)('TXT_KEY_CITYSTATE_GENEVA')).toBe('Lakeside');
    expect(gameWith('it_IT', xml, english)('TXT_KEY_CITYSTATE_GENEVA')).toBe('Lakeside');
    // Before this, an untranslated rename left the other languages' game rows in place: the lookup could pick 日內瓦.
  });
});

describe('the checks of a translation', () => {
  it('warns of a translation of a text the item no longer writes, on that text, and does not write it', () => {
    const p = projectOf(ranger([{ key: 'TXT_KEY_UNIT_{ITEM}_GONE', of: 'Old line', words: { fr_FR: 'Vieille ligne' } }]));
    expect(warnings(p)).toEqual([expect.objectContaining({ field: 'translations#TXT_KEY_UNIT_{ITEM}_GONE', message: expect.stringMatching(/a translation of “Old line” for a text it no longer writes .* Remove it in the Other languages section at the end of the Text, art and sound tab\./) })]);
    expect(translationsFile(p)).not.toContain('Vieille ligne');
  });

  it('says when the English changed since it was translated, and still writes the translation', () => {
    const p = projectOf(ranger(helpRoles({ of: 'Gains Gold.', words: { fr_FR: 'Gagne {1_Num} [ICON_GOLD] or.' } })));
    expect(warnings(p).map((w) => w.message)).toEqual([expect.stringMatching(/its Help text changed since you translated it \(it read “Gains Gold\.”, now “Gains \{1_Num\} \[ICON_GOLD\] Gold\.”\).*“Keep the translation”/)]);
    expect(rowsOf(translationsFile(p)!, 'Language_FR_FR').get('TXT_KEY_UNIT_RANGER_HELP')!.Text).toBe('Gagne {1_Num} [ICON_GOLD] or.');
  });

  it('says the app’s own words may have changed for a text it fills in', () => {
    const civ = newCivilization('Frontier Folk');
    civ.translations = [{ key: 'TXT_KEY_CIVILIZATION_{ITEM}_DOM', of: 'The people look to you.', words: { fr_FR: 'Le peuple vous regarde.' } }];
    expect(warnings(projectOf(civ)).map((w) => w.message)).toEqual([expect.stringMatching(/the words 5CAM fills in for it changed since you translated them .* a newer 5CAM words them differently/)]);
  });

  it('warns of a language the game does not have, and does not write it', () => {
    const p = projectOf(ranger([{ key: 'TXT_KEY_UNIT_{ITEM}', of: 'Ranger', words: { pt_BR: 'Patrulheiro' } }]));
    expect(warnings(p).map((w) => w.message)).toEqual([expect.stringMatching(/in a language the game does not have \(“pt_BR”\), so it is never shown\. The game’s other languages are French, German/)]);
    expect(translationsFile(p)).not.toContain('Patrulheiro');
  });

  it('warns when the parts in braces differ, and more softly when the icons do', () => {
    const p = projectOf(ranger(helpRoles({ of: 'Gains {1_Num} [ICON_GOLD] Gold.', words: { fr_FR: 'Gagne de l’or.', de_DE: 'Erhält {1_Num} Gold.' } })));
    const w = warnings(p).map((x) => x.message);
    expect(w).toEqual([
      expect.stringMatching(/its French words for “Gains \{1_Num\} \[ICON_GOLD\] Gold\.” do not keep the parts in braces the English has \(\{1_Num\}\)/),
      expect.stringMatching(/check its German words .* they differ from the English in its icons/),
    ]);
  });
});

describe('an item whose texts cannot all be known', () => {
  it('is not judged: none of its translations is taken for gone, and none is offered for removal', async () => {
    const { validateTranslations } = await import('../src/core/validate/translations');
    const unit = ranger([{ key: 'TXT_KEY_UNIT_{ITEM}', of: 'Ranger', words: { fr_FR: 'Rôdeur' } }]);
    const p = projectOf(unit);
    const g = generateMod(p);
    // Its generator stopped part way (generate/index.ts `unwritten`), or the mod could not be generated at all.
    for (const broken of [{ ...g, writtenTexts: [], unwritten: [unit.id] }, undefined]) {
      expect(itemTranslatables(unit, broken)).toBeUndefined();
      const issues: ReturnType<typeof validateProject> = [];
      validateTranslations(p, broken, issues);
      expect(issues).toEqual([]);
    }
  });
});

describe('a project file with translations', () => {
  it('opens with its translations kept; a file without them opens unchanged', () => {
    const p = projectOf(newUnit('Ranger'));
    p.components[0]!.translations = [{ key: 'TXT_KEY_UNIT_{ITEM}', of: 'Ranger', words: { fr_FR: 'Rôdeur' }, article: { fr_FR: 'vowel' } }];
    const loaded = loadProject(JSON.parse(JSON.stringify(p)));
    expect(loaded.components[0]!.translations).toEqual(p.components[0]!.translations);
    expect(loadProject(JSON.parse(JSON.stringify(projectOf(newUnit('Ranger'))))).components[0]!.translations).toBeUndefined();
  });

  it('refuses translations of the wrong shape as damage, naming them', () => {
    const p = JSON.parse(JSON.stringify(projectOf(newUnit('Ranger')))) as { components: Record<string, unknown>[] };
    for (const bad of [[{ key: 'K', of: 'Ranger', words: { fr_FR: 3 } }], [{ of: 'Ranger', words: { fr_FR: 'x' } }], { fr_FR: 'Rôdeur' }]) {
      p.components[0]!.translations = bad;
      expect(() => loadProject(p)).toThrow(/its words in other languages cannot be read/);
    }
  });
});

describe('the example', () => {
  it('Frontier Folk writes its French and German words and no warning; what this mod does says so', () => {
    const p = FIXTURE_PROJECTS.find((e) => e.slug === 'frontier-folk')!.build();
    const xml = translationsFile(p)!;
    expect(xml).toContain('<Text>Pionniers</Text>');
    expect(xml).toContain('<Text>Waldläufer</Text>');
    expect(xml).toContain('<Text>Le peuple de la Frontière se tourne vers vous, grande Calamity Jane, pour le guider vers la gloire.</Text>');
    expect(validateProject(p).filter((i) => i.field?.startsWith('translations'))).toEqual([]);
    const lines = generateMod(p).explain.flatMap((e) => e.details).filter((d) => d.startsWith('Its words in other languages'));
    expect(lines).toEqual([
      'Its words in other languages: French (4 texts), German (2 texts); the rest show in English.',
      'Its words in other languages: French (1 text), German (1 text); the rest show in English.',
    ]);
  });
});

describe('its game tests', () => {
  it('a mod with translations lists the tests of translated text and of a name’s grammar; one without, only the English one', async () => {
    const { gameTestsFor } = await import('../src/core/gameTests');
    const ids = (p: ModProject) => gameTestsFor(p).map((e) => e.id);
    const translated = FIXTURE_PROJECTS.find((e) => e.slug === 'frontier-folk')!.build();
    expect(ids(translated)).toEqual(expect.arrayContaining(['G510', 'G511', 'G512', 'G513']));
    const plain = ids(projectOf(ranger()));
    expect(plain).toEqual(expect.arrayContaining(['G510', 'G512']));
    expect(plain).not.toContain('G511');
    expect(plain).not.toContain('G513');
  });
});
