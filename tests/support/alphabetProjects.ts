/** What tests/names-in-any-alphabet.test.ts makes its projects from: the factories, and a map file as the media page adds one. */
import { newMapPack } from '../../src/core/mapPacks';
export { newBuilding, newCivilization, newProject, newUnit } from '../../src/core/factory';

export function newMapPackFile(file: string, name: string, folder: string) {
  const path = `Maps/${file}.Civ5Map`;
  return { name: `${file}.Civ5Map`, target: '', purpose: 'map' as const, sourceAssetId: file.toLowerCase(), map: { ...newMapPack(path), name, folder, size: 'WORLDSIZE_DUEL' } };
}
