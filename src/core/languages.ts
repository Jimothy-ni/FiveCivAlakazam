/**
 * The languages Civilization V: Brave New World ships its text in, and how a mod's translation of one of its texts is
 * written. Browser-safe; no React.
 *
 * From docs/civ5-notes.md, "Other languages":
 * - The game's text lives in the localization database's `LocalizedText` (Language, Tag, Text, Gender, Plurality),
 *   Assets/SQL/Civ5LocalizationDatabaseSchema.sql:28-33. Each language has a table of its own, `Language_en_US`,
 *   `Language_DE_DE`, … `Language_ZH_HANT_HK` (the same file, lines 45-103: Tag unique, Text required, Gender and
 *   Plurality optional), and Brave New World ships its text in those ten (Assets/DLC/Expansion2/Gameplay/XML/Text/:
 *   DE_DE, en_US, ES_ES, FR_FR, IT_IT, JA_JP, KO_KR, PL_PL, RU_RU, ZH_Hant_HK).
 * - For each language the player has installed (a row of `Languages`), the game turns its table into a view of
 *   `LocalizedText` whose inserts land there (CivilizationV.exe strings: "DROP TABLE %s", "CREATE VIEW %s AS SELECT Tag,
 *   Text, Gender, Plurality from LocalizedText where Language = '%s'", "CREATE TRIGGER %s_insert INSTEAD OF INSERT …").
 *   A language not installed keeps its plain, empty table: rows a mod writes there are held and never read, and cause
 *   no error (seen in an installed game's cache/Localization-Merged.db, an English install: Language_DE_DE … are tables
 *   with 0 rows, Language_en_US a view).
 * - A text is looked up by its tag in every language, the player's first (CvLocalizationWin32Final Release.dll:
 *   "select Text, Plurality, Gender from LocalizedText where rowid = (select rowid from (select rowid, Language from
 *   LocalizedText where Tag = ?2) as T1 left join (select Language, Priority from LanguagePriorities where LanguageSet
 *   = ?1) … order by Priority DESC LIMIT 1)"): a tag with no row in the player's language shows the row of another
 *   language, any of them, and even an English install holds German, Spanish, French, Italian and Chinese rows for
 *   the expansions' tags. So a mod writes every text it has in all ten tables (its translation, else its English): the
 *   player's own row then always exists and is the one shown (game tests G510-G511).
 * - Gender is one of neuter, masculine, feminine, neuter when none is given (the Firaxis DLL source,
 *   CvLocalization/include/CvLocalization.h:28-31 `enum Gender`, :230 `Gender gender = GENDER_NEUTER`).
 */

import { writtenText } from './gameText';
import { asGameParagraphs } from './vendor/domains/civ5/game-text';

/** How a name takes an article in a language, beyond its gender, as the game's own text writes it (Gender `<gender>:<…>`). */
interface ArticleChoice {
  id: 'vowel' | 'none';
  /** In plain words. */
  label: string;
  /** The Gender value written for a name of this gender. */
  written: (gender: TextGender) => string;
}

/** A language the game ships its text in, other than English (which every text is written in). */
export interface GameLanguage {
  /** The game's code for it (`Languages.Type`): what a project stores its translations by. */
  code: string;
  /** Its table, as the game's localization schema names it (Assets/SQL/Civ5LocalizationDatabaseSchema.sql:45-103). */
  table: string;
  /** Its name, as a beginner reads it. */
  name: string;
  /** Its grammar gives a name a gender the game's sentences use (its own text writes Gender for names). */
  gender: boolean;
  /**
   * The article qualifiers the game's own sentences in the language read (counted in the cache's LocalizedText, an
   * all-DLC install: French texts read `*:vowel` 211 times and `:no_article` 103, German `:vowel` 19, Spanish
   * `*:sinartmasc`/`*:sinartfem` 8; Italian none).
   */
  articles?: readonly ArticleChoice[] | undefined;
  /**
   * The words a name must not start with, and the article the language's own sentences put in front of a name of an area,
   * by its gender, or undefined where they put none ("{gender m?Le ; f?La ;}{CivName}"; read from the game's own text
   * files, Assets/**\/Text/<code>/*.xml). Polish and Russian have no articles; Italian sentences add one to a World
   * Congress's name only.
   */
  ownArticle?: { starts: RegExp; before: (area: string, name: NameGrammar) => string | undefined } | undefined;
}

/** What a translation says of a name's grammar: its gender, its {@link ArticleChoice} and whether it is a plural. */
interface NameGrammar { gender?: TextGender | undefined; article?: string | undefined; plural: boolean }

/** The areas whose names French sentences give an article, and Spanish ones. */
const FRENCH_ARTICLES: ReadonlySet<string> = new Set(['civilization', 'religion', 'leagueName', 'building', 'project', 'technology', 'policy', 'resource', 'era', 'unit', 'improvement']);
const SPANISH_ARTICLES: ReadonlySet<string> = new Set(['religion', 'leagueName', 'building', 'technology', 'policy', 'belief', 'era', 'unit', 'improvement']);

function frenchArticle(area: string, { gender, article, plural }: NameGrammar): string | undefined {
  if (!FRENCH_ARTICLES.has(area)) return undefined;
  if (plural) return 'Les';
  if (article === 'none' || !gender) return undefined;
  if (article === 'vowel') return 'L’';
  return gender === 'masculine' ? 'Le' : gender === 'feminine' ? 'La' : undefined;
}

function germanArticle(area: string, { gender, article, plural }: NameGrammar): string | undefined {
  if (area !== 'civilization' && area !== 'leagueName') return undefined;
  if (plural || gender === 'feminine') return 'Die';
  if (area === 'leagueName') return gender === 'masculine' ? 'Der' : gender === 'neuter' ? 'Das' : undefined;
  return article === 'vowel' ? 'Das' : undefined;
}

function spanishArticle(area: string, { gender, plural }: NameGrammar): string | undefined {
  // A civilization gets one only as a plural ("Los zulúes").
  if (gender !== 'masculine' && gender !== 'feminine') return undefined;
  if (plural) return area === 'civilization' || SPANISH_ARTICLES.has(area) ? (gender === 'masculine' ? 'Los' : 'Las') : undefined;
  return SPANISH_ARTICLES.has(area) ? (gender === 'masculine' ? 'El' : 'La') : undefined;
}

const italianArticle = (area: string, { gender }: NameGrammar) => (area === 'leagueName' && gender ? (gender === 'masculine' ? 'Nel' : 'Nelle') : undefined);

/** The genders the game reads (CvLocalization.h `enum Gender`), in its words. */
export const TEXT_GENDERS = ['masculine', 'feminine', 'neuter'] as const;
export type TextGender = (typeof TEXT_GENDERS)[number];

const VOWEL: ArticleChoice = { id: 'vowel', label: 'Starts with a vowel sound', written: (g) => `${g}:vowel` };
const NO_ARTICLE: ArticleChoice = { id: 'none', label: 'Used without an article (a person’s name)', written: (g) => `${g}:no_article` };

/**
 * The other nine, in the order the game's folders list them. `gender`: the game's own text for the language writes
 * Gender on names (LocalizedText of the all-DLC install: de_DE, es_ES, fr_FR, it_IT on hundreds of rows; zh_Hant_HK on
 * 2). Polish and Russian decline nouns, but their text was not counted: offered as well.
 */
export const GAME_LANGUAGES: readonly GameLanguage[] = [
  // French writes "masculine:vowel" (l'Arsenal, d'Arabie) and "…:no_article" (people's names).
  { code: 'fr_FR', table: 'Language_FR_FR', name: 'French', gender: true, articles: [VOWEL, NO_ARTICLE], ownArticle: { starts: /^(?:(?:les?|la|une?)\s+|l['’])(?=\S)/i, before: frenchArticle } },
  { code: 'de_DE', table: 'Language_DE_DE', name: 'German', gender: true, articles: [VOWEL], ownArticle: { starts: /^(?:der|die|das|eine?)\s+(?=\S)/i, before: germanArticle } },
  // Spanish writes "masculine:sinartmasc" and "feminine:sinartfem" (sin artículo) on people's and wonders' names.
  {
    code: 'es_ES',
    table: 'Language_ES_ES',
    name: 'Spanish',
    gender: true,
    articles: [{ id: 'none', label: 'Used without an article (a person’s or a wonder’s name)', written: (g) => (g === 'feminine' ? 'feminine:sinartfem' : `${g}:sinartmasc`) }],
    ownArticle: { starts: /^(?:el|l[ao]s?|una?)\s+(?=\S)/i, before: spanishArticle },
  },
  { code: 'it_IT', table: 'Language_IT_IT', name: 'Italian', gender: true, ownArticle: { starts: /^(?:(?:il|l[aoe]|i|gli|una?)\s+|l['’])(?=\S)/i, before: italianArticle } },
  { code: 'pl_PL', table: 'Language_PL_PL', name: 'Polish', gender: true },
  { code: 'ru_RU', table: 'Language_RU_RU', name: 'Russian', gender: true },
  { code: 'ja_JP', table: 'Language_JA_JP', name: 'Japanese', gender: false },
  { code: 'ko_KR', table: 'Language_KO_KR', name: 'Korean', gender: false },
  // The schema's spelling (Civ5LocalizationDatabaseSchema.sql:99); the game's own Chinese files write
  // <Language_ZH_Hant_HK>, the same table to the database, which does not tell case apart in a table's name.
  { code: 'zh_Hant_HK', table: 'Language_ZH_HANT_HK', name: 'Chinese (Traditional)', gender: false },
];

const BY_CODE = new Map(GAME_LANGUAGES.map((l) => [l.code, l]));

/** The language of a code a project stores, or undefined for one the game does not ship. */
export function gameLanguage(code: string): GameLanguage | undefined {
  return BY_CODE.get(code);
}

/** A language's code as a locale for its capitals (zh_Hant_HK → zh-Hant-HK). */
const localeOf = (code: string) => code.replace(/_/g, '-');

// ---------------------------------------------------------------- shapes

/**
 * How a text's English is made from the words of its box, so a translation typed the same way is written the same way
 * (generate/shared.ts `TextRegistry.add`): its words as the box holds them, the game's markup its friendly blanks
 * become ("[number]" → "{@1_Ordinal}"), a part written before it (a tooltip line's leading line break), and all in
 * capitals (a policy branch's screen title). A text added with none was written from its words as they are.
 */
export interface TextShape {
  /** The words as the box holds them: friendly blanks, line breaks. */
  words: string;
  before?: string | undefined;
  blanks?: Readonly<Record<string, string>> | undefined;
  upper?: boolean | undefined;
}

/** Words as the game is given them, trimmed and broken into lines as the English is ([NEWLINE], generate/shared.ts `add`). */
export const writtenTranslation = asGameParagraphs;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Words of a box shaped as its English is (its blanks, its part before, its capitals in the language's own). */
export function shaped(words: string, shape: Omit<TextShape, 'words'> | undefined, code?: string): string {
  let t = writtenTranslation(words);
  for (const [typed, markup] of Object.entries(shape?.blanks ?? {})) t = t.replace(new RegExp(escapeRe(typed), 'gi'), markup);
  t = (shape?.before ?? '') + t;
  return shape?.upper ? t.toLocaleUpperCase(code ? localeOf(code) : undefined) : t;
}

/** A text's English as its box holds it: its shape's words, or the written text with the game's line breaks as line breaks. */
export function shownWords(text: string, shape?: TextShape | undefined): string {
  return shape ? shape.words : text.replace(/\[NEWLINE\]/g, '\n');
}

// ---------------------------------------------------------------- checks

/**
 * The value parts of a text the game fills in when it shows it: `{1_Num}`, `{TXT_KEY_…}`, `{@1_CivName}`, by what is
 * before a `:` (after it a language puts its own grammar: `{1_CivName:the}` in English, `{1_CivName:le}` in French),
 * sorted, each as often as it appears. Nested grammar (`{@2: gender …}`) counts by its outer part.
 */
export function textPlaceholders(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (text[i] === '}' && depth > 0) {
      depth--;
      if (depth === 0) out.push(text.slice(start + 1, i).split(/[:\s]/)[0]!.trim());
    }
  }
  return out.sort();
}

/** Whether a text has a brace with no partner (a value part typed half). */
function unbalanced(text: string): boolean {
  let depth = 0;
  for (const ch of text) {
    if (ch === '{') depth++;
    else if (ch === '}') if (--depth < 0) return true;
  }
  return depth !== 0;
}

/** Whether a translation fills in the same values as its English ({@link textPlaceholders}), both as the game is given them. */
export function samePlaceholders(english: string, translation: string): boolean {
  const a = textPlaceholders(english);
  const b = textPlaceholders(translation);
  return a.length === b.length && a.every((x, i) => x === b[i]) && unbalanced(translation) === unbalanced(english);
}

/**
 * The game's markup a translation holds differently from its English (a softer check: a translation may reword round
 * an icon): its icons ([ICON_GOLD], each as often), its colours left open ([COLOR_…] without [ENDCOLOR]) and its line
 * breaks ([NEWLINE], as many). Each difference in words, or none.
 */
export function markupDifferences(english: string, translation: string): string[] {
  const icons = (t: string) => [...t.matchAll(/\[ICON_[A-Z0-9_]+\]/g)].map((m) => m[0]).sort();
  const open = (t: string) => (t.match(/\[COLOR_[A-Z0-9_]+\]/g)?.length ?? 0) - (t.match(/\[ENDCOLOR\]/g)?.length ?? 0);
  const lines = (t: string) => t.match(/\[NEWLINE\]/g)?.length ?? 0;
  const out: string[] = [];
  const [a, b] = [icons(english), icons(translation)];
  if (a.length !== b.length || a.some((x, i) => x !== b[i])) out.push(`its icons (${a.length ? [...new Set(a)].join(', ') : 'none'} in the English)`);
  if (open(translation) !== open(english)) out.push('where its colours end ([ENDCOLOR])');
  if (lines(translation) !== lines(english)) out.push(`its number of line breaks (${lines(english)} in the English)`);
  return out;
}

// ---------------------------------------------------------------- the texts an item writes

/** What the game uses a text as, where one box's words fill several (a name that is also the adjective, an era's abbreviation). */
type TextUse = 'words' | 'adjective' | 'abbreviation';

/** A text's use, by its key's ending (generate: `_ADJECTIVE`, `_ADJ`, `_ABBREV`). */
function textUse(key: string): TextUse {
  return /_ADJ(?:ECTIVE)?$/.test(key) ? 'adjective' : /_ABBREV$/.test(key) ? 'abbreviation' : 'words';
}

/** One text the generated mod writes for an item (GeneratedMod `writtenTexts`). */
export interface WrittenText {
  tag: string;
  /** The English as written. */
  text: string;
  owner?: string | undefined;
  /** Its role: the key with the item's own names in it as {ITEM}, {LEADER}, {ABILITY} (generate/index.ts `roleKey`). */
  key?: string | undefined;
  /** How it is made from its box's words, when not as they are. */
  shape?: TextShape | undefined;
  /** Written from another text of the item (its capitals): translated with it, not listed. */
  derived?: true | undefined;
  /** The role 0.5.0 gave it, where that differs from `key` (textRolesBefore.ts), set only when an older project is opened: see {@link withCarriedRoles}. */
  legacyKey?: string | undefined;
}

/** One entry of an item's "Other languages" list: the texts of one English (its box's words) used one way, translated together. */
export interface TranslatableText {
  /** The roles it is written under (one translation each, kept alike). */
  keys: string[];
  /** The English as its box holds it (a {@link import('./types').Translation}'s `of`). */
  of: string;
  /** The English as the game is given it (for the value checks). */
  written: string;
  shape?: TextShape | undefined;
  use: TextUse;
  /** The words of the box it comes from ("Help text", "City names"), or undefined for words the app fills in itself. */
  box?: string | undefined;
  /** Its box is a list (city names, a leader's lines): listed under the list's heading. */
  list?: boolean | undefined;
  /** Its box holds a name (the item's, its leader's, a city's), which some languages give a gender. */
  name?: boolean | undefined;
  /** The game reads it as one line: its box is one of one line, or it is a name or heading 5CAM fills in. */
  oneLine?: boolean | undefined;
  /** Another entry has the same words for another use (the label then says which). */
  shared?: boolean | undefined;
}

/** A box of an item's words: its label, its words, and whether it holds a name or is a list. */
export interface WordBox {
  /** Its field, for a problem's “Go to”: a list's is its table. */
  key: string;
  label: string;
  words: string;
  name?: boolean | undefined;
  list?: boolean | undefined;
  /** It is typed in a box of one line. */
  oneLine?: boolean | undefined;
}

/**
 * The texts an item writes (`written`: the generated mod's `writtenTexts` of this item, in the order written), as its
 * list shows them: one entry per English and use, named by the box whose words it is (`boxes`, in editor order).
 */
export function translatableTexts(written: readonly WrittenText[], boxes: readonly WordBox[]): TranslatableText[] {
  const byWords = new Map<string, WordBox>();
  // Compared without its spacing: the game's text may hold a box's paragraphs with other line breaks between them.
  const spaced = (words: string) => shownWords(words).replace(/\s+/g, ' ').trim();
  for (const b of boxes) for (const form of [b.words, shownWords(writtenText(b.words)), spaced(b.words)]) if (form !== '' && !byWords.has(form)) byWords.set(form, b);
  const out = new Map<string, TranslatableText>();
  for (const w of written) {
    if (w.derived || !w.key || w.text.trim() === '') continue;
    const of = shownWords(w.text, w.shape);
    const use = textUse(w.key);
    const id = `${use}\u0000${of}`;
    const had = out.get(id);
    if (had) {
      had.keys.push(w.key);
      continue;
    }
    const box = byWords.get(of) ?? byWords.get(spaced(of));
    // Words 5CAM fills in: a sentence may take line breaks in its translation; “Leader of Frisia” may not.
    const oneLine = box ? box.oneLine : !/[.!?…”]$|\n/.test(of);
    out.set(id, { keys: [w.key], of, written: w.text, shape: w.shape, use, box: box?.label, ...(box?.list ? { list: true } : {}), ...(box?.name && use === 'words' ? { name: true } : {}), ...(oneLine ? { oneLine: true } : {}) });
  }
  const all = [...out.values()];
  for (const t of all) if (all.some((o) => o !== t && o.of === t.of)) t.shared = true;
  return all;
}

// ---------------------------------------------------------------- an item's translations

type Translation = import('./types').Translation;

/** What is wrong with an item's translations against the texts it writes: one per entry of each kind. */
interface TranslationState {
  /** Translations of a role it no longer writes. */
  orphans: Translation[];
  /** Entries whose English changed since they were translated, with the English then. */
  changed: { text: TranslatableText; was: string }[];
  /** Words in a language the game does not have, by translation. */
  unknown: { translation: Translation; code: string }[];
  /**
   * Entries whose roles share their English but are translated differently (each written as it is; the entry's boxes
   * show only the first): the texts' English converged after each was translated on its own.
   */
  divergent: { text: TranslatableText; variants: TranslationVariant[] }[];
}

/** One way an entry's roles are translated, and the roles translated so; no translation: they are written in English. */
export interface TranslationVariant {
  translation: Translation | undefined;
  keys: string[];
}

/** What of a translation the game is given, per language with words: its words, gender, article and plural. */
function writtenSignature(t: Translation | undefined): string {
  if (!t) return '';
  const parts = Object.keys(t.words)
    .filter((code) => (t.words[code] ?? '').trim() !== '')
    .sort()
    .map((code) => [code, t.words[code], t.gender?.[code] ?? '', t.article?.[code] ?? '', !!t.plural?.[code]]);
  return parts.length ? JSON.stringify(parts) : '';
}

/** The distinct translations of an entry's roles (`keys`), in the order of the roles; one when they are kept alike. */
export function translationVariants(list: readonly Translation[] | undefined, keys: readonly string[]): TranslationVariant[] {
  const out = new Map<string, TranslationVariant>();
  for (const key of keys) {
    const t = translationOf(list, key);
    const sig = writtenSignature(t);
    const had = out.get(sig);
    if (had) had.keys.push(key);
    else out.set(sig, { translation: sig ? t : undefined, keys: [key] });
  }
  return [...out.values()];
}

/**
 * An item's translations with those saved under a role 0.5.0 gave a text carried to the text's role now (`written`:
 * the item's texts as the generated mod writes them, with `legacyKey` where 0.5.0's role differs). A translation moves
 * only when its old role is not a role the item writes now, the text's role now holds none, and the match is plain:
 * one text had that old role, or, if more did, each text whose English is the translation's (`of`) gets a copy.
 * Anything else stays as it is (listed as a translation of a text it no longer writes, never deleted). `moved` counts
 * the translations carried.
 *
 * A leader's Civilopedia article once had a second role (`TXT_KEY_LEADER_…_PEDIA`), which no screen showed: a
 * translation under it goes to the article's own role, or goes when that has one.
 */
export function withCarriedRoles(saved: readonly Translation[] | undefined, written: readonly WrittenText[]): { list: Translation[] | undefined; moved: number } {
  if (!saved?.length) return { list: saved ? [...saved] : undefined, moved: 0 };
  const own = written.filter((w) => w.key && !w.derived);
  const now = new Set(own.map((w) => w.key!));
  const list = saved.flatMap((t) => {
    const item = /^TXT_KEY_LEADER_(.+)_PEDIA$/.exec(t.key)?.[1];
    if (item === undefined || now.has(t.key)) return [t];
    const key = `TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_${item}_TEXT_1`;
    return saved.some((x) => x.key === key && holdsAnything(x)) ? [] : [{ ...t, key }];
  });
  const byOld = new Map<string, WrittenText[]>();
  for (const w of own) if (w.legacyKey && w.legacyKey !== w.key) (byOld.get(w.legacyKey) ?? byOld.set(w.legacyKey, []).get(w.legacyKey)!).push(w);
  let out = [...list];
  let moved = 0;
  for (const [old, texts] of byOld) {
    if (now.has(old)) continue;
    const t = out.find((x) => x.key === old);
    if (!t) continue;
    const free = texts.filter((w) => !out.some((x) => x.key === w.key && holdsAnything(x)));
    const to = texts.length === 1 ? free : free.filter((w) => shownWords(w.text, w.shape) === t.of);
    if (to.length === 0) continue;
    const at = out.indexOf(t);
    const copies = to.map((w) => ({ ...t, key: w.key! }));
    out = out.filter((x) => x !== t && !to.some((w) => w.key === x.key));
    out.splice(Math.min(at, out.length), 0, ...copies);
    moved++;
  }
  return { list: out, moved };
}

/** An item's translations with every role of an entry (`keys`) given one variant's translation (none: all taken out). */
export function mergedTranslation(list: readonly Translation[] | undefined, keys: readonly string[], chosen: Translation | undefined): Translation[] | undefined {
  const all = (list ?? []).filter((t) => !keys.includes(t.key) || (chosen && t.key === chosen.key));
  const at = chosen ? all.findIndex((t) => t.key === chosen.key) : -1;
  const copies = chosen ? keys.filter((k) => k !== chosen.key).map((key) => ({ ...chosen, key })) : [];
  all.splice(at >= 0 ? at + 1 : all.length, 0, ...copies);
  return all.length > 0 ? all : undefined;
}

const hasWords = (t: Translation) => Object.values(t.words).some((w) => w.trim() !== '');

export function translationState(list: readonly Translation[] | undefined, texts: readonly TranslatableText[]): TranslationState {
  const keys = new Set(texts.flatMap((t) => t.keys));
  const out: TranslationState = { orphans: [], changed: [], unknown: [], divergent: [] };
  for (const t of list ?? []) {
    if (!keys.has(t.key) && hasWords(t)) out.orphans.push(t);
    for (const code of Object.keys(t.words)) if (!gameLanguage(code) && t.words[code]!.trim() !== '') out.unknown.push({ translation: t, code });
  }
  for (const text of texts) {
    const own = (list ?? []).filter((t) => text.keys.includes(t.key) && hasWords(t));
    // Words 5CAM fills in that differ in a capital only ("gold upkeep", "Gold upkeep"): a newer version's spelling, no news to a translator.
    const same = (of: string) => of === text.of || (!text.box && of.toLowerCase() === text.of.toLowerCase());
    const stale = own.find((t) => !same(t.of));
    if (stale) out.changed.push({ text, was: stale.of });
    const variants = translationVariants(list, text.keys);
    if (variants.length > 1) out.divergent.push({ text, variants });
  }
  return out;
}

/** The translation of one role, if any. */
export function translationOf(list: readonly Translation[] | undefined, key: string): Translation | undefined {
  return list?.find((t) => t.key === key);
}

/** Whether a translation holds anything: words, a gender, a plural or an article in some language. */
function holdsAnything(t: Translation): boolean {
  return hasWords(t) || Object.values(t.gender ?? {}).some((g) => g !== '') || Object.values(t.plural ?? {}).some(Boolean) || Object.keys(t.article ?? {}).length > 0;
}

/** A record with one key set, or taken out when its value is empty ('' or false); undefined when nothing is left. */
function withKey<V>(record: Readonly<Record<string, V>> | undefined, key: string, value: V, empty: (v: V) => boolean): Record<string, V> | undefined {
  const next = { ...(record ?? {}) };
  if (empty(value)) delete next[key];
  else next[key] = value;
  return Object.keys(next).length > 0 ? next : undefined;
}

export type TranslationPart = { words: string } | { gender: string } | { plural: boolean } | { article: string };

/**
 * An item's translations with one part set in one language for every role of an entry (`keys`, kept alike), its
 * English as now (`of`) recorded with new words (unless another language still waits for review), an entry that ends
 * holding nothing taken out, and the list itself when it ends empty (undefined).
 */
export function withTranslation(list: readonly Translation[] | undefined, keys: readonly string[], of: string, code: string, part: TranslationPart): Translation[] | undefined {
  let all = [...(list ?? [])];
  for (const key of keys) {
    const at = all.findIndex((t) => t.key === key);
    const was: Translation = at >= 0 ? all[at]! : { key, of, words: {} };
    const next: Translation = { ...was };
    if ('words' in part) {
      next.words = withKey(was.words, code, part.words, (w) => w === '') ?? {};
      // One English is kept for every language of a role: while another language still holds words translated from
      // older English, it stays the old one, so that language's review is not cleared by typing in this one.
      // "Keep the translation" (reviewedTranslation) then marks them all as of the English now.
      const othersStale = was.of !== of && Object.entries(next.words).some(([k, w]) => k !== code && w.trim() !== '');
      next.of = othersStale ? was.of : of;
    }
    if ('gender' in part) next.gender = withKey(was.gender, code, part.gender, (g) => g === '');
    if ('plural' in part) next.plural = withKey(was.plural, code, part.plural, (p) => !p);
    if ('article' in part) next.article = withKey(was.article, code, part.article, (a) => a === '');
    for (const k of ['gender', 'plural', 'article'] as const) if (next[k] === undefined) delete next[k];
    all = all.filter((t) => t.key !== key);
    if (holdsAnything(next)) all.splice(at >= 0 ? at : all.length, 0, next);
  }
  return all.length > 0 ? all : undefined;
}

/** An item's translations of `keys` marked as of the English now (`of`): "the translation still holds". */
export function reviewedTranslation(list: readonly Translation[] | undefined, keys: readonly string[], of: string): Translation[] | undefined {
  return list?.map((t) => (keys.includes(t.key) ? { ...t, of } : t));
}

/** An item's translations without one role's, or without one language's words of it (`code`). */
export function withoutTranslation(list: readonly Translation[] | undefined, key: string, code?: string): Translation[] | undefined {
  const all = (list ?? []).flatMap((t) => {
    if (t.key !== key) return [t];
    if (code === undefined) return [];
    const words = { ...t.words };
    delete words[code];
    const next = { ...t, words };
    return holdsAnything(next) ? [next] : [];
  });
  return all.length > 0 ? all : undefined;
}

/** A people's adjective, by its role: a civilization's or a city-state's, new or changed. */
const ADJECTIVE_ROLE = /^TXT_KEY_(?:CIVILIZATION|MINOR_CIV)_.+_(?:ADJ|ADJECTIVE)$/;
const FRENCH_VOWEL = /^[aeiouâàäéèêëîïôöûüùœæ]/i;

/**
 * The Gender and Plurality of an adjective of several forms ("polaire|polaire|polaires|polaires"), one value a form as
 * the game's own rows have them: masculine and feminine, singular then plural, in the four forms of French, Spanish and
 * Italian and, small letter after capital, the eight of Polish. A French form that starts with a vowel says so
 * ("masculine:vowel"; not one with h: "hunnique"). German and Russian adjectives, and one of any other number of forms,
 * have none.
 */
function adjectiveGrammar(code: string, words: string): { Gender: string; Plurality: string } | undefined {
  const forms = words.split('|');
  if (forms.length !== (code === 'pl_PL' ? 8 : ['fr_FR', 'es_ES', 'it_IT'].includes(code) ? 4 : NaN)) return undefined;
  const vowel = (i: number) => (code === 'fr_FR' && FRENCH_VOWEL.test(forms[i]!.trim()) ? ':vowel' : '');
  return {
    Gender: forms.map((_, i) => `${i % 2 === 0 ? 'masculine' : 'feminine'}${vowel(i)}`).join('|'),
    Plurality: forms.map((_, i) => (i % 4 < 2 ? '1' : '2')).join('|'),
  };
}

/** The names the game's German rows give a Plurality (a leader's, a unit's or a building's have none). */
const GERMAN_NUMBERED: ReadonlySet<string> = new Set(['civilization', 'improvement', 'technology', 'religion', 'greatWork']);
/** The names the game's own rows give a Plurality only beside a Gender. */
const SELDOM_NUMBERED: ReadonlySet<string> = new Set(['promotion', 'policy', 'policyBranch']);

/**
 * A name's Plurality as the game's own rows have it: 1 for one, 2 for a plural, in the five languages whose names have a
 * gender and, for some names, in German. French and Spanish give the two forms of a name ("Rôdeur|Rôdeurs") a number
 * each, Polish the eight of a declined one (four of each number); a name's other case forms share one.
 */
function namePlurality(code: string, words: string, plural: boolean, gendered: boolean, name: string | undefined): string | null {
  if (!gameLanguage(code)?.gender) return plural ? '2' : null;
  const numbered = code === 'de_DE' ? name !== undefined && GERMAN_NUMBERED.has(name) : gendered || (name !== undefined && !SELDOM_NUMBERED.has(name));
  if (!plural && !numbered) return null;
  const forms = words.split('|').length;
  if (forms === 2 && (code === 'fr_FR' || code === 'es_ES')) return plural ? '2|2' : '1|2';
  if (forms === 8 && code === 'pl_PL' && !plural) return '1|1|1|1|2|2|2|2';
  return plural ? '2' : '1';
}

/**
 * A translation's words in a language as the game is given them: shaped as its English, with the Gender and Plurality the
 * game's own rows of its kind have. `name`: the area whose name it is (generate/shared.ts `TextRegistry.names`).
 */
export function translatedRow(t: Translation, code: string, shape: Omit<TextShape, 'words'> | undefined, name?: string): { Text: string; Gender: string | null; Plurality: string | null } | undefined {
  const language = gameLanguage(code);
  const words = t.words[code] ?? '';
  if (!language || words.trim() === '') return undefined;
  const g = t.gender?.[code];
  const gender = language.gender && (TEXT_GENDERS as readonly string[]).includes(g ?? '') ? (g as TextGender) : undefined;
  const article = gender ? language.articles?.find((a) => a.id === t.article?.[code]) : undefined;
  const Text = shaped(words, shape, code);
  const adjective = ADJECTIVE_ROLE.test(t.key) ? adjectiveGrammar(code, words) : undefined;
  if (adjective) return { Text, ...adjective };
  const one = gender ? (article ? article.written(gender) : gender) : null;
  // Spanish gives each of a name's two forms its gender.
  const Gender = one !== null && code === 'es_ES' && words.split('|').length === 2 ? `${one}|${one}` : one;
  return { Text, Gender, Plurality: namePlurality(code, words, t.plural?.[code] === true, gender !== undefined, name) };
}
