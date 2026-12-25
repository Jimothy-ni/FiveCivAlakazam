/**
 * A civilization's own start and look. Its starting kit is a list
 * every new civilization starts with (a Palace, Agriculture, one Settler: `startsWith`),
 * changed, removed or added to like any kept rows; its city look is one of the game's
 * art-style sets. How the game reads them: docs/reference/game-code/civilization-starts.md.
 */
import { describe, expect, it } from 'vitest';
import { newCivilization, newProject, newUnit } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { childTableSpec, keptBaseRowsOf } from '../src/core/schema/childTables';
import type { CivilizationComponent, ModComponent, ModProject } from '../src/core/types';
import { namesEdit } from './support/lists';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Start', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const civ = (): CivilizationComponent => {
  const c = newCivilization('Atlantis');
  c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
  c.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
  return c;
};
const xmlOf = (p: ModProject) =>
  generateMod(p)
    .files.filter((f) => f.path.endsWith('.xml'))
    .map((f) => f.content)
    .join('\n');
const sqlOf = (p: ModProject) =>
  generateMod(p)
    .files.filter((f) => f.path.endsWith('.sql'))
    .map((f) => f.content)
    .join('\n');

describe('the starting kit', () => {
  it('a new civilization starts with a Palace, Agriculture and one Settler, shown as kept and written as before', () => {
    const c = civ();
    expect(keptBaseRowsOf(childTableSpec('Civilization_FreeUnits')!, undefined, { component: c })).toEqual([{ UnitClassType: 'UNITCLASS_SETTLER', Count: 1, UnitAIType: 'UNITAI_SETTLE' }]);
    const p = projectOf(c);
    expect(issuesOf(p, c.id).filter((i) => /Civilization_Free/.test(i.field ?? ''))).toEqual([]);
    const xml = xmlOf(p);
    expect(xml).toMatch(/<Civilization_FreeBuildingClasses>[\s\S]*BUILDINGCLASS_PALACE[\s\S]*<\/Civilization_FreeBuildingClasses>/);
    expect(xml).toMatch(/<Civilization_FreeTechs>[\s\S]*TECH_AGRICULTURE[\s\S]*<\/Civilization_FreeTechs>/);
    expect(xml).toMatch(/<Civilization_FreeUnits>[\s\S]*UNITCLASS_SETTLER[\s\S]*<Count>1<\/Count>[\s\S]*UNITAI_SETTLE/);
  });

  it('adds two Warriors and Pottery, gives two Settlers, and drops Agriculture', () => {
    const c = civ();
    c.lists = { ...c.lists,
      Civilization_FreeUnits: { added: [{ UnitClassType: 'UNITCLASS_WARRIOR', Count: 2, UnitAIType: 'UNITAI_DEFENSE' }, { UnitClassType: 'UNITCLASS_SETTLER', Count: 2, UnitAIType: 'UNITAI_SETTLE' }] },
      Civilization_FreeTechs: { added: [{ TechType: 'TECH_POTTERY' }], removed: [{ TechType: 'TECH_AGRICULTURE' }] },
    };
    const p = projectOf(c);
    expect(issuesOf(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    const xml = xmlOf(p);
    const units = /<Civilization_FreeUnits>([\s\S]*?)<\/Civilization_FreeUnits>/.exec(xml)![1]!;
    expect((units.match(/<Row>/g) ?? []).length).toBe(2);
    expect(units).toMatch(/UNITCLASS_WARRIOR[\s\S]*<Count>2<\/Count>/);
    expect(units).toMatch(/UNITCLASS_SETTLER[\s\S]*<Count>2<\/Count>/);
    const techs = /<Civilization_FreeTechs>([\s\S]*?)<\/Civilization_FreeTechs>/.exec(xml)![1]!;
    expect(techs).toContain('TECH_POTTERY');
    expect(techs).not.toContain('TECH_AGRICULTURE');
    const words = generateMod(p).explain.find((e) => e.title.includes('Atlantis'))!.details.join('\n');
    expect(words).toContain('Settler ×1 (found cities) → Settler ×2 (found cities)');
    // The preview's summary follows the kit as it ends, not a fixed sentence.
    expect(words).toContain('It starts with: Warrior ×2 (defend); Settler ×2 (found cities); Palace in its first city; Pottery.');
    expect(words).toContain('Technologies it starts with, removed: Agriculture.');
  });

  it('warns without a Palace or a Settler, and refuses a unit with no Role', () => {
    const c = civ();
    c.lists = { ...c.lists,
      Civilization_FreeBuildingClasses: { removed: [{ BuildingClassType: 'BUILDINGCLASS_PALACE' }] },
      Civilization_FreeUnits: { removed: [{ UnitClassType: 'UNITCLASS_SETTLER' }], added: [{ UnitClassType: 'UNITCLASS_WARRIOR', Count: 1 }] },
    };
    const mine = issuesOf(projectOf(c), c.id);
    expect(mine.filter((i) => i.field === 'Civilization_FreeBuildingClasses').map((i) => i.message).join(' ')).toMatch(/no capital/);
    expect(mine.filter((i) => i.field === 'Civilization_FreeUnits' && i.severity === 'warning').map((i) => i.message).join(' ')).toMatch(/cannot found a city until it captures one/);
    expect(mine.filter((i) => i.field === 'Civilization_FreeUnits' && i.severity === 'error').map((i) => i.message).join(' ')).toMatch(/“How computer players use it” is empty\. Fill it in, or remove the entry\./);
  });
});

describe('the city look', () => {
  it('blank follows "Looks like"; a chosen look writes its three values', () => {
    const c = civ();
    expect(sqlOf(projectOf(c))).toMatch(/ArtStyleType = \(SELECT ArtStyleType FROM Civilizations WHERE Type = 'CIVILIZATION_GREECE'\)/);
    c.columns = { ...c.columns, ArtStyleType: 'ARTSTYLE_ASIAN', ArtStyleSuffix: '_ASIA', ArtStylePrefix: 'ASIAN' };
    // Once, on its own row in the XML: nothing is copied over it.
    const xml = generateMod(projectOf(c)).files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content;
    expect(xml).toContain('<ArtStyleType>ARTSTYLE_ASIAN</ArtStyleType>');
    expect(xml).toContain('<ArtStylePrefix>ASIAN</ArtStylePrefix>');
    expect(xml).toContain('<ArtStyleSuffix>_ASIA</ArtStyleSuffix>');
    expect(sqlOf(projectOf(c))).not.toContain('ArtStyle');
    c.columns = { ...c.columns, ArtStyleType: 'ARTSTYLE_MARTIAN', ArtStyleSuffix: '_MARS', ArtStylePrefix: 'MARTIAN' };
    expect(issuesOf(projectOf(c), c.id).filter((i) => i.field === 'cityLook' && i.severity === 'error')).toHaveLength(1);
  });
});

describe('a starting unit of this mod’s own, and a changed one', () => {
  it('a changed Role on the Settler is a change, not "(unchanged)"', () => {
    const c = civ();
    c.lists = { ...c.lists, Civilization_FreeUnits: { added: [{ UnitClassType: 'UNITCLASS_SETTLER', Count: 1, UnitAIType: 'UNITAI_EXPLORE' }] } };
    const words = generateMod(projectOf(c)).explain.find((e) => e.title.includes('Atlantis'))!.details.join('\n');
    expect(words).not.toMatch(/Settler[^.]*\(unchanged\)/);
    expect(words).toMatch(/Settler ×1 \(found cities\) → Settler ×1 \(explore land\)/);
  });

  it('a starting unit of this mod\'s own class goes to the SQL, after its class exists', () => {
    const c = civ();
    const u = newUnit('Hoplon');
    u.row = { ...u.row, new: 'UNIT_SPEARMAN' };
    const cls = componentTypeName('unitClass', u, '');
    c.lists = { ...c.lists, Civilization_FreeUnits: { added: [{ UnitClassType: cls, Count: 1, UnitAIType: 'UNITAI_DEFENSE' }] } };
    const p = projectOf(c, u);
    const units = /<Civilization_FreeUnits>([\s\S]*?)<\/Civilization_FreeUnits>/.exec(xmlOf(p))![1]!;
    expect(units).not.toContain(cls);
    expect(sqlOf(p)).toMatch(new RegExp(`INSERT INTO Civilization_FreeUnits[^;]*'${cls}'`));
  });

  it('a starting unit of this mod based on the Settler answers the Settler warning', () => {
    const c = civ();
    const u = newUnit('Pioneer');
    u.row = { ...u.row, new: 'UNIT_SETTLER' };
    c.lists = { ...c.lists,
      Civilization_FreeUnits: { removed: [{ UnitClassType: 'UNITCLASS_SETTLER' }], added: [{ UnitClassType: componentTypeName('unitClass', u, ''), Count: 1, UnitAIType: 'UNITAI_SETTLE' }] },
    };
    expect(issuesOf(projectOf(c, u), c.id).filter((i) => i.field === 'Civilization_FreeUnits' && i.severity === 'warning')).toEqual([]);
  });
});

