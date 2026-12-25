# What 5CAM can write into a mod

_Made from `src/core/methodCatalog.ts`: run `UPDATE_DOCS=1 npx vitest run tests/methodCatalog.test.ts` to remake it, and do not edit it by hand._

Everything 5CAM can put in a mod: what it does in the game and what to know about it. The preview lists the ones your
mod uses under “Technical details” of each part. The small print of each is for modders: the kind of file it is written in, and
the game’s own names for the lists it writes to.

## New items based on the game’s

### New unit based on one of the game’s

A new unit that starts with everything one of the game’s own has. It is made as the game loads, so it follows the game the player has.

- It keeps most of what the unit it is based on has; the list What it keeps shows exactly what.

For: Unit.

<sub>`unit.clone` · written as SQL · `Units`, `Unit_AITypes`, `Unit_FreePromotions`, `Unit_ClassUpgrades`, `Unit_Flavors`, `Unit_ResourceQuantityRequirements`, `Unit_Builds`, `Unit_BuildingClassRequireds`, `Unit_YieldFromKills`, `Unit_Buildings`, `Unit_GreatPersons`, `Unit_NotAITypes`, `Unit_ProductionModifierBuildings`, `Unit_ProductionTraits`, `Unit_TechTypes`, `UnitGameplay2DScripts`</sub>

### New building based on one of the game’s

A new building that starts with everything one of the game’s own has. It is made as the game loads, so it follows the game the player has.

- It keeps most of what the building it is based on has; the list What it keeps shows exactly what.

For: Building.

<sub>`building.clone` · written as SQL · `Buildings`, `Building_Flavors`, `Building_FreeUnits`, `Building_YieldChanges`, `Building_YieldModifiers`, `Building_ResourceYieldChanges`, `Building_TerrainYieldChanges`, `Building_SeaPlotYieldChanges`, `Building_SpecialistYieldChanges`, `Building_TechEnhancedYieldChanges`, `Building_LocalResourceOrs`, `Building_ClassesNeededInCity`, `Building_AreaYieldModifiers`, `Building_BuildingClassHappiness`, `Building_BuildingClassYieldChanges`, `Building_DomainFreeExperiencePerGreatWork`, `Building_DomainFreeExperiences`, `Building_DomainProductionModifiers`, `Building_FeatureYieldChanges`, `Building_FreeSpecialistCounts`, `Building_GlobalYieldModifiers`, `Building_HurryModifiers`, `Building_LakePlotYieldChanges`, `Building_LocalResourceAnds`, `Building_LockedBuildingClasses`, `Building_PrereqBuildingClasses`, `Building_ResourceCultureChanges`, `Building_ResourceFaithChanges`, `Building_ResourceQuantity`, `Building_ResourceQuantityRequirements`, `Building_ResourceYieldModifiers`, `Building_RiverPlotYieldChanges`, `Building_SeaResourceYieldChanges`, `Building_TechAndPrereqs`, `Building_ThemingBonuses`, `Building_UnitCombatFreeExperiences`, `Building_UnitCombatProductionModifiers`, `Building_YieldChangesPerPop`, `Building_YieldChangesPerReligion`</sub>

### New improvement based on one of the game’s

A new improvement that takes its looks and its main settings from one of the game’s.

- It keeps only the main settings of the improvement it is based on; set its terrains and yields here.

For: Improvement.

<sub>`improvement.clone` · written as SQL · `Improvements`</sub>

### New resource based on one of the game’s

A new resource that starts with what one of the game’s own has: what it gives, the improvement that connects it and where it can lie.

- The game’s random maps never place it: they place only the game’s own resources. Ready-made maps that place resources at random (Earth, the Americas, Asia, the Mediterranean, Mesopotamia and five from the map packs) do, by its placement settings. Elsewhere players get it when it is scattered over the map, or through a building that provides it, an ability that puts it in the first cities, a starting amount, or mercantile city-states (the editor warns when it has none).

For: Resource.

<sub>`resource.clone` · written as SQL · `Resources`, `Resource_YieldChanges`, `Resource_Flavors`, `Improvement_ResourceTypes`, `Improvement_ResourceType_Yields`, `Resource_TerrainBooleans`, `Resource_FeatureBooleans`, `Resource_FeatureTerrainBooleans`, `Resource_QuantityTypes`</sub>

### A new era after the last one

A new era after the Information Era, based on one of the game’s.

- Always after the last era; it cannot go between two of the game’s eras.

For: Era.

<sub>`era.clone_append` · written as SQL · `Eras`, `Era_Soundtracks`, `Era_NewEraVOs`, `Era_CitySoundscapes`</sub>

### New item based on one of the game’s

A new item that starts with everything one of the game’s own has. It is made as the game loads, so it follows the game the player has.

- It keeps most of what the item it is based on has; the list What it keeps shows exactly what. A policy’s place in its branch is set on its own.

For: Promotion, Social policy, Religious belief, Game speed, Difficulty level, Project, City-state, City focus, Combat type, Ancient ruin reward, Victory, World Congress resolution, World Congress special session, World Congress name, World Congress project, World Congress project reward.

<sub>`cloned.clone` · written as SQL · `UnitPromotions`, `Policies`, `Beliefs`, `GameSpeeds`, `HandicapInfos`, `Projects`, `MinorCivilizations`, `Processes`, `UnitCombatInfos`, `GoodyHuts`, `Victories`, `Resolutions`, `LeagueSpecialSessions`, `LeagueNames`, `LeagueProjects`, `LeagueProjectRewards`, `UnitPromotions_CivilianUnitType`, `UnitPromotions_Domains`, `UnitPromotions_Features`, `UnitPromotions_PostCombatRandomPromotion`, `UnitPromotions_Terrains`, `UnitPromotions_UnitClasses`, `UnitPromotions_UnitCombatMods`, `Policy_BuildingClassCultureChanges`, `Policy_BuildingClassHappiness`, `Policy_BuildingClassProductionModifiers`, `Policy_BuildingClassTourismModifiers`, `Policy_BuildingClassYieldChanges`, `Policy_BuildingClassYieldModifiers`, `Policy_CapitalYieldChanges`, `Policy_CapitalYieldModifiers`, `Policy_CapitalYieldPerPopChanges`, `Policy_CityYieldChanges`, `Policy_CoastalCityYieldChanges`, `Policy_Disables`, `Policy_Flavors`, `Policy_FreeItems`, `Policy_FreePromotions`, `Policy_FreePromotionUnitCombats`, `Policy_FreeUnitClasses`, `Policy_GreatWorkYieldChanges`, `Policy_HurryModifiers`, `Policy_ImprovementCultureChanges`, `Policy_ImprovementYieldChanges`, `Policy_SpecialistExtraYields`, `Policy_TourismOnUnitCreation`, `Policy_UnitCombatFreeExperiences`, `Policy_UnitCombatProductionModifiers`, `Policy_ValidSpecialists`, `Policy_YieldModifiers`, `Belief_BuildingClassFaithPurchase`, `Belief_BuildingClassHappiness`, `Belief_BuildingClassTourism`, `Belief_BuildingClassYieldChanges`, `Belief_CityYieldChanges`, `Belief_EraFaithUnitPurchase`, `Belief_FeatureYieldChanges`, `Belief_HolyCityYieldChanges`, `Belief_ImprovementYieldChanges`, `Belief_MaxYieldModifierPerFollower`, `Belief_ResourceHappiness`, `Belief_ResourceQuantityModifiers`, `Belief_ResourceYieldChanges`, `Belief_TerrainYieldChanges`, `Belief_YieldChangeAnySpecialist`, `Belief_YieldChangeNaturalWonder`, `Belief_YieldChangePerForeignCity`, `Belief_YieldChangePerXForeignFollowers`, `Belief_YieldChangeTradeRoute`, `Belief_YieldChangeWorldWonder`, `Belief_YieldModifierNaturalWonder`, `GameSpeed_Turns`, `HandicapInfo_AIFreeTechs`, `HandicapInfo_FreeTechs`, `Project_Flavors`, `Project_Prereqs`, `Project_ResourceQuantityRequirements`, `MinorCivilization_Flavors`, `Process_ProductionYields`, `Process_Flavors`, `BuildingClass_VictoryThresholds`, `Project_VictoryThresholds`, `VictoryPointAwards`</sub>

### A World Congress project’s own city focus and starting resolution

What cities work on to add production to the project, and the resolution that starts it unless one of your own does.

- Computer players value a new project less than the game’s three, which they know by name.

For: World Congress project.

<sub>`leagueproject.companions` · written as SQL · `Processes`, `Process_Flavors`, `Process_ProductionYields`, `Resolutions`</sub>

## Lists of an item

### Lists added to or removed from something in the game

Entries added to or removed from the lists of something in the game, such as a unit’s free promotions or a building’s yields.

- Only the lists the editor offers for that kind of item.

For: Change to the game.

<sub>`tweak.child_rows` · written as SQL · `Unit_ResourceQuantityRequirements`, `Unit_ClassUpgrades`, `Unit_FreePromotions`, `Unit_YieldFromKills`, `Unit_UniqueNames`, `Unit_AITypes`, `Unit_Builds`, `Unit_Flavors`, `Unit_BuildingClassRequireds`, `Unit_Buildings`, `Unit_GreatPersons`, `Unit_NotAITypes`, `Unit_ProductionModifierBuildings`, `Unit_ProductionTraits`, `Unit_TechTypes`, `Building_YieldChanges`, `Building_SeaPlotYieldChanges`, `Building_ResourceYieldChanges`, `Building_TerrainYieldChanges`, `Building_SpecialistYieldChanges`, `Building_YieldModifiers`, `Building_FreeUnits`, `Building_LocalResourceOrs`, `Building_ClassesNeededInCity`, `Building_ResourceQuantityRequirements`, `Building_Flavors`, `Building_TechEnhancedYieldChanges`, `Building_AreaYieldModifiers`, `Building_BuildingClassHappiness`, `Building_BuildingClassYieldChanges`, `Building_DomainFreeExperiencePerGreatWork`, `Building_DomainFreeExperiences`, `Building_DomainProductionModifiers`, `Building_FeatureYieldChanges`, `Building_FreeSpecialistCounts`, `Building_GlobalYieldModifiers`, `Building_HurryModifiers`, `Building_LakePlotYieldChanges`, `Building_LocalResourceAnds`, `Building_LockedBuildingClasses`, `Building_PrereqBuildingClasses`, `Building_ResourceCultureChanges`, `Building_ResourceFaithChanges`, `Building_ResourceQuantity`, `Building_ResourceYieldModifiers`, `Building_RiverPlotYieldChanges`, `Building_SeaResourceYieldChanges`, `Building_TechAndPrereqs`, `Building_ThemingBonuses`, `Building_UnitCombatFreeExperiences`, `Building_UnitCombatProductionModifiers`, `Building_YieldChangesPerPop`, `Building_YieldChangesPerReligion`, `Improvement_Yields`, `Improvement_TechYieldChanges`, `Improvement_RiverSideYields`, `Improvement_HillsYields`, `Improvement_CoastalLandYields`, `Improvement_AdjacentMountainYieldChanges`, `Improvement_AdjacentCityYields`, `Improvement_RouteYieldChanges`, `Improvement_TechFreshWaterYieldChanges`, `Improvement_TechNoFreshWaterYieldChanges`, `Improvement_PrereqNatureYields`, `Improvement_YieldPerEra`, `Improvement_ValidImprovements`, `Improvement_Flavors`, `Improvement_ValidTerrains`, `Improvement_ValidFeatures`, `Resource_YieldChanges`, `Resource_Flavors`, `Improvement_ResourceTypes`, `Improvement_ResourceType_Yields`, `Resource_TerrainBooleans`, `Resource_FeatureBooleans`, `Resource_FeatureTerrainBooleans`, `Resource_QuantityTypes`, `Technology_PrereqTechs`, `Technology_ORPrereqTechs`, `Technology_FreePromotions`, `Technology_DomainExtraMoves`, `Technology_Flavors`, `Technology_TradeRouteDomainExtraRange`, `Policy_BuildingClassYieldChanges`, `Policy_PrereqPolicies`, `Policy_PrereqORPolicies`, `Policy_BuildingClassCultureChanges`, `Policy_BuildingClassHappiness`, `Policy_BuildingClassProductionModifiers`, `Policy_BuildingClassTourismModifiers`, `Policy_BuildingClassYieldModifiers`, `Policy_CapitalYieldChanges`, `Policy_CapitalYieldModifiers`, `Policy_CapitalYieldPerPopChanges`, `Policy_CityYieldChanges`, `Policy_CoastalCityYieldChanges`, `Policy_Disables`, `Policy_Flavors`, `Policy_FreeItems`, `Policy_FreePromotions`, `Policy_FreePromotionUnitCombats`, `Policy_FreeUnitClasses`, `Policy_GreatWorkYieldChanges`, `Policy_HurryModifiers`, `Policy_ImprovementCultureChanges`, `Policy_ImprovementYieldChanges`, `Policy_SpecialistExtraYields`, `Policy_TourismOnUnitCreation`, `Policy_UnitCombatFreeExperiences`, `Policy_UnitCombatProductionModifiers`, `Policy_ValidSpecialists`, `Policy_YieldModifiers`, `Belief_BuildingClassYieldChanges`, `Belief_BuildingClassFaithPurchase`, `Belief_BuildingClassHappiness`, `Belief_BuildingClassTourism`, `Belief_CityYieldChanges`, `Belief_EraFaithUnitPurchase`, `Belief_FeatureYieldChanges`, `Belief_HolyCityYieldChanges`, `Belief_ImprovementYieldChanges`, `Belief_MaxYieldModifierPerFollower`, `Belief_ResourceHappiness`, `Belief_ResourceQuantityModifiers`, `Belief_ResourceYieldChanges`, `Belief_TerrainYieldChanges`, `Belief_YieldChangeAnySpecialist`, `Belief_YieldChangeNaturalWonder`, `Belief_YieldChangePerForeignCity`, `Belief_YieldChangePerXForeignFollowers`, `Belief_YieldChangeTradeRoute`, `Belief_YieldChangeWorldWonder`, `Belief_YieldModifierNaturalWonder`, `UnitPromotions_CivilianUnitType`, `UnitPromotions_Domains`, `UnitPromotions_Features`, `UnitPromotions_PostCombatRandomPromotion`, `UnitPromotions_Terrains`, `UnitPromotions_UnitClasses`, `UnitPromotions_UnitCombatMods`, `UnitPromotions_UnitCombats`, `Era_NewEraVOs`, `GameSpeed_Turns`, `HandicapInfo_FreeTechs`, `HandicapInfo_AIFreeTechs`, `HandicapInfo_Goodies`, `SpecialistYields`, `Terrain_Yields`, `Terrain_HillsYieldChanges`, `Terrain_RiverYieldChanges`, `Feature_YieldChanges`, `Feature_HillsYieldChanges`, `Feature_RiverYieldChanges`, `Feature_TerrainBooleans`, `Build_TechTimeChanges`, `BuildFeatures`, `Trait_ImprovementYieldChanges`, `Trait_SpecialistYieldChanges`, `Trait_UnimprovedFeatureYieldChanges`, `Trait_YieldChangesPerTradePartner`, `Trait_FreePromotionUnitCombats`, `Trait_MovesChangeUnitCombats`, `Trait_MaintenanceModifierUnitCombats`, `Trait_ResourceQuantityModifiers`, `Trait_YieldChanges`, `Trait_YieldModifiers`, `Trait_YieldChangesStrategicResources`, `Trait_YieldChangesNaturalWonder`, `Trait_YieldChangesIncomingTradeRoute`, `Trait_ExtraYieldThresholds`, `Trait_FreeResourceFirstXCities`, `Trait_NoTrain`, `Trait_Terrains`, `Civilization_CityNames`, `Civilization_SpyNames`, `Civilization_UnitClassOverrides`, `Civilization_BuildingClassOverrides`, `Civilization_FreeBuildingClasses`, `Civilization_FreeTechs`, `Civilization_FreeUnits`, `Civilization_DisableTechs`, `Civilization_Start_Along_Ocean`, `Civilization_Start_Along_River`, `Civilization_Start_Place_First_Along_Ocean`, `Civilization_Start_Region_Priority`, `Civilization_Start_Region_Avoid`, `Civilization_Religions`, `Project_Prereqs`, `Project_ResourceQuantityRequirements`, `Project_Flavors`, `PolicyBranch_Disables`, `MinorCivilization_CityNames`, `MinorCivilization_Flavors`, `Route_TechMovementChanges`, `Route_Yields`, `Route_ResourceQuantityRequirements`, `Process_ProductionYields`, `Process_Flavors`, `Concepts_RelatedConcept`, `UnitCombat_Promotions`, `Goody_Handicaps`, `BuildingClass_VictoryThresholds`, `Project_VictoryThresholds`, `VictoryPointAwards`, `AIEconomicStrategy_Player_Flavors`, `AIEconomicStrategy_City_Flavors`, `AIEconomicStrategy_PersonalityFlavorThresholdMods`, `AIMilitaryStrategy_Player_Flavors`, `AIMilitaryStrategy_City_Flavors`, `AIMilitaryStrategy_PersonalityFlavorThresholdMods`, `AICityStrategy_Flavors`, `AICityStrategy_PersonalityFlavorThresholdMods`, `AIGrandStrategy_Flavors`, `AIGrandStrategy_FlavorMods`, `AIGrandStrategy_Yields`, `CitySpecialization_Flavors`, `CitySpecialization_TargetYields`, `MultiUnitFormation_SlotEntries`, `SpecialUnit_ProductionTraits`, `Leader_Traits`, `Leader_Flavors`, `Leader_MajorCivApproachBiases`, `Leader_MinorCivApproachBiases`, `Diplomacy_Responses`</sub>

### Changes to its lists

Entries added to or removed from the item’s lists, such as its yields, free promotions and requirements.

- Only the lists the editor offers for that kind of item.

For: Unit, Building, Resource, Promotion, Social policy, Religious belief, Game speed, Difficulty level, Project, City-state, City focus, Victory, Era, Improvement, Technology, Civilization, Civilopedia page, Combat type, Ancient ruin reward, Computer players’ leaning.

<sub>`common.child_rows` · written as XML + SQL · `Unit_AITypes`, `Unit_FreePromotions`, `Unit_ClassUpgrades`, `Unit_Flavors`, `Unit_ResourceQuantityRequirements`, `Unit_Builds`, `Unit_BuildingClassRequireds`, `Unit_YieldFromKills`, `Unit_Buildings`, `Unit_GreatPersons`, `Unit_NotAITypes`, `Unit_ProductionModifierBuildings`, `Unit_ProductionTraits`, `Unit_TechTypes`, `UnitGameplay2DScripts`, `Building_Flavors`, `Building_FreeUnits`, `Building_YieldChanges`, `Building_YieldModifiers`, `Building_ResourceYieldChanges`, `Building_TerrainYieldChanges`, `Building_SeaPlotYieldChanges`, `Building_SpecialistYieldChanges`, `Building_TechEnhancedYieldChanges`, `Building_LocalResourceOrs`, `Building_ClassesNeededInCity`, `Building_AreaYieldModifiers`, `Building_BuildingClassHappiness`, `Building_BuildingClassYieldChanges`, `Building_DomainFreeExperiencePerGreatWork`, `Building_DomainFreeExperiences`, `Building_DomainProductionModifiers`, `Building_FeatureYieldChanges`, `Building_FreeSpecialistCounts`, `Building_GlobalYieldModifiers`, `Building_HurryModifiers`, `Building_LakePlotYieldChanges`, `Building_LocalResourceAnds`, `Building_LockedBuildingClasses`, `Building_PrereqBuildingClasses`, `Building_ResourceCultureChanges`, `Building_ResourceFaithChanges`, `Building_ResourceQuantity`, `Building_ResourceQuantityRequirements`, `Building_ResourceYieldModifiers`, `Building_RiverPlotYieldChanges`, `Building_SeaResourceYieldChanges`, `Building_TechAndPrereqs`, `Building_ThemingBonuses`, `Building_UnitCombatFreeExperiences`, `Building_UnitCombatProductionModifiers`, `Building_YieldChangesPerPop`, `Building_YieldChangesPerReligion`, `Resource_YieldChanges`, `Resource_Flavors`, `Improvement_ResourceTypes`, `Improvement_ResourceType_Yields`, `Resource_TerrainBooleans`, `Resource_FeatureBooleans`, `Resource_FeatureTerrainBooleans`, `Resource_QuantityTypes`, `UnitPromotions_CivilianUnitType`, `UnitPromotions_Domains`, `UnitPromotions_Features`, `UnitPromotions_PostCombatRandomPromotion`, `UnitPromotions_Terrains`, `UnitPromotions_UnitClasses`, `UnitPromotions_UnitCombatMods`, `Policy_BuildingClassCultureChanges`, `Policy_BuildingClassHappiness`, `Policy_BuildingClassProductionModifiers`, `Policy_BuildingClassTourismModifiers`, `Policy_BuildingClassYieldChanges`, `Policy_BuildingClassYieldModifiers`, `Policy_CapitalYieldChanges`, `Policy_CapitalYieldModifiers`, `Policy_CapitalYieldPerPopChanges`, `Policy_CityYieldChanges`, `Policy_CoastalCityYieldChanges`, `Policy_Disables`, `Policy_Flavors`, `Policy_FreeItems`, `Policy_FreePromotions`, `Policy_FreePromotionUnitCombats`, `Policy_FreeUnitClasses`, `Policy_GreatWorkYieldChanges`, `Policy_HurryModifiers`, `Policy_ImprovementCultureChanges`, `Policy_ImprovementYieldChanges`, `Policy_SpecialistExtraYields`, `Policy_TourismOnUnitCreation`, `Policy_UnitCombatFreeExperiences`, `Policy_UnitCombatProductionModifiers`, `Policy_ValidSpecialists`, `Policy_YieldModifiers`, `Belief_BuildingClassFaithPurchase`, `Belief_BuildingClassHappiness`, `Belief_BuildingClassTourism`, `Belief_BuildingClassYieldChanges`, `Belief_CityYieldChanges`, `Belief_EraFaithUnitPurchase`, `Belief_FeatureYieldChanges`, `Belief_HolyCityYieldChanges`, `Belief_ImprovementYieldChanges`, `Belief_MaxYieldModifierPerFollower`, `Belief_ResourceHappiness`, `Belief_ResourceQuantityModifiers`, `Belief_ResourceYieldChanges`, `Belief_TerrainYieldChanges`, `Belief_YieldChangeAnySpecialist`, `Belief_YieldChangeNaturalWonder`, `Belief_YieldChangePerForeignCity`, `Belief_YieldChangePerXForeignFollowers`, `Belief_YieldChangeTradeRoute`, `Belief_YieldChangeWorldWonder`, `Belief_YieldModifierNaturalWonder`, `GameSpeed_Turns`, `HandicapInfo_AIFreeTechs`, `HandicapInfo_FreeTechs`, `Project_Flavors`, `Project_Prereqs`, `Project_ResourceQuantityRequirements`, `MinorCivilization_Flavors`, `Process_ProductionYields`, `Process_Flavors`, `BuildingClass_VictoryThresholds`, `Project_VictoryThresholds`, `VictoryPointAwards`, `Era_Soundtracks`, `Era_NewEraVOs`, `Era_CitySoundscapes`, `Improvement_ValidTerrains`, `Improvement_ValidFeatures`, `Improvement_Yields`, `BuildFeatures`, `Build_TechTimeChanges`, `Unit_UniqueNames`, `Improvement_TechYieldChanges`, `Improvement_RiverSideYields`, `Improvement_HillsYields`, `Improvement_CoastalLandYields`, `Improvement_AdjacentMountainYieldChanges`, `Improvement_AdjacentCityYields`, `Improvement_RouteYieldChanges`, `Improvement_TechFreshWaterYieldChanges`, `Improvement_TechNoFreshWaterYieldChanges`, `Improvement_PrereqNatureYields`, `Improvement_YieldPerEra`, `Improvement_ValidImprovements`, `Improvement_Flavors`, `Technology_PrereqTechs`, `Technology_ORPrereqTechs`, `Technology_FreePromotions`, `Technology_DomainExtraMoves`, `Technology_Flavors`, `Technology_TradeRouteDomainExtraRange`, `Policy_PrereqPolicies`, `Policy_PrereqORPolicies`, `UnitPromotions_UnitCombats`, `HandicapInfo_Goodies`, `Trait_ImprovementYieldChanges`, `Trait_SpecialistYieldChanges`, `Trait_UnimprovedFeatureYieldChanges`, `Trait_YieldChangesPerTradePartner`, `Trait_FreePromotionUnitCombats`, `Trait_MovesChangeUnitCombats`, `Trait_MaintenanceModifierUnitCombats`, `Trait_ResourceQuantityModifiers`, `Trait_YieldChanges`, `Trait_YieldModifiers`, `Trait_YieldChangesStrategicResources`, `Trait_YieldChangesNaturalWonder`, `Trait_YieldChangesIncomingTradeRoute`, `Trait_ExtraYieldThresholds`, `Trait_FreeResourceFirstXCities`, `Trait_NoTrain`, `Trait_Terrains`, `Civilization_CityNames`, `Civilization_SpyNames`, `Civilization_FreeBuildingClasses`, `Civilization_FreeTechs`, `Civilization_FreeUnits`, `Civilization_DisableTechs`, `Civilization_Start_Along_Ocean`, `Civilization_Start_Along_River`, `Civilization_Start_Place_First_Along_Ocean`, `Civilization_Start_Region_Priority`, `Civilization_Start_Region_Avoid`, `Civilization_Religions`, `MinorCivilization_CityNames`, `Concepts_RelatedConcept`, `UnitCombat_Promotions`, `Goody_Handicaps`, `AIEconomicStrategy_Player_Flavors`, `AIEconomicStrategy_City_Flavors`, `Leader_Flavors`, `Leader_MajorCivApproachBiases`, `Leader_MinorCivApproachBiases`, `Diplomacy_Responses`</sub>

## Who can build it, and how many

### Replaces a unit for one civilization

One civilization gets this unit in place of the one it replaces.

- Needs a civilization of this mod chosen under Who can build it.

For: Unit.

<sub>`unit.unique_class` · written as SQL · `Civilization_UnitClassOverrides`</sub>

### Extra unit for one civilization

One civilization gets this unit beside all the others. It can train as many as it likes, or one for each player.

- Upgrades and free grants may bypass the training limit. Other civilizations can receive gifts.

For: Unit.

<sub>`unit.exclusive_class` · written as SQL · `UnitClasses`, `Civilization_UnitClassOverrides`</sub>

### A unit for everyone

A new unit that every civilization can build.

- A few settings belong to the kind of item rather than the item itself; check them in a game.

For: Unit.

<sub>`unit.standalone_class` · written as SQL · `UnitClasses`</sub>

### Replaces a building for one civilization

One civilization gets this building in place of the one it replaces.

- Needs a civilization of this mod chosen under Who can build it.

For: Building.

<sub>`building.unique_class` · written as SQL · `Civilization_BuildingClassOverrides`</sub>

### A building for everyone

A new building that every civilization can build.

- A few settings belong to the kind of item rather than the item itself; check them in a game.

For: Building.

<sub>`building.standalone_class` · written as SQL · `BuildingClasses`</sub>

### World wonder

A building only one player in the world can have.

- The first player to finish it gets it.

For: Building.

<sub>`building.world_wonder` · written as SQL · `BuildingClasses`</sub>

### National wonder

A building each player can have once, like the Heroic Epic and the National College.

- Once one city of a player has it, their other cities cannot build it.

For: Building.

<sub>`building.national_wonder` · written as SQL · `BuildingClasses`</sub>

### A building only given free

A building no city can build or buy. An ability, a policy or another building gives it.

- Nobody has it until something in the mod gives it.

For: Building.

<sub>`building.free_only` · written as SQL · `BuildingClasses`, `Buildings`</sub>

### Who can build the improvement

Whether every civilization can build the improvement, or only one.

- Needs a civilization of this mod chosen under Who can build it.

For: Improvement.

<sub>`improvement.civ_lock` · written as SQL · `Improvements`</sub>

## New items of your own

### A new civilization

A new civilization to play, with its colours, its cities’ and spies’ names, its Palace, its first technology (Agriculture) and its first Settler.

- In other languages, each text shows its translation where the item has one (its Other languages section), else its English.
- An animated leader uses the voice from the scene you choose. Recordings can supply narration and leader music.

For: Civilization.

<sub>`civ.civilization` · written as XML + SQL · `Civilizations`, `Civilization_CityNames`, `Civilization_SpyNames`, `PlayerColors`, `Colors`, `Civilization_FreeUnits`, `Civilization_FreeTechs`, `Civilization_FreeBuildingClasses`</sub>

### Its leader

The leader of your civilization, with the personality computer players play them with.

- It shows a game leader’s moving scene (Looks like), unless you give it a still picture (Leader picture) or add a leader scene you have under Maps and media.

For: Civilization.

<sub>`civ.leader` · written as XML · `Leaders`, `Leader_Traits`, `Civilization_Leaders`</sub>

### Its unique ability

The unique ability of your civilization: its name and what it says it does.

- Only the effects the editor offers; nothing that needs extra programming.

For: Civilization.

<sub>`civ.trait` · written as XML · `Traits`</sub>

### How it is built

The units that can build it, how long they take, and the technology they need.

- It clears forest, jungle and marsh as the improvement it is based on does, until you change “What happens to land cover (forest, jungle, marsh, fallout)”.

For: Improvement.

<sub>`improvement.build_action` · written as SQL · `Builds`, `Unit_Builds`</sub>

### A new technology

A new technology in the tech tree.

- Adds technologies; it does not rebuild the whole tree.

For: Technology.

<sub>`technology.new_tech` · written as XML · `Technologies`</sub>

### A new Civilopedia page

A new page under Game Concepts in the Civilopedia, with your title and text.

- Only in one of the Civilopedia’s 25 sections; a mod cannot add a section.
- No picture: the game’s pages have none.
- In other languages, each text shows its translation where the item has one (its Other languages section), else its English.

For: Civilopedia page.

<sub>`concept.page` · written as XML · `Concepts`, `Language_en_US`</sub>

### A leaning of every computer player

Something every computer player, or every city-state, leans towards as long as it is on, such as more ships.

- Always on between its start and its stop technology: it reacts to nothing in the game.
- To make cities lean, use the leaning’s own list for cities.

For: Computer players’ leaning.

<sub>`leaning.strategy` · written as XML · `AIEconomicStrategies`, `AIMilitaryStrategies`</sub>

### A goal for computer players of this mod’s own

A new goal for computer players, beside the game’s own such as growth or defence. Leaders and items you give a value for it weigh it. Another mod with a goal of the same name shares it.

- Only leaders and items you give a value for it take any notice of it. The game’s own leaders ignore it until you change one and give it a value.
- The game’s own 38 goals are never renamed or removed: its code looks them up by name.

For: Goal for computer players.

<sub>`flavor.declare` · written as SQL · `Flavors`</sub>

### Entries of another mod’s list

Entries added to or removed from a list that another mod makes and that belongs to no item of the game, such as that mod’s options.

- 5CAM does not know what the list does: that mod’s own documentation says.
- If that mod is missing from a player’s game, these entries do nothing.

For: Entries of another mod’s list.

<sub>`othermodlist.rows` · written as SQL · `(a table another mod makes)`</sub>

### A new victory points award

Victory points for having many cities, or cities of a certain size, with the messages players read.

- Victory points count only when a technology that ends the game is researched and a victory is “Won by victory points”.
- Several cities reaching the size in one check add the points once each.

For: Victory points award.

<sub>`victoryaward.new_award` · written as XML · `SmallAwards`</sub>

### A new Great Work

A new piece of writing, music, painting or artifact, with its title and words. The name of a Great Person, a building or a dig site brings it into a game.

- Without a recording, writings and pieces of music are silent and paintings use the game’s painting sound.

For: Great Work.

<sub>`greatwork.new_work` · written as XML · `GreatWorks`</sub>

### A new religion

A new religion to found, with its name, its Civilopedia text and its icon.

- It does not raise how many religions a game founds: that is the map size’s.
- Its small icon in text is the general religion symbol, unless you add one of its own under Maps and media (“Small icon in text”).

For: Religion.

<sub>`religion.new_religion` · written as XML · `Religions`</sub>

### Recordings

Your own recordings: the Dawn of Man speech, a leader’s music at peace and at war or background sound, a wonder’s quote, or a Great Work.

- Only a world wonder opens the wonder screen. An artifact has no playback screen.

For: Civilization, Building, Great Work.

<sub>`audio.recordings` · written as XML · `Audio_Sounds`, `Audio_2DSounds`, `Civilizations`, `Buildings`, `GreatWorks`</sub>

### A unit’s own selection sounds

Your own sounds for when a unit is selected, and for the first time it is.

- The game may not play a mod’s sound here. Not tried in a game yet.

For: Unit, Change to the game.

<sub>`audio.selection` · written as XML + SQL · `Audio_Sounds`, `Audio_2DSounds`, `UnitGameplay2DScripts`</sub>

### A game leader’s background sound in diplomacy

Your own background sound for a leader of the game in diplomacy.

- The game has a sound of the same name for its own leader, and may play that one. Not tried in a game yet.

For: Change to the game.

<sub>`tweak.leader_ambience` · written as XML · `Audio_Sounds`, `Audio_2DSounds`</sub>

### Background sound on the map

A sound that keeps playing while the camera is over the item on the map, and one that plays now and then.

- The game may not play a mod’s sound here. Not tried in a game yet.
- One background and one now-and-then recording per item; on a game item, the game’s own sounds of the other kind are kept.

For: Improvement.

<sub>`audio.ambience` · written as XML · `Audio_Sounds`, `Audio_2DSounds`, `Audio_SoundScapes`, `Audio_SoundScapeElements`, `Audio_SoundScapeElementScripts`, `Improvements`</sub>

### Background sound on the map of a game terrain, feature or improvement

Your own sounds for a terrain, land cover or improvement of the game while the camera is over it.

- The game may not play a mod’s sound here. Not tried in a game yet.
- One background and one now-and-then recording per item; on a game item, the game’s own sounds of the other kind are kept.

For: Change to the game.

<sub>`tweak.ambience` · written as XML · `Audio_Sounds`, `Audio_2DSounds`, `Audio_SoundScapes`, `Audio_SoundScapeElements`, `Audio_SoundScapeElementScripts`, `Improvements`, `Terrains`, `Features`</sub>

## Settings and numbers

### Unique ability: bonuses set by number

Settings of the unique ability with one number or tick each, such as faster building of wonders.

- Some settings only work together with another one, or do nothing in the game as it comes; check in a game.

For: Civilization.

<sub>`civ.trait_modifiers` · written as XML · `Traits`</sub>

### Unit strength, moves, cost and technologies

Its strength, ranged strength, moves and cost, and the technologies that bring it and end it.

- An empty box keeps the value of the item it is based on.

For: Unit.

<sub>`unit.stat_overrides` · written as SQL · `Units`</sub>

### Building cost, upkeep and technology

What it costs to build and to keep, and the technology it needs.

- An empty box keeps the value of the item it is based on.

For: Building.

<sub>`building.stat_overrides` · written as SQL · `Buildings`</sub>

### Specialist slots

Places for specialists, such as scientists, in the building.

- An empty box keeps the slots of the building it is based on.

For: Building.

<sub>`building.specialist_slots` · written as SQL · `Buildings`</sub>

### Great Work slots

Places for Great Works in the building.

- An empty box keeps the slots of the building it is based on.

For: Building.

<sub>`building.great_work_slots` · written as SQL · `Buildings`</sub>

### Improvement settings

The gold for pillaging it, and how long it takes to build.

- An empty box keeps the value of the improvement it is based on.

For: Improvement.

<sub>`improvement.stat_overrides` · written as SQL · `Improvements`, `Builds`</sub>

### Kind of resource and happiness

Whether it is a bonus, luxury or strategic resource, and the happiness it gives.

- An empty box keeps the value of the resource it is based on.

For: Resource.

<sub>`resource.overrides` · written as SQL · `Resources`</sub>

### Era, science cost and place in the tree

The era the technology belongs to, the science it costs, and its column and row in the tech tree.

- A new technology starts with all four set: its era’s middle cost and a free square.

For: Technology.

<sub>`technology.place_and_cost` · written as XML · `Technologies`</sub>

### Research cost in the era

How much the technologies of the era cost, next to the era it is based on.

- An empty box keeps the cost of the era it is based on.

For: Era.

<sub>`era.research_cost` · written as SQL · `Eras`</sub>

### When a leaning starts and stops, and its advice

The technology or turn a leaning starts with, the technology it stops with, and what an advisor tells you while it is on for you.

- Its advice is shown to the player at this computer only, while the leaning is on for them.

For: Computer players’ leaning.

<sub>`leaning.when` · written as XML · `AIEconomicStrategies`, `AIMilitaryStrategies`</sub>

### Changed settings of the new item

The settings you change on the new item. The rest stay as in the item it is based on.

- Some settings only work together with another one; check in a game.

For: Promotion, Social policy, Religious belief, Game speed, Difficulty level, Project, City-state, City focus, Combat type, Ancient ruin reward, Victory, World Congress resolution, World Congress special session, World Congress name, World Congress project, World Congress project reward.

<sub>`cloned.changes` · written as SQL · `UnitPromotions`, `Policies`, `Beliefs`, `GameSpeeds`, `HandicapInfos`, `Projects`, `MinorCivilizations`, `Processes`, `UnitCombatInfos`, `GoodyHuts`, `Victories`, `Resolutions`, `LeagueSpecialSessions`, `LeagueNames`, `LeagueProjects`, `LeagueProjectRewards`</sub>

### What the World Congress votes on and what the proposer picks

A new resolution is voted on with Yea or Nay, and 5CAM works out from its effects what the proposer picks. When you change what a resolution of the game does, 5CAM changes that pick and its description with it.

- Effects needing two different picks cannot be in one resolution.

For: World Congress resolution, Change to the game.

<sub>`resolution.decisions` · written as SQL · `Resolutions`</sub>

### What kind of Great Work, and where it is found

What kind of Great Work it is, where archaeologists dig an artifact up, and whether only archaeologists can find a writing.

- An artifact comes up only at the kinds of dig site offered. The game fills its sites of written finds only with writings that archaeologists find, so for one of those, make a writing instead.

For: Great Work.

<sub>`greatwork.kind_and_find` · written as XML · `GreatWorks`</sub>

### Changed values of something in the game

New values for something in the game, for every player.

- If the player’s game does not have the item (a DLC one), the change does nothing.
- The game’s own description text is not changed; write a new description if it states a number you changed.

For: Change to the game.

<sub>`tweak.update_row` · written as SQL · `Units`, `Buildings`, `Technologies`, `Policies`, `Beliefs`, `Resources`, `Improvements`, `Terrains`, `Features`, `Builds`, `Specialists`, `UnitPromotions`, `Traits`, `Leaders`, `Eras`, `GameSpeeds`, `HandicapInfos`, `Projects`, `PolicyBranchTypes`, `MinorCivilizations`, `Concepts`, `HistoricRankings`, `Commands`, `InterfaceModes`, `Controls`, `ReplayDataSets`, `Civilizations`, `Routes`, `Processes`, `UnitCombatInfos`, `GoodyHuts`, `Natural_Wonder_Placement`, `AIEconomicStrategies`, `AIMilitaryStrategies`, `AICityStrategies`, `AIGrandStrategies`, `CitySpecializations`, `MovementRates`, `TacticalMoves`, `MultiUnitFormations`, `SpecialUnits`, `Yields`, `Missions`, `Automates`, `Worlds`, `GameOptions`, `TurnTimers`, `Months`, `FakeFeatures`, `Victories`, `Resolutions`, `LeagueSpecialSessions`, `LeagueNames`, `LeagueProjects`, `LeagueProjectRewards`, `GreatWorkSlots`, `MinorCivTraits`, `MinorCivTraits_Status`, `PostDefines`, `Defines`</sub>

### Other settings from the game’s own lists

Any other setting the game keeps for this kind of item, under More settings.

- Only settings the game has; any other name is refused.

For: Civilization, Unit, Building, Improvement, Resource, Technology, Era.

<sub>`common.extra_columns` · written as XML + SQL · `Civilizations`, `Units`, `Buildings`, `Improvements`, `Resources`, `Technologies`, `Eras`</sub>

## Names and texts

### Uses its own words

The texts you write for an item. One you leave empty gets the game’s own or words made from its name, and is not counted here.

- In other languages, each text shows its translation where the item has one (its Other languages section), else its English.

Written as text (XML), for:

- Civilization <sub>`words.civilization` · `Civilizations`, `Leaders`, `Traits`, `Language_en_US`</sub>
- Unit <sub>`words.unit` · `Units`, `Language_en_US`</sub>
- Building <sub>`words.building` · `Buildings`, `Language_en_US`</sub>
- Improvement <sub>`words.improvement` · `Improvements`, `Language_en_US`</sub>
- Resource <sub>`words.resource` · `Resources`, `Language_en_US`</sub>
- Technology <sub>`words.technology` · `Technologies`, `Language_en_US`</sub>
- Era <sub>`words.era` · `Eras`, `Language_en_US`</sub>
- Promotion <sub>`words.promotion` · `UnitPromotions`, `Language_en_US`</sub>
- Social policy <sub>`words.policy` · `Policies`, `Language_en_US`</sub>
- Religious belief <sub>`words.belief` · `Beliefs`, `Language_en_US`</sub>
- Game speed <sub>`words.game_speed` · `GameSpeeds`, `Language_en_US`</sub>
- Difficulty level <sub>`words.handicap` · `HandicapInfos`, `Language_en_US`</sub>
- Project <sub>`words.project` · `Projects`, `Language_en_US`</sub>
- City-state <sub>`words.city_state` · `MinorCivilizations`, `Language_en_US`</sub>
- Great Work <sub>`words.great_work` · `GreatWorks`, `Language_en_US`</sub>
- Religion <sub>`words.religion` · `Religions`, `Language_en_US`</sub>
- City focus <sub>`words.process` · `Processes`, `Language_en_US`</sub>
- Civilopedia page <sub>`words.concept` · `Concepts`, `Language_en_US`</sub>
- Ancient ruin reward <sub>`words.goody_hut` · `GoodyHuts`, `Language_en_US`</sub>
- Victory <sub>`words.victory` · `Victories`, `Language_en_US`</sub>
- World Congress resolution <sub>`words.resolution` · `Resolutions`, `Language_en_US`</sub>
- World Congress special session <sub>`words.league_session` · `LeagueSpecialSessions`, `Language_en_US`</sub>
- World Congress project <sub>`words.league_project` · `LeagueProjects`, `Language_en_US`</sub>
- World Congress project reward <sub>`words.league_reward` · `LeagueProjectRewards`, `Language_en_US`</sub>

### Leader: what they say

The leader’s own lines for each situation, such as a greeting, a declaration of war or a trade.

- The game mixes in its own shared lines for most situations.
- Write each line in English first. You can add its words in other languages under Other languages.
- The voice is the leader scene’s own.

For: Civilization.

<sub>`civ.leader_words` · written as XML · `Diplomacy_Responses`, `Language_en_US`</sub>

### A name marked as a plural

Marks the English name as a plural, like “Horses” or “The Aztecs”, so the game writes “have” and “their”, not “has” and “its”.

- Only for the English name, and where it stands in for a missing translation: a translation has its own mark, under Other languages.

For: Civilization, Unit, Building, Resource.

<sub>`text.plural_name` · written as text (XML) · `Language_en_US`</sub>

### Names and text (every language)

The names and texts of your mod in English, and in the game’s other nine languages: your translation, or else the English.

- A language shows only to a player who has it installed.

For: Civilization, Unit, Building, Improvement, Resource, Technology, Era, Promotion, Social policy, Religious belief, Game speed, Difficulty level, Project, City-state, Great Work, Religion, City focus, Civilopedia page, Combat type, Ancient ruin reward, Victory, Victory points award, World Congress resolution, World Congress special session, World Congress name, World Congress project, World Congress project reward, Computer players’ leaning, Change to the game.

<sub>`common.localisation` · written as text (XML) · `Language_en_US`, `Language_FR_FR`, `Language_DE_DE`, `Language_ES_ES`, `Language_IT_IT`, `Language_PL_PL`, `Language_RU_RU`, `Language_JA_JP`, `Language_KO_KR`, `Language_ZH_HANT_HK`</sub>

## Icons and pictures

### Symbol and leader portrait

The civilization’s white symbol, made from its colour icon when you give none, and the portrait of its leader.

- 5CAM cannot check what the picture shows; look at it in the game.

For: Civilization.

<sub>`civ.symbol_art` · written as pictures (DDS) · `IconTextureAtlases`, `Civilizations`, `Leaders`</sub>

### Dawn of Man picture

A picture of 1024 by 768 pixels for the Dawn of Man screen.

- Optional: with none, the picture of the civilization it looks like is used.

For: Civilization.

<sub>`civ.dawn_of_man_image` · written as pictures (DDS) · `Civilizations`</sub>

### Map picture

A map picture of 360 by 412 pixels, with the game’s rounded frame.

- Optional: with none, the map picture of the civilization it looks like is used.

For: Civilization.

<sub>`civ.map_image` · written as pictures (DDS) · `Civilizations`</sub>

### Leader picture (a still scene)

A picture of 1600 by 900 pixels that shows in diplomacy in place of a moving leader.

- A still picture: no animation and no voice (a game leader’s scene brings its voice; a picture has none).
- Optional: with none, it uses the moving scene you added for this leader, or else a game leader’s.

For: Civilization.

<sub>`civ.leader_picture` · written as pictures (DDS) · `Leaders`</sub>

### A victory’s, World Congress session’s or project’s own picture

Your own picture for the announcement of a special session (924 by 560 pixels), a finished World Congress project (939 by 614) or the end of a game won by one of the game’s victories (953 by 531).

- A picture of another shape gets black bars, unless you choose Fill under it.
- A new victory has none: the end screen shows a picture only for the game’s five.

For: World Congress special session, World Congress project, Change to the game.

<sub>`congress.picture` · written as pictures (DDS) · `LeagueSpecialSessions`, `LeagueProjects`, `Victories`</sub>

### A Great Work’s own picture

A picture shown when the painting, writing or piece of music is opened. It keeps its shape and is made as big as the game’s own: 576 pixels high and at most 976 wide.

- An artifact opens no page, so it can have no picture. The game may not show one on a writing or a piece of music. Not tried in a game yet.

For: Great Work.

<sub>`greatwork.picture` · written as pictures (DDS) · `GreatWorks`</sub>

### Its own pictures (a game civilization or leader)

Your own map or Dawn of Man picture for a civilization of the game, or a still picture for one of its leaders.

- A leader picture is still: no animation and no voice.

For: Change to the game.

<sub>`tweak.pictures` · written as pictures (DDS) · `Civilizations`, `Leaders`</sub>

### Its own screen pictures (a Great Work slot, a kind of city-state, an influence level)

Your own small pictures: a Great Work slot’s button (32 by 32 pixels), a kind of city-state’s symbol (32 by 32), heading (300 by 200) and background (524 by 300), or an influence level’s background (32 by 32) and bar (81 by 7).

- A picture of another shape gets clear margins (a background gets black bars), unless you choose Fill under it.
- The game may not show a bar of your own. Not tried in a game yet.

For: Change to the game.

<sub>`tweak.screen_pictures` · written as pictures (DDS) · `GreatWorkSlots`, `MinorCivTraits`, `MinorCivTraits_Status`</sub>

### Its own icons (something in the game)

Your own icon for something in the game, or a civilization’s symbol, a policy’s icon once adopted or a unit’s map flag. 5CAM makes every size the game needs.

- You can add a civilization’s symbol, or a policy’s icon once adopted, without adding a new icon as well.
- Some units change their look, such as the Caravan and a late-era Worker, and may go on showing the game’s icon. Not tried in a game yet.

For: Change to the game.

<sub>`tweak.icons` · written as pictures (DDS) · `IconTextureAtlases`, `ArtDefine_UnitInfos`, `Units`, `Buildings`, `Technologies`, `Policies`, `Resources`, `Improvements`, `Terrains`, `Features`, `Builds`, `Specialists`, `UnitPromotions`, `Leaders`, `GameSpeeds`, `HandicapInfos`, `Projects`, `Commands`, `InterfaceModes`, `Civilizations`, `Routes`, `Processes`, `Missions`, `Automates`, `Worlds`, `FakeFeatures`, `LeagueProjects`</sub>

### Your own icon

Your own icon, one you drew in 5CAM or a picture you added. 5CAM makes every size the game needs.

- For a civilization, also make a white symbol in the icon designer. Without one, a picture with no see-through parts shows as a plain filled shape.

For: Civilization, Unit, Building, Improvement, Resource, Technology, Promotion, Social policy, Religious belief, Game speed, Difficulty level, Project, Religion, City focus, World Congress project.

<sub>`common.icon` · written as pictures (DDS) · `IconTextureAtlases`, `Civilizations`, `Units`, `Buildings`, `Improvements`, `Resources`, `Technologies`, `UnitPromotions`, `Policies`, `Beliefs`, `GameSpeeds`, `HandicapInfos`, `Projects`, `Religions`, `Processes`, `LeagueProjects`</sub>

### Wonder picture

A picture of 972 by 568 pixels that shows when the world wonder is finished.

- Only a world wonder’s picture is ever shown.

For: Building, Change to the game.

<sub>`common.wonder_picture` · written as pictures (DDS) · `Buildings`</sub>

## Things given for free

### Unique ability: free building in every city

A building every city of the civilization has for free. It can hold a bonus for every city, with no script.

- Every city you found gets it at once, without the technology it normally needs. Only a city whose place does not suit the building goes without, such as an inland city for one that needs the coast.

For: Civilization.

<sub>`civ.trait_free_building` · written as XML · `Traits`</sub>

### Unique ability: free unit at a technology

A free unit, given once a technology you choose is researched.

- If this civilization has its own version of that unit, it gets that one.

For: Civilization.

<sub>`civ.trait_free_unit` · written as XML · `Traits`</sub>

### Unique ability: a promotion for units of a type

Promotions the civilization’s units of the chosen combat types (melee, ships, archers…) start with; every type gives it to every unit that fights.

- Units without a combat type (Workers, Settlers, Great People) never get it.

For: Civilization.

<sub>`civ.trait_free_promotion_unit_combats` · written as XML · `Trait_FreePromotionUnitCombats`</sub>

### Free promotions

Promotions every such unit starts with.

- Only promotions the game or this mod has.

For: Unit.

<sub>`unit.free_promotions` · written as SQL · `Unit_FreePromotions`</sub>

### Free building in every city

Once it is built, all your cities get another building for free.

- The free building is a separate building, with its own effects.

For: Building.

<sub>`building.free_building_chain` · written as SQL · `Buildings`</sub>

### Free units when finished

Units you get when the building is finished, as the Pyramids give Workers.

- Given once, when the building is finished.

For: Building.

<sub>`building.free_units` · written as SQL · `Building_FreeUnits`</sub>

## Food, production, gold, science, culture and faith

### Unique ability: more from worked improvements

More from every worked tile with a certain improvement, for example science from Academies.

- Only tiles a city works, with that improvement on them, give it.

For: Civilization.

<sub>`civ.trait_improvement_yield` · written as XML · `Trait_ImprovementYieldChanges`</sub>

### Unique ability: more from untouched features

More from every worked tile of a land cover that has no improvement, for example faith from Forests.

- Only worked tiles of that feature with no improvement on them give it.

For: Civilization.

<sub>`civ.trait_feature_yield` · written as XML · `Trait_UnimprovedFeatureYieldChanges`</sub>

### Unique ability: more from specialists

More from every working specialist of a kind, in all cities of the civilization.

- Only specialists of that kind who are working give it.

For: Civilization.

<sub>`civ.trait_specialist_yield` · written as XML · `Trait_SpecialistYieldChanges`</sub>

### Yield from kills

Something earned each time the unit destroys an enemy, in percent of that enemy’s strength: 50 gives half of it.

- Only when the unit destroys an enemy unit.
- A weak victim gives little: killing a Warrior (strength 8) at 50 earns 4.

For: Unit.

<sub>`unit.yield_from_kills` · written as SQL · `Unit_YieldFromKills`</sub>

### Yields added to the city

Food, production, gold, science, culture or faith the building adds to its city.

- A number replaces that yield of the building it is based on; 0 removes it.

For: Building.

<sub>`building.flat_yield` · written as SQL · `Building_YieldChanges`</sub>

### Yield from each worked resource

Yields from worked resources.

- Only resources the city works give it; a city working none gets nothing.
- Adds to what the building keeps from the one it is based on; a value set here replaces the kept value for the same resource and yield.

For: Building.

<sub>`building.resource_yield_changes` · written as SQL · `Building_ResourceYieldChanges`</sub>

For example:

```sql
DELETE FROM Building_ResourceYieldChanges WHERE BuildingType = 'BUILDING_GRAND_AQUARIUM' AND ResourceType = 'RESOURCE_WHEAT' AND YieldType = 'YIELD_CULTURE';
INSERT INTO Building_ResourceYieldChanges (BuildingType, ResourceType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'RESOURCE_WHEAT', 'YIELD_CULTURE', 2);
```

### Yield from each worked terrain tile

Yields from worked terrain.

- Only worked tiles of that terrain give it; a city working none gets nothing.

For: Building.

<sub>`building.terrain_yield_changes` · written as SQL · `Building_TerrainYieldChanges`</sub>

For example:

```sql
DELETE FROM Building_TerrainYieldChanges WHERE BuildingType = 'BUILDING_GRAND_AQUARIUM' AND TerrainType = 'TERRAIN_DESERT' AND YieldType = 'YIELD_CULTURE';
INSERT INTO Building_TerrainYieldChanges (BuildingType, TerrainType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'TERRAIN_DESERT', 'YIELD_CULTURE', 2);
```

### Yield from each worked specialist

Yields per specialist.

- Applies to each working specialist of the kind in every city of the player, not only the city with the building.

For: Building.

<sub>`building.specialist_yield_changes` · written as SQL · `Building_SpecialistYieldChanges`</sub>

For example:

```sql
DELETE FROM Building_SpecialistYieldChanges WHERE BuildingType = 'BUILDING_GRAND_AQUARIUM' AND SpecialistType = 'SPECIALIST_MERCHANT' AND YieldType = 'YIELD_CULTURE';
INSERT INTO Building_SpecialistYieldChanges (BuildingType, SpecialistType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'SPECIALIST_MERCHANT', 'YIELD_CULTURE', 2);
```

### Yields on worked sea tiles

More from every worked sea tile, coast or ocean, as the Lighthouse gives. Lake tiles do not count.

- Does nothing in a city with no sea tiles.
- Lakes are not sea tiles here: “Yields on worked lake tiles” is a list of its own.

For: Building.

<sub>`building.sea_plot_yield` · written as SQL · `Building_SeaPlotYieldChanges`</sub>

### Extra yields after a technology

More from the building once a technology you choose is researched.

- Needs the technology chosen; nothing happens until it is researched.

For: Building.

<sub>`building.tech_enhanced_yield` · written as SQL · `Building_TechEnhancedYieldChanges`, `Buildings`</sub>

### Tile yields

What a tile gives for having the improvement.

- Only tiles a city works give it.

For: Improvement.

<sub>`improvement.yields` · written as SQL · `Improvement_Yields`</sub>

### Extra tile yields after a technology

More from the improvement once a technology is researched.

- Nothing happens until the technology is researched.

For: Improvement.

<sub>`improvement.tech_yield` · written as SQL · `Improvement_TechYieldChanges`</sub>

### Resource yields

What a tile gives for having the resource.

- A number replaces that yield of the resource it is based on; 0 removes it.

For: Resource.

<sub>`resource.yields` · written as SQL · `Resource_YieldChanges`</sub>

## What it needs first

### Requires a nearby resource

The city needs one of several resources nearby, as the Stable needs Horses, Sheep or Cattle.

- Any one of the resources is enough. To need all of them, use “Needs every one of these resources nearby”.

For: Building.

<sub>`building.local_resource_ors` · written as SQL · `Building_LocalResourceOrs`</sub>

### Requires buildings in the city

Buildings the city must have first, as the Armory needs a Barracks.

- Any building of the same kind counts, a unique version included.

For: Building.

<sub>`building.required_buildings` · written as SQL · `Building_ClassesNeededInCity`</sub>

### What the technology requires

The technologies that must be researched first.

- Only technologies the game or this mod has.

For: Technology.

<sub>`technology.prerequisites` · written as XML · `Technology_PrereqTechs`</sub>

## Where a city must be

### Placement requirements

What the city needs around it: the coast, a river, fresh water or a mountain.

- Each one limits the cities that can build it.

For: Building.

<sub>`building.placement_flags` · written as SQL · `Buildings`</sub>

### The section, place and advisor of a Civilopedia page

The section the page is listed in, the page it comes before, and the advisor who answers with it.

- Only before a page of the same section. 5CAM refuses any other page, because it would break the Civilopedia’s lists.

For: Civilopedia page.

<sub>`concept.place` · written as XML · `Concepts`</sub>

## Where it lies on the map

### Unique ability: strategic resources by terrain

More strategic resources from one kind of terrain, in percent: 100 doubles them.

- Does nothing where that terrain holds no strategic resource.

For: Civilization.

<sub>`civ.trait_terrain_strategic` · written as XML · `Trait_Terrains`</sub>

### Where it can be built

The kinds of land or water the improvement can be built on.

- It cannot be built on both land and water; 5CAM warns when both are chosen.

For: Improvement.

<sub>`improvement.valid_terrains` · written as SQL · `Improvement_ValidTerrains`</sub>

### Where it appears on the map

The land the resource can lie on, and how much of it a tile holds.

- These are used only where resources are placed at random: when it is scattered over the map, on ready-made maps that do so (Earth, the Americas, Asia, the Mediterranean, Mesopotamia and five from the map packs), in World Builder and in the Scramble for Africa scenario. The random maps never use them.

For: Resource.

<sub>`resource.map_placement` · written as SQL · `Resource_TerrainBooleans`, `Resource_QuantityTypes`</sub>

## How computer players use it

### Leader: what its computer player focuses on

How keen the leader is on attack, science, expansion and the like while a computer player has them.

- Only changes computer players; watch a game computer players play to see the effect.

For: Civilization.

<sub>`civ.leader_flavours` · written as XML · `Leader_Flavors`</sub>

### Leader: attitude towards others

How the leader leans towards friendship, war and the rest with other civilizations and city-states while a computer player has them.

- Only changes computer players, never you.

For: Civilization.

<sub>`civ.approach_biases` · written as XML · `Leader_MajorCivApproachBiases`, `Leader_MinorCivApproachBiases`</sub>

### How much computer players want the unit

How keen computer players are to build this unit.

- Only changes computer players, never you.

For: Unit.

<sub>`unit.ai_flavours` · written as SQL · `Unit_Flavors`</sub>

### How much computer players want the building

How keen computer players are to build this building.

- Only changes computer players, never you.

For: Building.

<sub>`building.ai_flavours` · written as SQL · `Building_Flavors`</sub>

## Where and how a civilization starts

### Start bias

Where the civilization likes to start: by the sea, by a river, or in or away from some kinds of land.

- Only map types that follow start biases use it.

For: Civilization.

<sub>`civ.start_bias` · written as XML + SQL · `Civilization_Start_Along_Ocean`, `Civilization_Start_Along_River`, `Civilization_Start_Region_Priority`, `Civilization_Start_Region_Avoid`</sub>

### Preferred religion

The religion a computer player picks first when it founds one with this civilization.

- Only for computer players; people choose their own religion.

For: Civilization.

<sub>`civ.religion_preference` · written as SQL · `Civilization_Religions`</sub>

## What the mod needs from other mods and packs

### Looks like another civilization

The look of a civilization of the game, its cities and its leader’s scene, so that yours needs no 3D art.

- The civilization it looks like must be in the player’s game (a DLC civilization needs that DLC).

For: Civilization.

<sub>`civ.borrow_art` · written as SQL · `Civilizations`, `Leaders`</sub>

### Music during play

The music at peace and at war: one of the game’s own sets, or your recordings.

- With no choice, it is the music of the civilization it looks like.

For: Civilization.

<sub>`civ.soundtrack` · written as SQL · `Civilizations`</sub>

### Leader music from the game

The theme of a game leader when players talk to yours, at peace and at war.

- The mod holds no recording of the game’s, only the names of its sounds. Recordings of your own play instead.

For: Civilization.

<sub>`civ.leader_theme` · written as SQL · `Audio_2DSounds`</sub>

### Expansions and packs it needs

The expansions and packs a player needs for the mod: those that something in it comes from, and those you always require.

- A pack chosen as not required is not checked by the game: for players without it, the parts that need it do nothing or fall back.

For: The whole mod.

<sub>`modinfo.expansion_dependencies` · written as the .modinfo file · `.modinfo`</sub>

### Settings of a mod it needs

Settings that another mod adds to the game, which you can set once 5CAM has read that mod. Your mod then needs the other one, in the version 5CAM read or a later one.

- 5CAM does not know what another mod’s settings do: each is named from its own name, and that mod’s documentation says what it does.
- If your mod only loads after the other one and a player does not have it, these settings do nothing, and the rest of your mod should still work.
- 5CAM cannot offer every setting another mod adds. Under that mod’s name in Mod properties it says which it leaves out, and why.

For: The whole mod.

<sub>`modinfo.other_mod_settings` · written as XML + SQL · `.modinfo`, `(tables another mod adds)`</sub>

## The mod’s description file

### The mod’s description file

The file that tells the game what the mod is called, which files it has and in what order to read them.

- The game reloads its sound system only when the mod includes recordings.

For: The whole mod.

<sub>`modinfo.activation` · written as the .modinfo file · `.modinfo`</sub>

## Needs a script

### Effects during play that run as a script

Effects the game has no setting for, such as a reward for each conquered city. 5CAM offers the game’s own settings first and writes one small script for each civilization that needs one.

- A mod with one is marked for single player only.

For: Civilization, Change to the game.

<sub>`civ.gameplay_rules` · written as a script (Lua) · `.lua`, `.modinfo`</sub>

### Scattered over the map as a new game starts

A small script that puts the resource on the map once, as a new game starts: about as many tiles for each civilization as you ask for, on land that suits it, spread apart.

- The game’s random maps place only its own resources, so 5CAM adds a small script that places this one. A mod with a script is marked for single player only.
- A map that already holds the resource gets no more of it, and a game already begun is not changed.

For: Resource.

<sub>`resource.scatter` · written as a script (Lua) · `.lua`, `.modinfo`</sub>
