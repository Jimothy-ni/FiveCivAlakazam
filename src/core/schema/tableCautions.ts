/** A setup table left out: its section in the notes, which holds the game's reason. */
const NOTE = (table: string) => `docs/reference/game-code/setup-lists-and-strategies.md#${table.toLowerCase()}`;


// Reasons to prefer a guided editor or test in game before relying on a raw table edit.
export const tableCautions: Record<string, { why: string; source: string }> = {
  // The computer players' tables with nothing a mod can change (setup-lists-and-strategies.md, Left out).
  UnitAIInfos: {
    source: 'docs/reference/game-code/setup-lists-and-strategies.md#unitaiinfos',
    why: /* UnitAITypes, CvEnums.h 1517-1564 */ 'The roles a unit can be given are a fixed list in the game’s code; a new one is a role the game does not know, and its only other setting is a name no screen shows. A unit’s roles are chosen on the unit, and an army’s places name them.',
  },
  MultiUnitPositions: {
    source: 'docs/reference/game-code/setup-lists-and-strategies.md#multiunitpositions',
    why: /* CvArmyAI.cpp 463 */ 'The four places of a unit in an army are names the army code compares; a new one is never used, and their other settings are names no screen shows. An army’s places pick one of the four.',
  },
  EmphasizeInfos: {
    source: 'docs/reference/game-code/setup-lists-and-strategies.md#emphasizeinfos',
    why: /* CvEmphasisClasses.cpp, CvCity.cpp 1810 */ 'The game loads this and nothing uses it. Telling a city’s citizens to favour food or gold is a different system, fixed in the game.',
  },
  EmphasizeInfo_Yields: {
    source: 'docs/reference/game-code/setup-lists-and-strategies.md#emphasizeinfo_yields',
    why: 'Part of a list nothing in the game uses, so changing it changes nothing.',
  },
  CivilianAttackPriorities: {
    source: 'docs/reference/game-code/setup-lists-and-strategies.md#civilianattackpriorities',
    why: /* CvTacticalAI.cpp 10593-10597 */ 'Three levels compared by name in the battle code, with no setting of their own; how much computer players want to capture a unit is the level chosen on the unit.',
  },
  SpecialUnit_CarrierUnitAI: {
    source: 'docs/reference/game-code/setup-lists-and-strategies.md#specialunit_carrierunitai',
    why: /* CvSpecialUnitInfo::isCarrierUnitAIType has no caller */ 'The game loads it for each kind of carried unit and never uses it, so an entry here changes nothing.',
  },
  SpecialistFlavors: {
    source: 'docs/reference/game-code/setup-lists-and-strategies.md#specialistflavors',
    why: /* CvSpecialistInfo::getFlavorValue has no caller */ 'Empty in the game, and never used for a specialist, so an entry here changes nothing.',
  },
  Improvement_FreshWaterYields: {
    source: 'docs/reference/game-code/other-settings.md#improvement_freshwateryields',
    why: /* CvPlot.cpp 7132-7135; CvPlot.cpp 7300 and 10003, CvBuilderTaskingAI.cpp 2037 */ 'The game reads it but never adds it to a tile’s yield, so an entry here does nothing. “Next to fresh water, once a technology is known” is the list that works.',
  },
  Trait_FreePromotions: {
    source: 'docs/reference/game-code/ability-and-improvement-lists.md#trait_freepromotions',
    why: /* CvTraitClasses.cpp loads only Trait_FreePromotionUnitCombats, 1020-1042; "Units of a type start with a promotion", CvUnit.cpp 483-495 */ 'The game never reads it, so an entry here does nothing. To give units a promotion from the start, use “Units of a type start with a promotion” on the unique ability, and tick every type for every unit that fights. Workers, Settlers and Great People have no type and get none.',
  },
  // religions-great-works-routes.md, "What 5CAM offers, and what it leaves out". Religions are a new kind
  // (the general symbol in text avoids the city-state screen's error).
  GreatWorkClasses: {
    source: 'docs/reference/game-code/religions-great-works-routes.md#greatworkclasses',
    why: 'The four kinds of Great Work (art, artifact, writing, music) are named in the game’s code: swapping, themes and the screens know only these four, and assume art and artifacts share one slot, so a new kind or a changed slot would break them. A new Great Work is one of the four, chosen under “What kind”.',
  },
  GreatWorkArtifactClasses: {
    source: 'docs/reference/game-code/other-settings.md#greatworkartifactclasses',
    why: /* ChooseArchaeologyPopup.lua 118-146 */ 'The game knows six kinds of dig site by name, so a new kind would never be found. To add something to dig up, make a new Great Work and choose the kind of site it is found at. (The sixth kind gives a Great Work of Writing, not an artifact.)',
  },
  // Screen tables with nothing a mod can change (encyclopedia-and-screens.md Part 5).
  Cursors: {
    source: 'docs/reference/game-code/encyclopedia-and-screens.md#cursors',
    why: 'The game asks for each mouse cursor by a fixed number, so a new one is never used. A cursor picture of your own is not offered.',
  },
  Notifications: {
    source: 'docs/reference/game-code/encyclopedia-and-screens.md#notifications',
    why: 'The game sends each of these messages by a name fixed in it, so a new one is never sent.',
  },
  Contacts: {
    source: 'docs/reference/game-code/encyclopedia-and-screens.md#contacts',
    why: 'Nothing reads it: neither the game’s code nor any of its screens asks for this list, which holds only numbers and names.',
  },
  // setup-lists-and-strategies.md, "Left out": none has words or a setting a screen shows that a change could reach,
  // or the code fixes it.
  Domains: {
    source: NOTE('Domains'),
    why: 'The five kinds of unit (land, sea, air, immobile, hover) are a list fixed in the game’s code and checked by name when it loads, so a new one is never used; their names are shown on no screen (the tech tree reads only their numbers). Units, promotions and buildings pick a kind in their editors.',
  },
  Regions: {
    source: NOTE('Regions'),
    why: 'The map script’s kinds of region are the numbers 1 to 8 fixed in its code; this table only turns the start-bias names into those numbers, so a new region is never placed on any map, and its words are shown on no screen. Start bias is offered on the civilization.',
  },
  ResourceClasses: {
    source: NOTE('ResourceClasses'),
    why: 'Only names and a spacing number. The spacing is read when a ready-made map places its resources at random (such as Earth) and in the Scramble for Africa scenario: two resources of the same class are kept that far apart. The map types that make a new random map never read it. Whether a resource is strategic or a luxury is set on the resource.',
  },
  CitySizes: {
    source: NOTE('CitySizes'),
    why: 'The game’s code never loads it: a city’s drawn size is small, medium or large by its population divided by 7, fixed in the code. It holds only names.',
  },
  InvisibleInfos: {
    source: 'docs/reference/game-code/other-settings.md#invisibleinfos',
    why: /* NUM_INVISIBLE_TYPES 1, CvPlot.h 43; CvPlot.cpp 8883 and 8908 return early; CvUnit::isInvisible, CvUnit.cpp 11820-11825 */ 'The game keeps sight of hidden units for exactly one kind, and its code skips any other kind instead of storing it: a unit given a second kind is hidden from every other team for good, since nothing can ever see that kind. It does not crash; its words are shown on no screen. The closest goal: a promotion that hides a unit as a submarine is hidden, seen only by units that see submarines.',
  },
  Attitudes: {
    source: NOTE('Attitudes'),
    why: 'Neither the game’s code nor any screen reads it: a leftover of an older game. Leaders’ attitudes are their diplomacy settings and lines, offered on the leader.',
  },
  Trades: {
    source: NOTE('Trades'),
    why: 'Neither the game’s code nor any screen reads it: a leftover of an older game. What can be traded in a deal is a list fixed in the game’s code.',
  },
  DenialInfos: {
    source: NOTE('DenialInfos'),
    why: 'Empty, and neither the game’s code nor any screen reads it: a leftover of an older game.',
  },
  MemoryInfos: {
    source: NOTE('MemoryInfos'),
    why: 'Empty, and never read: what a computer player remembers is coded situation by situation, timed by rules on the Game rules page.',
  },
  MajorCivApproachTypes: {
    source: NOTE('MajorCivApproachTypes'),
    why: 'The seven ways a leader can treat a civilization are a list fixed in the game’s code, which copies exactly that many leader biases, so a new one is never used; it holds only names. A leader’s biases are offered on the leader.',
  },
  MinorCivApproachTypes: {
    source: NOTE('MinorCivApproachTypes'),
    why: 'The five ways a leader can treat a city-state are a list fixed in the game’s code, so a new one is never used; it holds only names. A leader’s biases are offered on the leader.',
  },
  ApplicationInfo: {
    source: NOTE('ApplicationInfo'),
    why: 'Written by the game itself (its build number) each time it gets its lists ready, so what a mod writes here would be overwritten.',
  },
  ScannedFiles: {
    source: NOTE('ScannedFiles'),
    why: 'Written by the game itself: the files it read when it last got its lists ready, with their dates. What a mod adds here would confuse it.',
  },
  DownloadableContent: {
    source: NOTE('DownloadableContent'),
    why: 'Written by the game itself: the downloads installed on this computer. What a mod adds here would be a download nobody has.',
  },
  SeaLevels: {
    source: 'docs/reference/game-code/other-settings.md#sealevels',
    why: /* CvPreGame.cpp 1928; PangaeaWorld.lua 17 and 38, ContinentsWorld.lua and FourContinentsWorld.lua 31 and 52; CvMap.cpp 330-334 */ 'Every new game uses the medium sea level, whatever is set here, and nothing reads a new one. Many map types have their own “Sea level” choice when you set up a game.',
  },
  Climates: {
    source: 'docs/reference/game-code/other-settings.md#climates',
    why: /* CvPreGame.cpp 1927; Brave New World’s FeatureGenerator.lua 268; CvInfos.cpp 5904-5922 */ 'Every new game uses the temperate climate, whatever is set here, and nothing reads a new one. Many map types have their own temperature and rainfall choices when you set up a game.',
  },
  Calendars: {
    source: NOTE('Calendars'),
    why: 'The kinds of calendar are a list fixed in the game’s code, and every new game uses the usual one; a new one would show no date, and its words are shown nowhere. How fast years pass is the game speed’s list of turns, which is offered. The month names are offered under “Month name in dates”.',
  },
  Seasons: {
    source: 'docs/reference/game-code/other-settings.md#seasons',
    why: /* GameCalendarUtilities.lua 86-90 and 177-181; CvGameTextMgr.cpp 113-119; CvPreGame.cpp 1932 */ 'Read only for the seasons calendar, and every game starts on the usual calendar, so its words are never seen.',
  },
  MultiplayerOptions: {
    source: NOTE('MultiplayerOptions'),
    why: 'The multiplayer lobby’s own settings, a list fixed in the game and set by the lobby’s own controls. No screen reads what is here.',
  },
  PlayerOptions: {
    source: NOTE('PlayerOptions'),
    why: /* G315: whether a mod's Default sets it; the engine reads it, its code is not public. */ 'Each player’s own interface choices (quick moves, quick combat, end turn by itself), set in the options menu from the player’s saved settings. A mod’s first choice for a new player is not offered, as it is not known to work.',
  },
  // ruins-victories-congress.md, "Left out": Civilization IV's voting tables, which Brave New World loads
  // and never uses, and the names of the game's fixed resolution decisions.
  Votes: {
    source: 'docs/reference/game-code/ruins-victories-congress.md#votes',
    why: /* CvInfos.cpp 6094-6190; CvGame.cpp 1145-1158; CvGame::reset asserts it, CvGame.cpp 1145 */ 'A leftover from Civilization IV’s voting. The game loads it and never uses it. Its entries must not be removed: the game expects at least one. Brave New World’s World Congress uses its resolutions instead, which 5CAM offers.',
  },
  VoteSources: {
    source: 'docs/reference/game-code/ruins-victories-congress.md#votesources',
    why: /* CvInfos.cpp 6750-6796; CvGame.cpp 1153-1207; CvTeam.cpp 2667-2685; CvGame::reset asserts it, CvGame.cpp 1153 */ 'A leftover from Civilization IV’s voting. The game loads it and never uses it. Its entries must not be removed: the game expects at least one.',
  },
  Vote_DiploVotes: {
    source: 'docs/reference/game-code/ruins-victories-congress.md#vote_diplovotes',
    why: /* CvInfos.cpp 6187 */ 'A leftover from Civilization IV’s voting. Nothing in the game uses it.',
  },
  ResolutionDecisions: {
    source: 'docs/reference/game-code/ruins-victories-congress.md#resolutiondecisions',
    why: /* CvEnums.h 1362-1376 */ 'The names of the World Congress’s kinds of vote and pick, which are fixed in the game: a new one would do nothing, and one with another number would change every resolution. A resolution of this mod is voted on Yea or Nay, and its proposer’s pick follows its effects.',
  },
  // The old "hurry" system (ruins-victories-congress.md Part D and its left-out section).
  HurryInfos: {
    source: 'docs/reference/game-code/other-settings.md#hurryinfos',
    why: /* PolicyPrereq, counted in CvPlayer.cpp 20965-20970; CvPlayer::IsHasAccessToHurry, 18331-18334; the policy-side hurry is commented out, CvPolicyClasses.cpp 218 and 1651-1656; CvEconomicAI::DoHurry, CvEconomicAI.cpp 1711-1782; CvCity.cpp 4782 */ 'An old way to rush production. In Brave New World players have no button for it, so a change here does nothing for them. To make buying with gold cheaper, set the gold purchase cost on a policy or a building.',
  },
  // docs/reference/game-code/art-sounds-map-scripts.md, "Left out": the game's program owns these
  // lists; a mod can only choose among their rows, which 5CAM's boxes and recordings do.
  ArtStyleTypes: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#artstyletypes',
    why: /* America, Asia, Africa, Europe, Mediterranean, Polynesian, Ruins, CivilizationV_DX11.exe 0x557cd4-0x557d10; CvPlayer.cpp 4025-4033 */ 'The seven city looks come from a list fixed in the game, so a new one has no city art. “City look” on a civilization or a city-state chooses one of the seven.',
  },
  AnimationCategories: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#animationcategories',
    why: 'Empty, and the game never uses it. A unit’s animations come from its model.',
  },
  AnimationPath_Entries: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#animationpath_entries',
    why: 'Empty, and nothing in the game asks for it. A unit’s animations come from its model (Maps and media, “3D model”).',
  },
  AnimationPaths: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#animationpaths',
    why: /* CvEnums.h 1777-1828 */ 'The 41 animation paths are a list fixed in the game, so a new one is never played. What a unit does on screen is its model’s animations.',
  },
  EntityEvent_AnimationPaths: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#entityevent_animationpaths',
    why: /* CvInfos.cpp 6209-6229 */ 'Which movements each animation plays. These belong to the game and cannot be changed usefully.',
  },
  EntityEvents: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#entityevents',
    why: /* CvDllDatabaseUtility.cpp 351; CvInfos.cpp 883-886, 3809-3810 */ 'The 34 animation events the game plays on a unit; a model’s animations are tied to fixed event numbers, so a new event has nothing to play. A mission or a build plays one of the game’s.',
  },
  Audio_ScriptTypes: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#audio_scripttypes',
    why: /* Civ5EngineDatabaseSchema.sql 183, 290-293 */ 'The four ways the game plays a sound. The list is fixed in the game, so a new one does nothing.',
  },
  Audio_SoundLoadTypes: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#audio_soundloadtypes',
    why: /* Civ5EngineDatabaseSchema.sql 182, 309-312 */ 'How the game loads a sound file. The list is fixed in the game, so a new one does nothing. 5CAM’s recordings use the game’s kinds.',
  },
  Audio_SoundTypes: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#audio_soundtypes',
    why: 'Each kind of sound follows one of the volume sliders on the options screen. The game refuses a kind it does not know. 5CAM’s recordings use the game’s kinds.',
  },
  Audio_SpeakerChannels: {
    source: 'docs/reference/game-code/art-sounds-map-scripts.md#audio_speakerchannels',
    why: /* Civ5EngineDatabaseSchema.sql 180, 295-307 */ 'The speakers the game can send a sound to. The list is fixed in the game, so a new one does nothing.',
  },
};
