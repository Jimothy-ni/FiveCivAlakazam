import { gameTables } from './gameTables.generated';
import { sqlQuote as q } from './emit/ops';

// Create independent definitions before retargeting the item. Keep every member's
// animation settings, proportions and count unless a new scale is requested.
function copy(table: string, where: string, replace: Record<string,string>): string {
  const columns = gameTables[table]!;
  const names = columns.map(k => `"${k}"`);
  const expr = columns.map((k,i) => replace[k] ?? names[i]);
  return `INSERT INTO ${table} (${names.join(',')}) SELECT ${expr.join(',')} FROM ${table} WHERE ${where};`;
}

export const unitVariations = ['UnitArtInfoCulturalVariation', 'UnitArtInfoEraVariation'] as const;

/**
 * The art name of a model this mod gives `type` (ART_DEF_<mod mark>_<type>, ids.ts `modMark`), so two mods that each give the Iron a model do not both insert ART_DEF_…_RESOURCE_IRON, the
 * second insert failing (the LandmarkTypes Type is unique) and stopping the rest of its MediaAndMaps.sql.
 */
export function modelTag(mark: string, type: string): string {
  return `ART_DEF_${mark}_${type}`;
}

/**
 * A resource's four looks (Resources, CvResourceInfo): the usual one, a large deposit's ("Heavy", ART_DEF_RESOURCE_IRON_HEAVY),
 * and the two other looks ("Alt"), which the game's art picks by where it lies: on marsh for Iron, Coal and Uranium
 * (ART_DEF_RESOURCE_IRON_MARSH), in water for Oil (ART_DEF_RESOURCE_OIL_WATER), on hills for Furs (…_FURS_HILL). The DLL
 * only hands the names over (CvDllResourceInfo::GetAltArtDefineTag), so the suffix names no place: `_ALT`. Each look the
 * resource has gets a tag of its own showing the model; blank ones stay blank.
 */
const RESOURCE_LOOKS = [
  { column: 'ArtDefineTag', suffix: '' },
  { column: 'ArtDefineTagHeavy', suffix: '_HEAVY' },
  { column: 'AltArtDefineTag', suffix: '_ALT' },
  { column: 'AltArtDefineTagHeavy', suffix: '_HEAVY_ALT' },
] as const;

/**
 * The SQL that gives the item `type` of `area` the model `file`, under art names with the mod's `mark`
 * ({@link modelTag}). A unit's art is copied member by member with the new model. An improvement, a resource or a
 * feature is drawn by landmark rows (ArtDefine_Landmarks), one per improvement and resource art name: a new art name
 * gets one row showing the model on its own. A resource's other rows, an improvement built on it (8 for a farm on
 * Wheat, 6 for a mine on Iron), are copied to the new name with the game's models, so the farm or mine still shows;
 * and each of its looks ({@link RESOURCE_LOOKS}) gets the same.
 */
export function modelSql(area: string, type: string, file: string, mark: string, scale?: number, guidedFlags: ReadonlySet<string> = new Set()): string[] {
  const key = q(type);
  const tag = q(modelTag(mark, type));
  const model = q(file);
  const size = scale === undefined ? {} : { Scale: String(scale) };
  if (area === 'unit') {
    // A single model has no variants. Only reset inherited flags, never an explicit item setting.
    const resets = unitVariations.filter(col => !guidedFlags.has(col)).map(col => `, ${col}=0`).join('');
    const old = `(SELECT UnitArtInfo FROM Units WHERE Type=${key})`;
    const members = `(SELECT UnitMemberInfoType FROM ArtDefine_UnitInfoMemberInfos WHERE UnitInfoType=${old})`;
    const member = (col: string) => `${tag} || '_' || ${col}`;
    return [
      copy('ArtDefine_UnitInfos', `Type=${old}`, { Type: tag }),
      copy('ArtDefine_UnitMemberInfos', `Type IN ${members}`, { Type: member('Type'), Model: model, ...size }),
      ...['ArtDefine_UnitMemberCombats','ArtDefine_UnitMemberCombatWeapons'].map(t =>
        copy(t, `UnitMemberType IN ${members}`, { UnitMemberType: member('UnitMemberType') })),
      copy('ArtDefine_UnitInfoMemberInfos', `UnitInfoType=${old}`, { UnitInfoType: tag, UnitMemberInfoType: member('UnitMemberInfoType') }),
      copy('ArtDefine_StrategicView', `StrategicViewType=${old}`, { StrategicViewType: tag }),
      `UPDATE Units SET UnitArtInfo=${tag}${resets} WHERE Type=${key} AND EXISTS (SELECT 1 FROM ArtDefine_UnitInfoMemberInfos WHERE UnitInfoType=${tag});`,
    ];
  }
  if (area === 'improvement') {
    const old = `(SELECT ArtDefineTag FROM Improvements WHERE Type=${key})`;
    return [
      `INSERT INTO ArtDefine_LandmarkTypes (Type,LandmarkType,FriendlyName) VALUES (${tag},'Improvement',${key});`,
      `INSERT INTO ArtDefine_Landmarks (Era,State,Scale,ImprovementType,LayoutHandler,ResourceType,Model,TerrainContour) VALUES ('Any','Any',${scale ?? 1},${tag},'SNAPSHOT','ART_DEF_RESOURCE_ALL',${model},1);`,
      copy('ArtDefine_StrategicView', `StrategicViewType=${old}`, { StrategicViewType: tag }),
      `UPDATE Improvements SET ArtDefineTag=${tag} WHERE Type=${key};`,
    ];
  }
  // A resource has four looks; a feature (a natural wonder, an oasis) has one.
  const table = area === 'resource' ? 'Resources' : 'Features';
  const looks = area === 'resource' ? RESOURCE_LOOKS : RESOURCE_LOOKS.slice(0, 1);
  return looks.flatMap(({ column, suffix }) => {
    const look = q(modelTag(mark, type) + suffix);
    const old = `(SELECT ${column} FROM ${table} WHERE Type=${key})`;
    const has = `FROM ${table} WHERE Type=${key} AND ${column} IS NOT NULL AND ${column} <> ''`;
    return [
      `INSERT INTO ArtDefine_LandmarkTypes (Type,LandmarkType,FriendlyName) SELECT ${look},'Resource',${key} ${has};`,
      `INSERT INTO ArtDefine_Landmarks (Era,State,Scale,ImprovementType,LayoutHandler,ResourceType,Model,TerrainContour) SELECT 'Any','Any',${scale ?? 1},'ART_DEF_IMPROVEMENT_NONE','SNAPSHOT',${look},${model},1 ${has};`,
      // An improvement built on it keeps the game's model (a farm, a mine), under the new name.
      copy('ArtDefine_Landmarks', `ResourceType=${old} AND ImprovementType <> 'ART_DEF_IMPROVEMENT_NONE'`, { ResourceType: look }),
      copy('ArtDefine_StrategicView', `StrategicViewType=${old}`, { StrategicViewType: look }),
      `UPDATE ${table} SET ${column}=${look} WHERE Type=${key} AND ${column} IS NOT NULL AND ${column} <> '';`,
    ];
  });
}
