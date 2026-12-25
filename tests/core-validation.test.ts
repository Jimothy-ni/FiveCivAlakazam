import { describe, expect, it } from 'vitest';
import { validateProject, hasErrors } from '../src/core/validate';
import { newProject, newCivilization, newUnit } from '../src/core/factory';
import { sampleProject } from './support/sampleProject';
import { namesEdit, neededEdit, yieldEdit } from './support/lists';

describe('validation', () => {
  it('passes the sample project with warnings only', () => {
    const { project } = sampleProject();
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(false);
  });

  it('rejects identifier collisions and missing essentials', () => {
    const { project } = sampleProject();
    project.components.push(newUnit('Wave Rider')); // collides with existing unit
    const civ = newCivilization('Broken');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', []) };
    project.components.push(civ);
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.message.includes('UNIT_WAVE_RIDER'))).toBe(true);
    expect(issues.some((i) => i.message.includes('city name'))).toBe(true);
  });

  it('rejects two civilizations whose leaders or abilities collide on a database id', () => {
    const project = newProject('M', 'A');
    const a = newCivilization('Atlantis');
    a.lists = { ...a.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    a.ext.leader.name = 'Queen Keto';
    a.ext.ability.name = 'Children of the Sea';
    const b = newCivilization('Lemuria');
    b.lists = { ...b.lists, Civilization_CityNames: namesEdit('CityName', ['Lemuria']) };
    b.ext.leader.name = 'Queen Keto'; // same leader -> same LEADER_QUEEN_KETO
    b.ext.ability.name = 'Children of the Sky';
    project.components.push(a, b);
    let issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.componentId === b.id && i.message.includes('leader') && i.message.includes('LEADER_QUEEN_KETO'))).toBe(true);

    // Distinct leaders but a shared ability name -> TRAIT_ collision.
    b.ext.leader.name = 'King Triton';
    b.ext.ability.name = 'Children of the Sea';
    issues = validateProject(project);
    expect(issues.some((i) => i.componentId === b.id && i.message.includes('unique ability') && i.message.includes('TRAIT_CHILDREN_OF_THE_SEA'))).toBe(true);

    // Fully distinct leader + ability -> no collision.
    b.ext.ability.name = 'Children of the Sky';
    expect(validateProject(project).some((i) => /LEADER_|TRAIT_/.test(i.message))).toBe(false);
  });

  it('rejects an unknown Great Work slot kind on a building', () => {
    const { project, building } = sampleProject();
    building.columns = { ...building.columns, GreatWorkSlotType: 'GREAT_WORK_SLOT_NONSENSE' };
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.message.includes('GREAT_WORK_SLOT_NONSENSE'))).toBe(true);
  });

  it('rejects an unknown prerequisite building', () => {
    const { project, building } = sampleProject();
    building.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDING_NOT_REAL']) };
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.message.includes('BUILDING_NOT_REAL'))).toBe(true);
  });

  it('warns when a needed building is of a kind only an undeclared expansion has', () => {
    // By class since format 8: the Caravansary's (Brave New World) is the expansion's alone; the Ikanda's is the Barracks'.
    const { project, building } = sampleProject();
    project.properties.packages = { braveNewWorld: 'dontRequire' };
    building.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_CARAVANSARY']) };
    const about = (i: { message: string }) => i.message.includes('Requires buildings in the city first') && i.message.includes('Brave New World');
    expect(validateProject(project).filter((i) => i.severity === 'warning').some(about)).toBe(true);
    // Requiring BNW silences it.
    project.properties.packages = { braveNewWorld: 'require' };
    expect(validateProject(project).some(about)).toBe(false);
  });

  it('rejects an unknown free building granted by a building (Buildings.FreeBuilding)', () => {
    const { project, building } = sampleProject();
    building.columns = { ...building.columns, FreeBuilding: 'BUILDINGCLASS_NOT_REAL' };
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.message.includes('Free building') && i.message.includes('BUILDINGCLASS_NOT_REAL'))).toBe(true);
  });

  it('rejects unknown trait free-building / free-unit, and a free-unit tech with no unit', () => {
    const { project, civ } = sampleProject();
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: 'BUILDING_NOT_REAL' };
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnit: 'UNITCLASS_NOT_REAL' };
    let issues = validateProject(project);
    expect(issues.some((i) => /“Free building in every city” \(Modders: FreeBuilding\) is set to .*BUILDING_NOT_REAL/.test(i.message))).toBe(true);
    expect(issues.some((i) => /“Free unit” \(Modders: FreeUnit\) is set to .*UNITCLASS_NOT_REAL/.test(i.message))).toBe(true);

    // A free-unit unlock tech with no unit chosen is a dead setting.
    delete civ.ext.ability.columns.FreeBuilding;
    delete civ.ext.ability.columns.FreeUnit;
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnitPrereqTech: 'TECH_SAILING' };
    issues = validateProject(project);
    expect(issues.some((i) => i.message.includes('no free unit is chosen'))).toBe(true);
  });

  it('rejects tech-enhanced yields with no enhancing technology', () => {
    const { project, building } = sampleProject();
    building.lists = { Building_TechEnhancedYieldChanges: yieldEdit({ YIELD_SCIENCE: 4 }) }; // no enhancedYieldTech set
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.message.includes('never start'))).toBe(true);
    // Setting the tech clears the error.
    building.columns = { ...building.columns, EnhancedYieldTech: 'TECH_INTERNET' };
    expect(validateProject(project).some((i) => i.message.includes('never start'))).toBe(false);
  });

  it('rejects unique units without a linked civilization', () => {
    const project = newProject('M', 'A');
    const unit = newUnit('Lonely');
    unit.ext.availability = { mode: 'unique', civilizationComponentId: null };
    project.components.push(unit);
    expect(hasErrors(validateProject(project))).toBe(true);
  });

  it('warns when affects-saved-games is off but the mod has gameplay components', () => {
    const { project } = sampleProject();
    project.properties.affectsSavedGames = false;
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(false);
    expect(issues.some((i) => i.severity === 'warning' && i.message.includes('Games saved with this mod need it to load'))).toBe(true);
    // With the flag on (the default), the warning is gone.
    project.properties.affectsSavedGames = true;
    expect(validateProject(project).some((i) => i.message.includes('Games saved with this mod need it to load'))).toBe(false);
  });
});
