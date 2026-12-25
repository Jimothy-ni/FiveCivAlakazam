# How the Civ V game code uses its database tables

Notes on what the game's own code does with the tables of its database, with the file, function and line. A table 5CAM
leaves out has its reason here too (`tests/db-coverage.test.ts` looks for it).

**They come from reading the code, not from playing.** A reading can be wrong, and hardly anything here has been seen in a
running game.

## Source

- The Brave New World game code Firaxis released (`CvGameCoreDLL_Expansion2`), as it was on 2014-06-10. The notes call it
  "the Firaxis DLL source", name files in it by their relative path, and give line numbers of that version.
- The installed game is newer (below). What only the game can show is in [the list of things to try](../../game-tests.md).
- The code itself is not kept in this repo. To run the tests and `tools/define-readers.mjs` against a copy of your own, set
  `CIV5_DLL_SOURCE` to its folder (the one that holds `CvGameCoreDLL_Expansion2/`).
- Base rows for each table: `docs/reference/civ5db/<Table>.csv`.

## The installed game is newer

The source is of June 2014. After it came the patch of October 2014 (1.0.3.276), and Steam's Windows game now has a DLL
linked again on 2026-11-10 (`CvGameCore_Expansion2.dll`, file version 3.0.3.0: the date is in its header). It was compared
with the source on 2026-12-25: [installed-dll.md](installed-dll.md) has how, what differs, and what the comparison cannot
show. In short:

- Every table, column and rule the source names, the DLL names too, in as many places. It names two more: the rule
  `WARMONGER_ON_CITY_STATE_MULTIPLIER` and the column `Eras.WarmongerPercent`. Both cut warmonger points.
- No setting these notes call unread was found being read.
- It has 38 hooks for Lua (`GameEvents`) the source has no call for.

So a note here says what the 2014 source does, and holds for the installed game as far as names go. A change of a
calculation that names nothing new would not have been seen, except where installed-dll.md says the place was followed.

## Files

- `installed-dll.md`: the installed game's DLL against the 2014 source: what differs, and how it was found.
- `ability-and-improvement-lists.md`: 29 lists of abilities, improvements, technologies, policies, units and terrain
  (Trait_*, Improvement_*, Technology_*, Policy_PrereqORPolicies, Unit_UniqueNames, Civilization_DisableTechs,
  Build_TechTimeChanges, BuildFeatures, Feature_*, Terrain_*).
- `terrain-and-specialists.md`: Terrains, Features and Specialists; fresh water and mountains.
- `civilization-starts.md`: what a civilization starts with, the other columns of Civilizations, and wonder pictures.
- `projects.md`: Projects and their four lists, the spaceship and shared technologies.
- `policy-branches.md`: PolicyBranchTypes and PolicyBranch_Disables, and the policy screen.
- `city-states.md`: MinorCivilizations, their city names, leanings and kinds.
- `religions-great-works-routes.md`: Religions, Great Works with their classes, slots and dig sites, Routes and Processes,
  and their lists.
- `ruins-victories-congress.md`: unit types, ancient ruins, natural wonders, hurrying, victories, the World Congress, and
  the vote tables left over from Civilization IV.
- `setup-lists-and-strategies.md`: the 68 tables of the fixed lists, map and setup, and the computer players' strategies.
- `encyclopedia-and-screens.md`: Concepts (encyclopedia pages), HistoricRankings, and why the other screen tables are left
  out.
- `art-sounds-map-scripts.md`: the art, animation, sound and map script tables the program fills or reads itself.
- `other-settings.md`: every setting outside the guided editors: what the game does with it, and whether 5CAM offers it.
- `keyboard-shortcuts-and-post-defines.md`: the keys of unit orders and controls, and the rules set after loading.
- `diplomacy-lines.md`: Diplomacy_Responses, what a leader says: how the game picks a line, the situations the code asks
  for and what an empty one does.
- `pictures.md`: a leader's still scene, a wonder's picture and a civilization's map picture: who reads them, their sizes
  and formats.
- `resource-placement.md`: where a resource comes from: what random maps place, what places the rest, and a starting
  amount's reach.

In these notes *state 1* is a table 5CAM can add rows to, *state 2* one whose rows it can change, and *state 3* one it
leaves out.

Who reads each global rule is not a note but a generated file, `src/core/schema/defineReaders.generated.ts`, written by
`node tools/define-readers.mjs` from the Firaxis DLL source (comments removed) and the installed game's Lua files and
binaries; `tools/shipped-dll.mjs` finds each rule in the installed DLL. `--check` fails when it is out of date. Of the
1,703 Defines rows, 1,480 are read by the game code; 199 are loaded and never used, 12 are overwritten by
CvDllDatabaseUtility.cpp 254-266, 5 are read only by screens and 4 only by map scripts, 1 only by the program, 1 only by
the installed DLL, 1 by nothing. The hints that cite lines for the rest are in `src/core/schema/defineWords.ts`.
