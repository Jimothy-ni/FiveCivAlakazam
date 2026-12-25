import { describe, expect, it } from 'vitest';
import { componentTypeName, leaderTypeName, newGuid, toTypeFragment, traitTypeName, typeName, txtKey, toFileFragment } from '../src/core/ids';

describe('ids', () => {
  it('derives Civ V type names from display names', () => {
    expect(typeName('civilization', 'Atlantis')).toBe('CIVILIZATION_ATLANTIS');
    expect(typeName('unit', "Sky Fortress")).toBe('UNIT_SKY_FORTRESS');
    expect(typeName('building', "D'Artagnan's Café")).toBe('BUILDING_DARTAGNANS_CAFE');
    expect(toTypeFragment('!!!')).toBe('UNNAMED');
    expect(toFileFragment('sky fortress mk. 2')).toBe('SkyFortressMk2');
    expect(txtKey('CIVILIZATION_ATLANTIS', 'DESC')).toBe('TXT_KEY_CIVILIZATION_ATLANTIS_DESC');
  });

  it('generates valid uppercase v4 GUIDs', () => {
    const guid = newGuid();
    expect(guid).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/);
    expect(newGuid()).not.toBe(guid);
  });

  it('applies a project prefix exactly once, including leader/trait and frozen dbNames', () => {
    // The prefix is namespaced after the kind word and never doubled, whether the
    // identity comes from a display name or a frozen dbName.
    expect(componentTypeName('unit', { id: 'a', name: 'Lanterns' }, 'MFM')).toBe('UNIT_MFM_LANTERNS');
    expect(componentTypeName('unit', { id: 'a', name: 'x', dbName: 'LANTERNS' }, 'MFM')).toBe('UNIT_MFM_LANTERNS');
    expect(leaderTypeName({ id: 'a', ext: { leader: { name: 'Mora Reed' }, ability: { name: '' } } }, 'MFM')).toBe('LEADER_MFM_MORA_REED');
    expect(leaderTypeName({ id: 'a', ext: { leader: { name: 'x', dbName: 'MORA_REED' }, ability: { name: '' } } }, 'MFM')).toBe('LEADER_MFM_MORA_REED');
    expect(traitTypeName({ id: 'a', name: 'Otterland', ext: { leader: { name: '' }, ability: { name: "Miller's Luck", dbName: 'MILLERS_LUCK' } } }, 'MFM')).toBe('TRAIT_MFM_MILLERS_LUCK');
    // A blank prefix is a no-op.
    expect(componentTypeName('unit', { id: 'a', name: 'Lanterns' }, '')).toBe('UNIT_LANTERNS');
  });
});
