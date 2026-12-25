/**
 * The kinds whose rows go to another mod's table, chosen per item (types.ts OtherModListComponent): they have
 * no table of the game's, so no area table, no name column and no Type of their own. A leaf module (no imports), so
 * the schema modules can read it without an import cycle (editorLayout.ts nameColumns).
 */
export const OTHER_MOD_TABLE_KINDS: ReadonlySet<string> = new Set(['otherModList']);
