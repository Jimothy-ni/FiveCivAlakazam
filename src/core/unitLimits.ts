import type { UnitTrainingLimit } from './types';

/** Older exclusive units omit the setting and keep their one-per-player cap. */
export function validTrainingLimit(mode: string, limit: unknown): boolean {
  return limit === undefined || (mode === 'exclusive' && (limit === 'one' || limit === 'unlimited'));
}

export function exclusiveUnitWords(owner: string, limit: UnitTrainingLimit = 'one'): string {
  const training = limit === 'unlimited'
    ? 'There is no training limit.'
    : 'Training is limited to one per player. Upgrades and free grants can bypass this limit.';
  // CvPlayer.cpp 6685 (canTrain); CvUnit.cpp 3281-3370 (canGift) does not ask who can train it.
  return `Only ${owner} can train this extra unit. It replaces nothing. ${training} Other civilizations can still receive it as a gift.`;
}
