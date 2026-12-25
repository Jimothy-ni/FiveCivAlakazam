/**
 * Human text the app turns into database ids, file names, XML text and SQL
 * string literals — exactly where edge cases bite. Used by the fuzz tests
 * (fuzz-names: ids, paths, SQL; fuzz-names-xml: XML).
 */
export const WEIRD_NAMES = [
  "D'Artagnan's Café", // apostrophes + accent
  'Sky Fortress', // spaces
  'Æthelred the Unræd', // ligatures/accents
  '日本帝国', // CJK
  'Việt Nam', // Vietnamese diacritics
  '한국', // Korean
  'Mighty 🏛 Wonder 🚀', // emoji
  'Otter"); DROP TABLE Buildings;--', // SQL-injection attempt
  "It's a \"quoted\" 'mess'", // mixed quotes
  'Salt & Pepper <Inc>', // XML markup characters
  'A'.repeat(400), // very long
  '!!!', // punctuation only -> UNNAMED fallback
  '   ', // whitespace only -> UNNAMED fallback
  '', // empty -> UNNAMED fallback
];

/** A short label for a test title. */
export const displayName = (name: string) => (name.length > 24 ? `${name.slice(0, 24)}…(${name.length})` : JSON.stringify(name));
