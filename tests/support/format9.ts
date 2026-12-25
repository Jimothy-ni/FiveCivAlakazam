/**
 * A component of the current shape (one item edit, format 10) written back as format 9 saved it: for tests that build
 * an older project file from today's factories (`formatVersion` below 10) and load it through the migrations. The
 * inverse of `itemEditOf` in src/core/migrate.ts for every field format 9 had; test-only.
 */
import { helpTextColumn, isNew, isTweak, kindOf, type ModComponent } from '../../src/core/types';
import { cityLookOf } from '../../src/core/schema/civ5data';
import { tweakTargetInfo } from '../../src/core/schema/tweaks';

export function asFormat9(c: ModComponent): Record<string, unknown> {
  const kind = kindOf(c);
  const t = (column: string) => c.texts[column] ?? '';
  const out: Record<string, unknown> = { id: c.id, kind, name: c.name, ...(c.dbName !== undefined ? { dbName: c.dbName } : {}) };
  if (isTweak(c)) {
    const info = tweakTargetInfo(c.area);
    const texts = Object.fromEntries(Object.entries(c.texts).filter(([k]) => k !== info.textColumn && k !== info.helpColumn));
    Object.assign(out, {
      target: c.area,
      targetType: c.row.existing,
      changes: c.columns,
      rename: info.textColumn ? t(info.textColumn) : '',
      ...(info.helpColumn && c.texts[info.helpColumn] !== undefined ? { description: t(info.helpColumn) } : {}),
      ...(Object.keys(texts).length ? { texts } : {}),
      ...c.ext,
    });
  } else {
    const base = 'new' in c.row ? c.row.new : null;
    const field = kind === 'unit' ? 'cloneFromUnit' : kind === 'building' ? 'cloneFromBuilding' : kind === 'resource' ? 'cloneFromResource' : kind === 'improvement' ? 'cloneFromImprovement' : kind === 'era' ? 'cloneFromEra' : 'cloneFrom';
    if (base !== null) out[field] = base;
    if ('noCopiedEffects' in c.row && c.row.noCopiedEffects !== undefined) out.noCopiedEffects = c.row.noCopiedEffects;
    out.changes = isNew(c, 'civilization') ? Object.fromEntries(Object.entries(c.columns).filter(([k]) => !k.startsWith('ArtStyle'))) : c.columns;
    if (kind !== 'era' && kind !== 'civilization') {
      out.helpText = t(helpTextColumn(c.area));
      out.civilopediaText = t('Civilopedia');
      out.iconAssetId = c.assets.icon ?? null;
    }
    if (kind === 'unit' || kind === 'building') out.strategyText = t('Strategy');
    if (kind === 'building' && c.texts.Quote !== undefined) out.quote = t('Quote');
    if (kind === 'technology') out.quote = t('Quote');
    if (kind === 'cityState') out.adjective = t('Adjective');
    if (isNew(c, 'civilization')) {
      const { leader, ability, ...rest } = c.ext;
      Object.assign(out, rest, {
        adjective: t('Adjective'),
        shortDescription: t('Description'),
        dawnOfManQuote: t('DawnOfManQuote'),
        civilopediaText: t('Civilopedia'),
        leaderName: leader.name,
        ...(leader.dbName !== undefined ? { leaderDbName: leader.dbName } : {}),
        ...(Object.keys(leader.columns).length ? { leaderChanges: leader.columns } : {}),
        trait: { name: ability.name, ...(ability.dbName !== undefined ? { dbName: ability.dbName } : {}), description: ability.texts.Description ?? '', modifiers: ability.columns },
        iconAssetId: c.assets.icon ?? null,
        alphaIconAssetId: c.assets.alphaIcon ?? null,
        leaderIconAssetId: leader.assets.icon ?? null,
        dawnOfManImageAssetId: c.assets.dawnOfMan ?? null,
        ...(cityLookOf(c.columns) ? { cityLook: cityLookOf(c.columns)!.id } : {}),
      });
    } else Object.assign(out, c.ext);
  }
  if (c.lists !== undefined) out.childRows = c.lists;
  return out;
}
