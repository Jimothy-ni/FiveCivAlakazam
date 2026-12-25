/**
 * Religion generator.
 *
 * A new religion is a fresh Religions row written as XML GameData: the database numbers it after the game's fourteen,
 * so the pantheon keeps ID 0, which the game's code fixes (`RELIGION_PANTHEON = 0`, CvEnums.h 1321-1325). Its name and
 * Civilopedia text are text keys, its big icon a white symbol made from the imported picture at the game's religion
 * icon sizes, and its small icon in text (`IconString`) the game's general religion symbol `[ICON_RELIGION]`
 * (IconFontMapping, glyph 102), unless Maps and media supplies a text icon. A religion with none stops the city-state
 * screen (CityStateStatusHelper.lua 514). How many religions a game founds is the map size's
 * (`Worlds.MaxActiveReligions`), which a new row does not raise. Every claim: docs/reference/game-code/religions-great-works-routes.md Part 1.
 */

import type { ReligionComponent } from '../types';
import { textOf } from '../types';
import { atlasName, componentTypeName, toFileFragment, txtKey } from '../ids';
import type { GameDataTable } from '../emit/xml';
import { renderGameDataXml } from '../emit/xml';
import { ATLAS_SIZES } from '../schema/civ5data';
import { addIconAtlas, FIVE_CAM_STAMP, pushExplain, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { RELIGION_FOUNDING_WORDS, RELIGION_SMALL_ICON, RELIGION_SMALL_ICON_WORDS } from '../schema/religions';

export function generateReligion(ctx: Ctx, r: ReligionComponent): GeneratedTextFile[] {
  const type = componentTypeName('religion', r, ctx.prefix);
  const file = toFileFragment(r);
  const t = ctx.text;
  const atlas = atlasName(type);
  // A white symbol on its banner and buttons, as every game religion's (RELIGION_ATLAS_WHITE).
  addIconAtlas(ctx, { atlas, sizes: ATLAS_SIZES.religion, name: `Religion${file}`, source: r.assets.icon ? { kind: 'deriveWhite', assetId: r.assets.icon } : { kind: 'placeholder', white: true }, field: 'assets.icon' });
  const row: Record<string, string | number | boolean | null> = {
    Type: type,
    Description: t.add(txtKey(type), r.name),
    // Its Civilopedia summary: its own words, else its name (the game's Civilopedia shows the text it names).
    Civilopedia: t.add(txtKey(type, 'PEDIA'), textOf(r, 'Civilopedia') || r.name),
    PortraitIndex: 0,
    IconAtlas: atlas,
    IconString: RELIGION_SMALL_ICON,
  };
  pushExplain(ctx, {
    title: `Religion: ${r.name}`,
    details: [
      // The founding screen sorts its symbols by the text key of each name (ChooseReligionPopup.lua 324-326), not by the words.
      'A new religion players can found, among the game’s own in the founding screen’s row of symbols.',
      RELIGION_FOUNDING_WORDS,
      r.assets.icon ? 'Its icon is made into a white symbol, as the game’s religions are.' : 'No icon imported yet: a plain stand-in shows where its symbol goes.',
      RELIGION_SMALL_ICON_WORDS,
    ],
    technical: [`Name in the game: ${type}.`, `File: XML/Religion_${file}.xml.`, writesToWords(['Religions'])],
  });
  const tables: GameDataTable[] = [{ name: 'Religions', rows: [row] }];
  return [{ path: `XML/Religion_${file}.xml`, updateDatabase: true, content: renderGameDataXml(tables, `${FIVE_CAM_STAMP}\nReligion: ${r.name}`) }];
}
