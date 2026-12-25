/**
 * The one vocabulary of the app's visible text. Editors, validation messages
 * and preview text take their recurring words from here, and
 * tests/vocabulary.test.ts refuses the retired words of {@link BANNED_VISIBLE}
 * in every label, hint and intro it can reach. Pure data; core and renderer
 * both import it.
 */

import { withMinus } from './format';

export const WORDS = {
  /** What every search says when it finds nothing. */
  noMatch: (query: string): string => `Nothing matches “${query.trim()}”.`,
  /** What a list of choices says when it is left with something typed that is no choice's name. */
  nothingChosen: (typed: string, still: string): string => `“${typed}” was not chosen${still ? `, so this is still “${still}”` : ''}. Choose from the list.`,
  /** The label of every source picker. */
  basedOn: 'Based on',
  /** A blank box or blank choice: "Keep (8)", "Keep (Iron Working)", or "Keep" when the base value is unknown; a number below 0 with the minus sign. */
  keep: (v?: string | number): string => (v === undefined || v === '' ? 'Keep' : withMinus(`Keep (${v})`)),
  /** The title of the list of what a new item keeps from the row it is based on. */
  keepsFrom: (base: string): string => `What it keeps from ${base}`,
  /** A blank box on a row that is not copied from another (a technology). */
  noBase: 'Default',
  /** A blank box of a list the new item takes nothing of from the one it is based on. */
  noneYet: 'None yet',
  /** The civilization's bonus; never "trait" in visible text. */
  ability: 'unique ability',
  game: 'Civilization V',
  gameShort: 'Civ V',
  /** Every ObsoleteTech / TechObsolete label. */
  outOfDate: 'Goes out of date with',
  /** Every *_Flavors field. */
  aiWants: 'How much computer players want it',
  /** Ends the label of every box and rule title that changes nothing in the game (one tag, not three). */
  noEffectTag: '(no effect)',
} as const;

/** Tab names used by more than one editor ("and", never "&"). `textSound`: the text tab of a kind that also holds recordings (a unit, an improvement, a building). */
export const TAB_NAMES = { basics: 'Basics', gives: 'What it gives', text: 'Text and art', textSound: 'Text, art and sound', more: 'More settings' } as const;

/** The fold title for rare groups inside a goal tab. */
export const RARELY_USED = 'Rarely used';

interface BannedWord {
  /** What is refused (case-insensitive unless the pattern says otherwise). */
  pattern: RegExp;
  /** What to write instead. */
  use: string;
  /** A whole text that may still hold the pattern (one switch label does). */
  except?: RegExp;
  /** The stretches of a text where the word is the right one: they are left out before the pattern is tried. */
  allowed?: RegExp;
}

/** Rows that are rows: of the tech tree, of icons, of a table drawn as one, of soldiers, and things one after another. */
const ROWS =
  /\bin a row\b|\brow (?:◦|\d)|\brows \d|\bthe (?:top|last|same|bottom) row\b|\b(?:column|columns) (?:and|or) rows?\b|\bin one row\b|\brows? of (?:symbols|figures|icons)\b|\bbetween rows\b|\bstart the rows\b|\bsize of the rows\b|^row in the (?:branch|tree)$|\buse a row from\b|\b(?:column|row) in the tree\b/gi;
/**
 * Lines that are lines: of a file or a log, drawn (dots under a word, the tech tree), a border between two outcomes
 * ("the lost line"), of text, or said by a leader or an era.
 */
const LINES = new RegExp(
  [
    'one-line|dotted line|front line|line breaks?|one per line|lines? match(?:es)?|line \\d+ of|lines? (?:◦ )?of its description file',
    'the line LoggingEnabled|the line “|(?:one|a|the|that) refused line|one line (?:of the mod )?was refused|a line of the mod stopped|a line the game cannot read|every line of a mod|the last lines name',
    'draws? (?:the|their|these) lines?|no line leads|the policy screen draws the line|its lines look wrong',
    '(?:deficient-\\w+|disastrous|lost|even|going-well) line',
    '(?:empty|short|new|extra|hall of fame|world congress|tooltip|last) lines?|one or two lines|in lines of text|line in a building’s tooltip|the line a building with slots|write a line under|short line of dates|a line of its own|the last line of the tooltip',
    'spoken lines?|shared lines?|own (?:shared )?lines?|own ◦|lines of this situation|each line in English|the lines the game has|the lines of the era',
    'the (?:game’s|leader’s own|leader’s) (?:◦ )?lines?|as (?:a|your|my) line|line of your own|in your line|◦ lines?|line ◦|a line at a time|several lines|give no line|makes the line twice|a line with 1|every line of the game|remove the line, or move its words|with no line here|has no line for|one of its lines|this line$|other lines|a line for a situation|a line$|add a line|a line to ◦|copy of a line|lines are shared by all leaders|to change their lines|each line goes into the',
  ].map((s) => `(?:${s})`).join('|'),
  'gi'
);

/**
 * What each city gives and a player counts: small letters in a sentence, a capital after a number ("+2 Faith"). For 5CAM's
 * own screens only: what it writes into a mod has the game's form (modTexts.ts).
 */
const YIELD_NAMES = 'Food|Production|Gold|Science|Culture|Faith|Happiness|Tourism';

/**
 * Words and forms that never appear in visible text, each with what to use
 * instead. Table and column names may appear only in an ⓘ tip suffix
 * "(Modders: Building_FreeUnits)".
 */
export const BANNED_VISIBLE: BannedWord[] = [
  // One tag for a box or rule that changes nothing (WORDS.noEffectTag), not three.
  { pattern: /\(does nothing\)|, not used\b|\(not used\)/i, use: `"${WORDS.noEffectTag}" (WORDS.noEffectTag) at the end of the label` },
  { pattern: /\bclon(?:e|ed|es|ing)\b/i, use: '"Based on" as the label; "the <kind> it is based on" or the base\'s name in sentences' },
  {
    pattern: /\bcopied\b/i,
    use: '"Based on"; "Keep (N)" for a blank box',
    except: /^Start with no copied effects$/,
  },
  { pattern: /\bcopy of\b/i, use: '"based on <name>"' },
  { pattern: /\bborrow(?:s|ed|ing)?\b/i, use: '"based on <name>"' },
  { pattern: /\binherit(?:s|ed|ing)?\b/i, use: '"keeps" or "What it keeps from <base>"' },
  { pattern: /\bsource(?:'s)?\b/i, use: '"the <kind> it is based on"' },
  { pattern: /\bKeep base\b|\bKeep the copied\b|\bKeep source's\b/i, use: '"Keep (8)" / "Keep (Iron Working)", or "Keep" when unknown' },
  { pattern: /\bBlank keeps\b/i, use: 'the "Keep (8)" placeholder says it' },
  // One word for one thing (the game's own where it has one).
  { pattern: /\bbase (?:units?|buildings?|beliefs?|polic(?:y|ies)|promotions?|improvements?|resources?|technolog(?:y|ies)|civilizations?|eras?|leaders?|speeds?|difficult(?:y|ies))\b/i, use: '"no unit of the game", "every era of the game": "base" is what an item is based on' },
  { pattern: /\bencyclopa?edias?\b(?!, opened)/i, use: '"Civilopedia"' },
  { pattern: /\bWorldBuilder\b/, use: '"World Builder"' },
  { pattern: /\bculture victor(?:y|ies)\b/i, use: '"cultural victory"' },
  { pattern: /\bstarting (?:spot|position)s?\b/i, use: '"starting place"' },
  { pattern: /(?<!^|[.:!?“(·] )\b(?:Natural|World|National) Wonders?\b/, use: 'small letters: "natural wonder", "world wonder"' },
  { pattern: /\btoward\b/i, use: 'British spelling: "towards"' },
  { pattern: /\buntested\b/i, use: '"Not tried in a game yet"' },
  { pattern: /\bcomputer-run\b|\bthe computer (?:plays|picks|wants|gives|expects)\b|\bcomputer (?:civilizations?|leaders?|cit(?:y|ies))\b/i, use: '"computer player"' },
  { pattern: /\bleave (?:it |them |a box )?blank\b|\bblank box(?:es)?\b|^Blank\b/i, use: '"Leave it empty", "an empty box", "Empty: …"' },
  { pattern: /(?:^|[.;,(] ?)(?:Yes|No|-?\d+) = [a-z]/, use: 'a colon: "0: none"' },
  // After a name put in while the app runs, too (`${name}'s`: tests/support/appTexts.ts puts a sign in its place).
  { pattern: /[\p{L}\p{N}◦”)]'(?:s|t|re|ll|ve|d|m)\b|s' (?=[a-z])/u, use: 'the curly apostrophe: ’', allowed: /Sid Meier's Civilization/g },
  { pattern: /(?:^|[\s(])'[^'\n]+'(?=[\s.,;:)]|$)|(?:^|[\s(])"[^"\n]+"(?=[\s.,;:)]|$)/u, use: 'curly quotation marks: “…”' },
  { pattern: new RegExp(`(?<=[\\p{Ll},;’)] )(?:${YIELD_NAMES})\\b(?! goal)`, 'u'), use: 'small letters in a sentence; a capital only after a number: "+2 Faith"',
    // A screen's, victory's or goal's name ("Culture 10"), a pair of resources, and an area named after its first item.
    allowed: new RegExp(`(?:${YIELD_NAMES}) (?:Overview|victory|[+−-]?\\d)|Defender of the Faith|Military Science|Media Culture|\\d to Happiness|Gold and Silver|, like (?:${YIELD_NAMES}), advanced`, 'g') },
  { pattern: /\bGolden Ages?\b/, use: '"golden age"' },
  { pattern: /\bresidents?\b/i, use: '"citizen"' },
  { pattern: /\bcomputers?\b(?!-)/i, use: '"computer player"', allowed: /\bcomputer players?\b|\b(?:your|this|another|every|each|as the) computer\b/gi },
  { pattern: /\b(?:expansion|growth|offence|defence|wonders?|culture|science|gold|religion|leader(?:’s)?(?: own)?) priorit(?:y|ies)\b/i, use: 'a leader has a "goal"' },
  { pattern: /\bt(?:ake|akes|aken|aking|ook)(?: (?:it|them|this|◦))? out\b/i, use: '"remove", "Removed"' },
  { pattern: /\bt(?:ake|akes|aken|aking) (?:the|a|an|its|his|your|each) (?:[\w◦’-]+ ){1,2}out\b/i, use: '"remove", "Removed"' },
  { pattern: /\bhas not been tried\b(?! in the real game)/i, use: '"Not tried in a game yet"' },
  { pattern: /^As for [^.]*[.:](?: |$)|^As for [^.]*, for (?:each|one)\b/m, use: 'the whole sentence: "Higher: …", then what it is as for' },
  { pattern: /[’'](?:s)? (?:three|two|own) [a-z]+s’\.|\bUnited Nations’\./, use: '"one of those of the game’s three projects"' },
  { pattern: /^Put (?:it|them) back$/, use: '"Undo: put back …", which says what comes back' },
  // The name of a fold or a heading that reads like a sentence, or like words of the sentence it is in.
  { pattern: /(?<!^|“)\bIf this mod needs another mod\b|\bunder (?:Saved games|More pictures|Sound)\b|\bchoose Keep the\b/, use: 'the name of a fold or a heading in quotation marks: under “Sound”' },
  // What a list holds is an entry. A row or a line is one only where it is drawn, written or spoken as one.
  { pattern: /\brows?\b/i, use: '"entry"', allowed: ROWS },
  { pattern: /\blines?\b/i, use: '"entry"', allowed: LINES },
  // The Civilopedia's own words for Melee, Mounted and so on ("Combat Type:").
  { pattern: /\bunit types?\b|\bcombat (?:categor(?:y|ies)|class(?:es)?)\b/i, use: '"combat type"' },
  { pattern: /\bGame default\b/i, use: '"Default"' },
  { pattern: /\bBase-game\b/i, use: '"the game\'s" or "in the base game"' },
  { pattern: /\btraits?\b/i, use: '"unique ability"' },
  { pattern: /\bcivs?\b(?! V\b)/i, use: '"civilization"' },
  { pattern: /\bfavor(?:s|ed|ing|ite)?\b/i, use: 'British spelling: "favours"' },
  { pattern: /\bdefense\b/i, use: 'British spelling: "defence"' },
  { pattern: /\bcolor(?:s|ed)?\b/i, use: 'British spelling: "colour"' },
  { pattern: /\bbehavior\b/i, use: 'British spelling: "behaviour"' },
  { pattern: /\barmor\b/i, use: 'British spelling: "armour"' },
  { pattern: /\bmechanized\b/i, use: 'British spelling: "mechanised"' },
  { pattern: /\bObsoleted by\b|\bMade obsolete by\b/i, use: '"Goes out of date with"' },
  // "AI Default" is a difficulty level's own name in the game.
  { pattern: /\bAIs?\b(?! Default)/, use: '"computer players"' },
  { pattern: /\bflavou?rs?\b/i, use: '"How much computer players want it"' },
  {
    pattern: /(?<!Modders: )\b[A-Z][a-z]+[A-Za-z]*_[A-Z][A-Za-z]+\b/,
    use: 'words; a table name only in an ⓘ tip suffix "(Modders: Building_FreeUnits)"',
  },
  { pattern: /\s&\s/, use: '"and"', allowed: /Gods & Kings|Spain & Inca/g },
  { pattern: /\bMore columns\b|\bAdd-ons\b/i, use: 'a goal tab name, or "More settings" for rare groups' },
  // The files a mod is made of are the app's business: a modder sees them with "Show game names" on.
  { pattern: /\bXML\b/, use: 'plain words; the file kind only in an ⓘ tip suffix "(Modders: …)"' },
  { pattern: /\bSQL\b/, use: 'plain words; the file kind only in an ⓘ tip suffix "(Modders: …)"' },
  { pattern: /\bdefines\b/i, use: '"a game rule" / "the game rules"' },
  // Nothing outside the app and the game (outside references confuse people).
  { pattern: /\bSteam\b(?! Power)|\bWorkshop (?:page|tools?)\b/i, use: 'nothing: the app does not send people elsewhere' },
  { pattern: /\bModBuddy\b|\bSDK\b|\bwiki\b|\bforums?\b|\bGitHub\b/i, use: 'nothing: the app does not send people elsewhere' },
  { pattern: /\bmodd(?:er|ers|ing)\b/i, use: 'plain words; the game\'s names only in an ⓘ tip suffix "(Modders: …)"' },
  { pattern: /\b(?:other|most|many|some) mods\b|\bany mod built\b/i, use: 'say what the player needs without pointing at other mods' },
  { pattern: /\.modinfo\b|\bLua\b|\bDLL\b|\bdatabase\b(?!\.log)/i, use: 'plain words ("the mod\'s files", "the game")' },
];

/** The banned words a visible text holds, with what to use instead. */
export function bannedIn(text: string): BannedWord[] {
  // A "(Modders: …)" aside is shown only with "Show game names" on, so its words are not checked.
  const shown = text.replace(/\s*\(Modders: [^)]*\)/g, '');
  return BANNED_VISIBLE.filter((b) => b.pattern.test(b.allowed ? shown.replace(b.allowed, '…') : shown) && !b.except?.test(shown));
}
