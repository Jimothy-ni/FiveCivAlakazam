/**
 * What keeps saves and other mods working with a mod:
 *   1. The project-wide Type prefix is baselined and cannot change silently.
 *   2. A new component's Type colliding with a base-game Type is warned.
 *   3. Project loading decodes the nested shape and fails with a localised error.
 *   4. Duplicate logical effect rows are surfaced.
 */

import { describe, expect, it } from 'vitest';
import {
  newBuilding,
  newCivilization,
  newProject,
  newTechnology,
  newTweak,
  newUnit,
} from '../src/core/factory';
import { assertProjectEnvelope, freezeDatabaseIds, loadProject, rebaselineTypePrefix } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { baseGameTypeExists } from '../src/core/schema/catalog';
import { CURRENT_FORMAT_VERSION, type ModProject } from '../src/core/types';
import { keyedYieldEdit, pickEdit } from './support/lists';
import { asFormat9 } from './support/format9';

const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error');

describe('frozen project Type prefix', () => {
  it('does not baseline the prefix on a contentless project', () => {
    const project = freezeDatabaseIds(newProject('Empty', 'A'));
    expect(project.properties.frozenTypePrefix).toBeUndefined();
  });

  it('baselines the prefix once the project gains frozen content', () => {
    const project = newProject('Otterland', 'A');
    project.properties.typePrefix = 'mfm';
    project.components.push(newCivilization('Otter Shore'));
    const frozen = freezeDatabaseIds(project);
    expect(frozen.properties.frozenTypePrefix).toBe('MFM'); // normalised
  });

  it('errors when the prefix changes after being baselined', () => {
    const project = freezeDatabaseIds({
      ...newProject('Otterland', 'A'),
      components: [newCivilization('Otter Shore')],
    });
    expect(errors(project).some((i) => /identifier prefix changed/.test(i.message))).toBe(false);

    const moved = { ...project, properties: { ...project.properties, typePrefix: 'XY' } };
    const err = errors(moved).find((i) => /identifier prefix changed/.test(i.message));
    expect(err).toBeDefined();
    expect(err!.message).toContain('XY');
  });

  it('rebaselineTypePrefix accepts the change as a new identity', () => {
    const project = freezeDatabaseIds({
      ...newProject('Otterland', 'A'),
      components: [newCivilization('Otter Shore')],
    });
    const moved = { ...project, properties: { ...project.properties, typePrefix: 'XY' } };
    expect(errors(moved).some((i) => /identifier prefix changed/.test(i.message))).toBe(true);

    const rebaselined = rebaselineTypePrefix(moved);
    expect(rebaselined.properties.frozenTypePrefix).toBe('XY');
    expect(errors(rebaselined).some((i) => /identifier prefix changed/.test(i.message))).toBe(false);
  });

  it('migrates a v3 project up to current format and baselines its prefix', () => {
    const v3 = {
      ...newProject('Old', 'A'),
      formatVersion: 3,
      components: [asFormat9({ ...newCivilization('Atlantis'), dbName: 'ATLANTIS' })],
    };
    delete (v3.properties as { frozenTypePrefix?: string }).frozenTypePrefix;
    const loaded = loadProject(JSON.parse(JSON.stringify(v3)));
    expect(loaded.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    expect(loaded.properties.frozenTypePrefix).toBe('');
  });
});

describe('base-game Type collision checks', () => {
  it('reports a known base Type via the catalogue helper', () => {
    expect(baseGameTypeExists('technology', 'TECH_AGRICULTURE')).toBe(true);
    expect(baseGameTypeExists('technology', 'TECH_NOT_REAL')).toBe(false);
    expect(baseGameTypeExists('promotion', 'PROMOTION_ACCURACY_1')).toBe(true);
  });

  it('blocks export when a new component reuses a base-game Type', () => {
    // The game's Type columns are unique: the insert is rejected with the rest of its file.
    const project = newProject('Clash', 'A');
    project.components.push(newTechnology('Agriculture')); // → TECH_AGRICULTURE
    const e = errors(project).find((i) => i.message.includes('TECH_AGRICULTURE'));
    expect(e).toBeDefined();
    // No prefix set, so it should suggest one.
    expect(e!.message).toMatch(/prefix/);
    expect(e!.field).toBe('name');
  });

  it('does not complain once a prefix namespaces the new Type', () => {
    const project = newProject('Clash', 'A');
    project.properties.typePrefix = 'XX';
    project.components.push(newTechnology('Agriculture')); // → TECH_XX_AGRICULTURE
    expect(validateProject(project).some((i) => i.message.includes('TECH_XX_AGRICULTURE') && i.message.includes('base game'))).toBe(false);
  });

  it('does not complain for a tweak, which targets a base row by design', () => {
    const project = newProject('Edit', 'A');
    project.components.push(newTweak('Agriculture'));
    expect(validateProject(project).some((i) => i.message.includes('base game'))).toBe(false);
  });
});

describe('nested project decoding', () => {
  const valid = () => JSON.parse(JSON.stringify(newProject('Decoder', 'A')));

  it('accepts a well-formed project', () => {
    expect(() => assertProjectEnvelope(valid())).not.toThrow();
  });

  it('rejects a component with an unknown kind, naming it', () => {
    const p = valid();
    p.components.push({ id: 'x1', area: 'spaceship', row: { new: 'X' }, name: 'Bad' });
    expect(() => assertProjectEnvelope(p)).toThrow(/does not know its kind.*spaceship/);
  });

  it('rejects a component missing its name', () => {
    const p = valid();
    p.components.push({ id: 'x1', area: 'unit', row: { new: 'UNIT_WARRIOR' } });
    expect(() => assertProjectEnvelope(p)).toThrow(/because it has no name/);
  });

  it('rejects a component that is not an object', () => {
    const p = valid();
    p.components.push('oops');
    expect(() => assertProjectEnvelope(p)).toThrow(/part 1 of your mod cannot be read/);
  });

  it('rejects a wrong-typed properties scalar', () => {
    const p = valid();
    p.properties.version = 'three';
    expect(() => assertProjectEnvelope(p)).toThrow(/its version, under Mod properties.*version should be a number/);
  });

  it('rejects an asset with no file name', () => {
    const p = valid();
    p.assets.push({ id: 'a1', width: 1, height: 1 });
    expect(() => assertProjectEnvelope(p)).toThrow(/file name of picture or sound 1 is missing/);
  });
});

describe('duplicate logical-row checks', () => {
  it('refuses a building with two worked-resource yields of one key (a list since format 8: a row there twice)', () => {
    const project = newProject('Dup', 'A');
    const building = newBuilding('Granary Plus');
    building.row = { ...building.row, new: 'BUILDING_GRANARY' };
    building.lists = {
      Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [
        { resourceType: 'RESOURCE_IRON', yieldType: 'YIELD_CULTURE', amount: 1 },
        { resourceType: 'RESOURCE_IRON', yieldType: 'YIELD_CULTURE', amount: 2 },
      ]),
    };
    project.components.push(building);
    expect(errors(project).some((i) => /is there twice/.test(i.message))).toBe(true);
  });

  it('refuses a unit that lists the same free promotion twice (a list since format 8: a row there twice)', () => {
    const project = newProject('Dup', 'A');
    const unit = newUnit('Doubled');
    unit.row = { ...unit.row, new: 'UNIT_WARRIOR' };
    unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', ['PROMOTION_ACCURACY_1', 'PROMOTION_ACCURACY_1']) };
    project.components.push(unit);
    expect(errors(project).some((i) => /is there twice/.test(i.message))).toBe(true);
  });
});
