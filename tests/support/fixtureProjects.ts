/**
 * Small projects the tests build: one per kind of item, each made with the factories the app uses. They were the app's
 * examples until 0.6.0, and still cover kinds the shipped ones do not. Their project files are in
 * tests/fixtures/examples/ (refresh: UPDATE_EXAMPLES=1 npx vitest run tests/examples.test.ts).
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  newBuilding,
  newImprovement,
  newPromotion,
  newResource,
  newTweak,
  newUnit,
  newWonder,
} from '../../src/core/factory';
import { example, type ExampleProject, partsOf } from '../../src/core/exampleTools';
import { civilizationStarter } from './starter';
import { EXAMPLE_PROJECTS } from '../../src/core/examples';

export const FIXTURE_PROJECTS: ExampleProject[] = [
  {
    slug: 'unique-warrior',
    title: 'Vanguard (a custom unit)',
    summary: 'A new unit based on the Swordsman, for every civilization, that earns Science from every enemy it defeats.',
    showcases: ['unit'],
    build: () =>
      example('unique-warrior', 'Vanguard', (p) => {
        const unit = newUnit('Vanguard');
        unit.row = { ...unit.row, new: 'UNIT_SWORDSMAN' };
        unit.ext.availability = { mode: 'everyone' };
        unit.columns = { Combat: 16, Cost: 90 };
        unit.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_SHOCK_1' }] }, Unit_YieldFromKills: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 5 }] } };
        unit.texts = { ...unit.texts, Help: 'Earns Science from every enemy it defeats.' };
        p.components.push(unit);
      }),
  },
  {
    slug: 'grand-wonder',
    title: 'Sky Garden (a world wonder)',
    summary: 'A wonder only one player can build: it gives two free Workers when finished and extra Culture from each worked Wine.',
    showcases: ['building'],
    build: () =>
      example('grand-wonder', 'Sky Garden', (p) => {
        const wonder = newWonder('Sky Garden');
        wonder.row = { ...wonder.row, new: 'BUILDING_GARDEN' };
        // It keeps none of the Hanging Gardens' effects (a new wonder's default): only what is set here.
        // The Great Engineer box newWonder clears is Stonehenge's, so it goes with the base.
        wonder.columns = { Cost: 250, PrereqTech: 'TECH_CALENDAR' };
        wonder.lists = {
          Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 3 }] },
          Building_ResourceYieldChanges: { added: [{ ResourceType: 'RESOURCE_WINE', YieldType: 'YIELD_CULTURE', Yield: 2 }] },
          Building_FreeUnits: { added: [{ UnitType: 'UNIT_WORKER', NumUnits: 2 }] },
        };
        wonder.texts = { ...wonder.texts, Help: 'A wonder of terraced gardens.' };
        p.components.push(wonder);
      }),
  },
  {
    slug: 'yield-pack',
    title: 'Counting House (a building with many yields)',
    summary: 'A building based on the Market that every civilization can build, with Gold from resources, desert, sea tiles and a Merchant slot.',
    showcases: ['building'],
    build: () =>
      example('yield-pack', 'Counting House', (p) => {
        const b = newBuilding('Counting House');
        b.row = { ...b.row, new: 'BUILDING_MARKET' };
        b.columns = { Cost: 120, PrereqTech: 'TECH_CURRENCY', SpecialistType: 'SPECIALIST_MERCHANT', SpecialistCount: 1 };
        b.lists = {
          Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 2 }] },
          Building_ResourceYieldChanges: { added: [{ ResourceType: 'RESOURCE_GOLD', YieldType: 'YIELD_GOLD', Yield: 2 }] },
          Building_TerrainYieldChanges: { added: [{ TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_GOLD', Yield: 1 }] },
          Building_SeaPlotYieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] },
          Building_SpecialistYieldChanges: { added: [{ SpecialistType: 'SPECIALIST_MERCHANT', YieldType: 'YIELD_GOLD', Yield: 1 }] },
        };
        b.texts = { ...b.texts, Help: 'A hub of trade and accounting.' };
        p.components.push(b);
      }),
  },
  {
    slug: 'kelp-farm',
    title: 'Kelp Farm (a tile improvement)',
    summary: 'A tile improvement built by Work Boats on coast tiles, giving Food and Production, unlocked by Sailing.',
    showcases: ['improvement'],
    build: () =>
      example('kelp-farm', 'Kelp Farm', (p) => {
        const imp = newImprovement('Kelp Farm');
        imp.row = { ...imp.row, new: 'IMPROVEMENT_FISHING_BOATS' };
        imp.ext.builderUnits = ['UNIT_WORKBOAT'];
        imp.ext.prereqTech = 'TECH_SAILING';
        imp.lists = {
          Improvement_ValidTerrains: { added: [{ TerrainType: 'TERRAIN_COAST' }] },
          Improvement_Yields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }, { YieldType: 'YIELD_PRODUCTION', Yield: 1 }] },
        };
        imp.ext.buildTime = 500;
        imp.texts = { ...imp.texts, Help: 'Cultivated kelp beds feeding a coastal city.' };
        p.components.push(imp);
      }),
  },
  {
    slug: 'hazel-nuts',
    title: 'Hazel Nuts (a luxury resource)',
    summary: 'A new luxury resource based on Truffles, handed out by mercantile city-states: happiness, plus Food and Gold on its tile.',
    showcases: ['resource'],
    build: () =>
      example('hazel-nuts', 'Hazel Nuts', (p) => {
        const res = newResource('Hazel Nuts');
        res.row = { ...res.row, new: 'RESOURCE_TRUFFLES' };
        // The random map scripts never place a resource a mod adds: mercantile city-states hand it out instead.
        res.columns = { ResourceClassType: 'RESOURCECLASS_LUXURY', Happiness: 4, OnlyMinorCivs: 1 };
        res.lists = { Resource_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }, { YieldType: 'YIELD_GOLD', Yield: 2 }] } };
        res.texts = { ...res.texts, Help: 'A prized forest delicacy.' };
        p.components.push(res);
      }),
  },
  {
    slug: 'veterans-rebalance',
    title: "Veterans' Rebalance (changes to the game only)",
    summary: 'Changes a unit the game already has: stronger, cheaper Warriors with a free promotion. Nothing new is added.',
    showcases: ['tweak'],
    build: () =>
      example('veterans-rebalance', "Veterans' Rebalance", (p) => {
        const tweak = newTweak('Stronger Warriors');
        tweak.area = 'unit';
        tweak.row = { existing: 'UNIT_WARRIOR' };
        tweak.columns = { Combat: 9, Cost: 30 };
        tweak.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }] } };
        p.components.push(tweak);
      }),
  },
  {
    slug: 'sky-strike',
    title: 'Sky Strike (a custom promotion)',
    summary: 'A new promotion based on one of the game’s, with a bigger attack bonus.',
    showcases: ['promotion'],
    build: () =>
      example('sky-strike', 'Sky Strike', (p) => {
        const promo = newPromotion('Sky Strike');
        // Offered at level-up to the units that take Accuracy I (a new promotion starts offered to none).
        promo.row = { ...promo.row, new: 'PROMOTION_ACCURACY_1' };
        promo.columns = { AttackMod: 25 };
        promo.texts = { ...promo.texts, Help: '+25% attack strength.' };
        p.components.push(promo);
      }),
  },
  {
    slug: 'frontier-folk',
    title: 'Frontier Folk (a full civilization)',
    summary: 'A whole civilization: a leader with her own lines, a unique unit and a unique building, and a unique ability that gives every city a free Granary. Some of its words are translated into French and German (the Other languages section at the end of the civilization’s Cities, text and speech tab and of the Ranger’s Text, art and sound tab); the rest show in English.',
    showcases: ['civilization', 'unit', 'building'],
    build: () =>
      example('frontier-folk', 'Frontier Folk', (p) => {
        const [civ, unit, building] = civilizationStarter('Frontier Folk');
        civ.texts = { ...civ.texts, Adjective: 'Frontier' };
        civ.ext.leader.name = 'Calamity Jane';
        civ.lists = {
          ...civ.lists,
          Civilization_CityNames: { added: ['Homestead', 'Prairie', 'Gulch'].map((CityName) => ({ CityName })) },
          // What she says: her own lines for meeting, greeting, war and defeat (the game mixes its shared lines into
          // the greeting and the war; it has none for a first meeting or a defeat).
          Diplomacy_Responses: {
            added: [
              ['RESPONSE_FIRST_GREETING', 'Howdy, stranger. You have wandered a long way from home. I am Calamity Jane, and this is Frontier country.'],
              ['RESPONSE_GREETING_NEUTRAL_HELLO', 'Speak your piece, partner.'],
              ['RESPONSE_DOW_GENERIC', 'This land is not big enough for the both of us. Saddle up.'],
              ['RESPONSE_DEFEATED', 'Well, that is the end of the trail for us. Ride on.'],
            ].map(([ResponseType, Response]) => ({ ResponseType: ResponseType!, Response: Response! })),
          },
        };
        civ.ext.ability.name = 'Pioneers';
        civ.ext.ability.texts = { Description: 'Every city begins with a free Granary.' };
        civ.ext.ability.columns = { FreeBuilding: 'BUILDING_GRANARY' };
        // "Looks like" America: its city style, map picture and Washington's diplomacy scene.
        civ.ext.borrowArtFromCiv = 'CIVILIZATION_AMERICA';
        civ.ext.borrowSceneFromLeader = 'LEADER_WASHINGTON';
        // Some of its words in French and German: its ability's name and words, a line of its leader's
        // and the Dawn of Man speech the app fills in. Its other texts show French and German players the English.
        civ.translations = [
          { key: 'TXT_KEY_TRAIT_{ABILITY}_SHORT', of: 'Pioneers', words: { fr_FR: 'Pionniers', de_DE: 'Pioniere' }, gender: { fr_FR: 'masculine', de_DE: 'masculine' }, plural: { fr_FR: true, de_DE: true } },
          { key: 'TXT_KEY_TRAIT_{ABILITY}', of: 'Every city begins with a free Granary.', words: { fr_FR: 'Chaque ville commence avec un grenier gratuit.', de_DE: 'Jede Stadt beginnt mit einem kostenlosen Kornspeicher.' } },
          { key: 'TXT_KEY_LEADER_{LEADER}_RESPONSE__2', of: 'Speak your piece, partner.', words: { fr_FR: 'Dites ce que vous avez à dire, partenaire.' } },
          {
            key: 'TXT_KEY_CIVILIZATION_{ITEM}_DOM',
            of: 'Calamity Jane, the people of Frontier Folk look to you to guide them to glory.',
            words: { fr_FR: 'Le peuple de la Frontière se tourne vers vous, grande Calamity Jane, pour le guider vers la gloire.' },
          },
        ];

        unit.name = 'Ranger';
        unit.row = { ...unit.row, new: 'UNIT_MUSKETMAN' };
        unit.columns = { Combat: 26 };
        unit.texts = { ...unit.texts, Help: 'A frontier marksman.' };
        unit.translations = [{ key: 'TXT_KEY_UNIT_{ITEM}', of: 'Ranger', words: { fr_FR: 'Ranger', de_DE: 'Waldläufer' }, gender: { fr_FR: 'masculine', de_DE: 'masculine' } }];

        building.name = 'Trading Post';
        building.row = { ...building.row, new: 'BUILDING_MARKET' };
        building.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 3 }] } };
        building.texts = { ...building.texts, Help: 'A bustling frontier market.' };

        p.components.push(civ, unit, building);
      }),
  },
  {
    slug: 'river-assembly',
    title: 'River Assembly (effects during play)',
    summary: 'A population bonus that grows and shrinks, a one-time policy reward and a guard with its own training limit.',
    showcases: ['civilization', 'unit', 'building'],
    build: () => example('river-assembly', 'River Assembly', p => {
      const [civ, guard, hall] = civilizationStarter('River Assembly');
      civ.ext.leader.name = 'Lenna';
      civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
      civ.ext.ability.name = 'Public Works';
      civ.ext.ability.texts.Description = 'Each city earns +1 Culture per 5 residents, up to +3. Adopting a policy adds 12 Production to each active build.';
      civ.lists = { Civilization_CityNames: { added: ['Reedbank', 'South Ferry', 'High Weir'].map(CityName => ({ CityName })) } };
      guard.name = 'Ferry Guard';
      guard.ext.availability = { mode: 'exclusive', civilizationComponentId: civ.id, trainingLimit: 'one' };
      guard.columns.Combat = 17;
      hall.name = 'Assembly Hall';
      hall.row = { new: 'BUILDING_MONUMENT', noCopiedEffects: true };
      hall.columns = { GoldMaintenance: 0, FreeStartEra: null };
      hall.ext.availability = { mode: 'freeOnly' };
      hall.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 1 }] } };
      civ.ext.gameplayRules = [
        { id: 'hall', kind: 'population', step: 5, cap: 3, target: hall.id },
        { id: 'works', kind: 'policy', amount: 12, source: 'fixed', scope: 'all' },
      ];
      p.components.push(civ, guard, hall);
    }),
  },
];

/** Every project a builder makes: the shipped examples, then the tests' own. */
export const ALL_PROJECTS: ExampleProject[] = [...EXAMPLE_PROJECTS, ...FIXTURE_PROJECTS];

/** Every committed project folder: the shipped examples', then the tests' own (atlantis, saved in format 1, has no builder). */
export function projectFolders(): { slug: string; name: string; dir: string; file: string }[] {
  return ['examples', 'tests/fixtures/examples'].flatMap((home) =>
    readdirSync(join(process.cwd(), home)).sort().flatMap((slug) => {
      const dir = join(process.cwd(), home, slug);
      const file = join(dir, 'project.5cam.json');
      return existsSync(file) ? [{ slug, name: `${home}/${slug}`, dir, file }] : [];
    }));
}

/** The parts of one of the tests' own projects. */
export function fixtureParts(slug: string) {
  return partsOf(FIXTURE_PROJECTS.find((e) => e.slug === slug)!);
}
