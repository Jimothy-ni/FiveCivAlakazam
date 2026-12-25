/**
 * Words and choices of three tables offered only as changes to the game's own
 * rows: the three kinds of Great Work slot (GreatWorkSlots), the five kinds of city-state (MinorCivTraits) and the six
 * influence levels (MinorCivTraits_Status). Every claim is from the game's files, with its file and line in
 * docs/reference/game-code/other-settings.md, "Left-out tables". No imports, so the change areas (tweaks.ts) and the
 * table words (tableFields/changeOnly.ts) can both read it while they load.
 *
 * What a change may do, and why no more: every screen finds these rows by their names (and the city-state kinds by
 * their numbers too), so a change never adds, removes, renames or renumbers one; it changes the pictures and words the
 * screens read from an existing row.
 */

/** A picture choice: a file of the game's own and what it shows. */
interface Choice {
  value: string;
  label: string;
}

/** The three kinds of Great Work slot, by their names, which the game's code binds (CvTypes.cpp 128-161). */
export const SLOT_ROWS: readonly Choice[] = [
  { value: 'GREAT_WORK_SLOT_ART_ARTIFACT', label: 'Art or artifact slots' },
  { value: 'GREAT_WORK_SLOT_LITERATURE', label: 'Writing slots' },
  { value: 'GREAT_WORK_SLOT_MUSIC', label: 'Music slots' },
];

/** The blank of a slot tooltip: how many slots the building has (InfoTooltipInclude.lua 278-280; the game's `{1_NumSlots}`). */
export const SLOT_COUNT_BLANK = { '[number]': '{1_NumSlots}' } as const;

/** What a change to a Great Work slot is, at the top of its editor. */
export const SLOT_NOTE =
  'Every building with Great Work slots of this kind shows these pictures and words: on the city screen, in the Culture Overview and in the Civilopedia.\nThe three kinds are fixed in the game’s code, so a mod cannot add a fourth or rename one; a building picks one of the three in its editor.';

/** The game's slot pictures: the six the three rows name, and the artifact pair the game ships but no row uses. */
export const SLOT_FILLED_PICTURES: { options: Choice[] } = {
  options: [
    { value: 'GreatWorks.dds', label: 'Art or artifact slot, filled (the game’s)' },
    { value: 'GreatWorks_Book.dds', label: 'Writing slot, filled' },
    { value: 'GreatWorks_Music.dds', label: 'Music slot, filled' },
    { value: 'GreatWorks_Artifact.dds', label: 'Artifact, filled (a picture the game has but no slot uses)' },
  ],
};
export const SLOT_EMPTY_PICTURES: { options: Choice[] } = {
  options: [
    { value: 'GreatWorks_Empty.dds', label: 'Art or artifact slot, empty (the game’s)' },
    { value: 'GreatWorks_Book_Empty.dds', label: 'Writing slot, empty' },
    { value: 'GreatWorks_Music_Empty.dds', label: 'Music slot, empty' },
    { value: 'GreatWorks_Artifact_Empty.dds', label: 'Artifact, empty (a picture the game has but no slot uses)' },
  ],
};

/** What a change to a kind of city-state is, at the top of its editor. */
export const KIND_NOTE =
  'Every city-state of this kind shows these pictures, the game’s and this mod’s new ones alike.\nWhat the kind gives its friends and allies is fixed in the game’s code and matched to the kind by its number, so a mod cannot add a sixth kind or change what one gives; a city-state picks its kind in its own editor.';

export const KIND_ICON_PICTURES: { options: Choice[] } = {
  options: [
    { value: 'CityStateCultured.dds', label: 'Cultured symbol' },
    { value: 'CityStateMilitaristic.dds', label: 'Militaristic symbol' },
    { value: 'CityStateMaritime.dds', label: 'Maritime symbol' },
    { value: 'CityStateMercantile.dds', label: 'Mercantile symbol' },
    { value: 'CityStateReligious.dds', label: 'Religious symbol' },
  ],
};
export const KIND_TITLE_PICTURES: { options: Choice[] } = {
  options: [
    { value: 'CityStatePopupTop200.dds', label: 'Cultured heading picture' },
    { value: 'CityStatePopupTop100.dds', label: 'Militaristic heading picture' },
    { value: 'CityStatePopupTop300.dds', label: 'Maritime heading picture' },
    { value: 'CityStatePopupTop500.dds', label: 'Mercantile heading picture' },
    { value: 'CityStatePopupTop400.dds', label: 'Religious heading picture' },
  ],
};
export const KIND_BACKGROUND_PICTURES: { options: Choice[] } = {
  options: [
    { value: 'citystatebackgroundculture.dds', label: 'Cultured background' },
    { value: 'citystatebackgroundmilitary.dds', label: 'Militaristic background' },
    { value: 'citystatebackgroundmaritime.dds', label: 'Maritime background' },
    { value: 'citystatebackgroundmercantile.dds', label: 'Mercantile background' },
    { value: 'citystatebackgroundreligious.dds', label: 'Religious background' },
  ],
};

/** The six influence levels, by the names the screens look them up by (CityStateStatusHelper.lua 68-90). */
export const STATUS_ROWS: readonly Choice[] = [
  { value: 'MINOR_FRIENDSHIP_STATUS_ALLIES', label: 'Allies' },
  { value: 'MINOR_FRIENDSHIP_STATUS_FRIENDS', label: 'Friends' },
  { value: 'MINOR_FRIENDSHIP_STATUS_NEUTRAL', label: 'Neutral' },
  { value: 'MINOR_FRIENDSHIP_STATUS_AFRAID', label: 'Afraid (you could demand tribute)' },
  { value: 'MINOR_FRIENDSHIP_STATUS_ANGRY', label: 'Angry' },
  { value: 'MINOR_FRIENDSHIP_STATUS_WAR', label: 'At war' },
];

/**
 * The levels whose influence bar grows to the right (PositiveStatusMeter set, NegativeStatusMeter empty in the game) and
 * those whose bar grows to the left (the other way round). The screens draw a bar for each side a row fills and hide
 * the side it leaves empty (CityStateStatusHelper.lua 110-130), so filling the empty side would draw both bars at once.
 */
export const RIGHT_BAR_ROWS: readonly string[] = ['MINOR_FRIENDSHIP_STATUS_ALLIES', 'MINOR_FRIENDSHIP_STATUS_FRIENDS', 'MINOR_FRIENDSHIP_STATUS_NEUTRAL'];
export const LEFT_BAR_ROWS: readonly string[] = ['MINOR_FRIENDSHIP_STATUS_AFRAID', 'MINOR_FRIENDSHIP_STATUS_ANGRY', 'MINOR_FRIENDSHIP_STATUS_WAR'];

/** The bar column a level uses: the side the game fills for it. */
export const statusBarColumn = (row: string): 'PositiveStatusMeter' | 'NegativeStatusMeter' =>
  LEFT_BAR_ROWS.includes(row) ? 'NegativeStatusMeter' : 'PositiveStatusMeter';

export const RIGHT_BAR_WHY =
  'This level’s bar grows to the left (below no influence), so the game leaves the right-hand bar empty for it: filled, both bars would show at once. Its bar is under “Bar to the left”.';
export const LEFT_BAR_WHY =
  'This level’s bar grows to the right (from no influence up), so the game leaves the left-hand bar empty for it: filled, both bars would show at once. Its bar is under “Bar to the right”.';

/** What a change to an influence level is, at the top of its editor. */
export const STATUS_NOTE =
  'How every city-state’s banner and screens show your standing with it at this level.\nThe backdrop behind its symbol, the colour of its influence bar and the marker on the bar are set here. The six levels are found by their names, and which one applies is worked out by the game from your influence, so a mod cannot add a level or move where one starts (the influence thresholds are game rules).';

export const STATUS_ICON_PICTURES: { options: Choice[] } = {
  options: [
    { value: 'CityStateMeterBlue32.dds', label: 'Blue backdrop (allies)' },
    { value: 'CityStateMeterGreen32.dds', label: 'Green backdrop (friends)' },
    { value: 'CityStateMeterBlack32.dds', label: 'Black backdrop (neutral)' },
    { value: 'CityStateMeterOrange32.dds', label: 'Orange backdrop (afraid)' },
    { value: 'CityStateMeterRed32.dds', label: 'Red backdrop (angry, at war)' },
  ],
};
export const STATUS_BAR_PICTURES: { options: Choice[] } = {
  options: [
    { value: 'CityStateMeterBaseBlue.dds', label: 'Blue bar (allies)' },
    { value: 'CityStateMeterBaseGreen.dds', label: 'Green bar (friends)' },
    { value: 'CityStateMeterBaseGrey.dds', label: 'Grey bar (neutral)' },
    { value: 'CityStateMeterBaseOrange.dds', label: 'Orange bar (afraid)' },
    { value: 'CityStateMeterBaseRed.dds', label: 'Red bar (angry, at war)' },
  ],
};

/**
 * The five markers of the influence bar, by their place in the game's marker pictures
 * (CITY_STATE_INFLUENCE_METER_ICON_ATLAS, CityStateMeterFrameIcon32.dds, one row of five: IconTextureAtlases), as the
 * game's levels use them. At exactly no influence the screens show the grey one whatever the level says
 * (CityStateStatusHelper.lua 135-136).
 */
export const STATUS_MARKERS: readonly { value: number; label: string }[] = [
  { value: 0, label: 'Blue (allies)' },
  { value: 1, label: 'Green (friends)' },
  { value: 2, label: 'Red (angry, at war)' },
  { value: 3, label: 'Orange (afraid)' },
  { value: 4, label: 'Grey (neutral)' },
];
