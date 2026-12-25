/**
 * "Candy Canes": a luxury resource the way the game's own are: it lies on the map in cold land, and Workers connect it
 * with a Plantation. The game's map scripts place only the resources they know, so the mod scatters its own when a new
 * game starts.
 */

import { picture, textIcon } from './exampleArt';
import { example, type ExampleProject } from './exampleTools';
import { translated } from './exampleWords';
import { newResource } from './factory';

export const candyCanes: ExampleProject = {
  slug: 'candy-canes',
  title: 'Candy Canes',
  summary: 'A new luxury resource with its own icons, scattered over Tundra and Snow when a new game starts.',
  showcases: ['resource'],
  build: () =>
    example('candy-canes', 'Candy Canes', (p) => {
      p.properties.authors = 'Jimothy-ni';
      p.properties.typePrefix = 'XMAS';
      // The scattering is a script, and what a script does would differ between players.
      p.properties.supportsMultiplayer = false;
      p.properties.supportsHotSeat = false;
      p.properties.teaser = 'A new luxury resource, found on Tundra and Snow.';
      p.properties.description =
        'Adds the candy canes of Christmas as a new luxury resource worth 4 Happiness. When a new game starts, they are scattered over flat Tundra and Snow without Forest, about two tiles for each civilization in the game, not counting city-states; a map with no cold land has none. They add 1 Food and 1 Gold to their tile. Once you know Calendar, build a Plantation on them, as you would on Sugar or Dyes: it connects them and adds 1 more Gold.[NEWLINE][NEWLINE]On the map they look like Sugar, in the strategic view too. On the normal map, Ctrl+R switches the resource icons on and off, and theirs is a cane.[NEWLINE][NEWLINE]To play, turn it on in the game\'s Mods menu and start a new game from there. Single player only. Made for fun and not tried in a game yet, so something in it may not work. Goes well with the North Pole mod, where Santa starts near the cold land they lie in, but does not need it. Requires Brave New World.[NEWLINE][NEWLINE]Its text in the game is in English, French, German, Spanish, Italian, Polish, Russian, Japanese, Korean and Traditional Chinese. Only the Mods list stays in English. No native speaker has read the translations.[NEWLINE][NEWLINE]Made with FiveCivAlakazam. You do not need it to play.';

      const canes = newResource('Candy Canes');
      canes.namePlural = true;
      // Sugar lends its look on the map. What the canes do and where they lie is their own, so that a mod that changes
      // Sugar does not change them.
      canes.row = { new: 'RESOURCE_SUGAR', noCopiedEffects: true };
      canes.columns = {
        ResourceClassType: 'RESOURCECLASS_LUXURY', Happiness: 4, TechReveal: null, TechCityTrade: 'TECH_CALENDAR', OnlyMinorCivs: false,
        CivilizationType: null, PolicyReveal: null, TechObsolete: null,
        Flatlands: true, Hills: false, NoRiverSide: false, MinAreaSize: 3, MinLatitude: 0, MaxLatitude: 90,
      };
      canes.ext = { ...canes.ext, scatterPerCivilization: 2 };
      canes.texts = {
        Help: 'Found on flat Tundra and Snow without Forest. Requires Calendar and a Plantation to connect.',
        Civilopedia:
          'Candy canes are sticks of boiled sugar, usually white with red stripes and flavored with peppermint, bent at one end into the shape of a hook. While the sugar is still warm it is pulled until it turns white, rolled together with a colored strip, and twisted, which winds the stripe around the stick. The hook must be made before the candy cools.[NEWLINE][NEWLINE]A popular story holds that a choirmaster in Cologne handed out the first ones in 1670 to keep children quiet during a long service, but no record from the time supports it. Sticks of sugar are said to have been hung on Christmas trees in the nineteenth century, and red stripes to have become common around the beginning of the twentieth.',
      };
      canes.assets = { icon: 'cane-icon' };
      canes.lists = {
        Resource_TerrainBooleans: { added: [{ TerrainType: 'TERRAIN_TUNDRA' }, { TerrainType: 'TERRAIN_SNOW' }] },
        // A sweet is something to eat: Citrus's and Cocoa's yields, where Sugar gives 2 Gold.
        Resource_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }, { YieldType: 'YIELD_GOLD', Yield: 1 }] },
        Improvement_ResourceTypes: { added: [{ ImprovementType: 'IMPROVEMENT_PLANTATION', ResourceMakesValid: 1, ResourceTrade: 1 }] },
        Improvement_ResourceType_Yields: { added: [{ ImprovementType: 'IMPROVEMENT_PLANTATION', YieldType: 'YIELD_GOLD', Yield: 1 }] },
        // Sugar's own row, said again: a mod that changes Sugar then leaves the canes as they are.
        Resource_Flavors: { added: [{ FlavorType: 'FLAVOR_HAPPINESS', Flavor: 10 }] },
      };
      canes.translations = [
        ...translated(['TXT_KEY_RESOURCE_{ITEM}'], canes.name, (w) => w.candyCanes.name),
        ...translated(['TXT_KEY_RESOURCE_{ITEM}_HELP'], canes.texts.Help!, (w) => w.candyCanes.help),
        ...translated(['TXT_KEY_RESOURCE_{ITEM}_PEDIA'], canes.texts.Civilopedia!, (w) => w.candyCanes.article),
      ];

      const icon = textIcon('cane-glyph', canes.id);
      p.assets = [picture('cane-icon', 512, 512), icon.asset];
      p.pack = { files: [icon.file] };
      p.components.push(canes);
    }),
};
