import { isTweak, type ModComponent, type TweakTarget } from '../../core/types';

/** Prefer the change we came from or the last writer of a setting. A clear (null) is a write. */
export function existingItemChange(
  components: readonly ModComponent[], area: TweakTarget, key: string,
  prefer: { originId: string | undefined } | { column: string },
) {
  const matches = components.filter(isTweak).filter(c => c.area === area && c.row.existing === key).reverse();
  return matches.find(c => 'column' in prefer ? Object.hasOwn(c.columns, prefer.column) : c.id === prefer.originId) ?? matches[0];
}
