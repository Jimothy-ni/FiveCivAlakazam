import { audioPlaces } from '../../../../core/art/audio';
import { ARTIFACT } from '../../../../core/schema/greatWorks';
import { assetKey, isNew, isTweak, withAsset } from '../../../../core/types';
import { isWorldWonderEdit } from '../../../../core/wonderPicture';
import { AudioPicker } from '../../AudioPicker';
import type { Hook, HookProps } from './index';

function visible({ component: c }: HookProps) {
  if (isNew(c, 'building') && !isWorldWonderEdit(c) && !c.assets.wonderAudio) return [];
  if (isNew(c, 'greatWork') && c.columns.GreatWorkClassType === ARTIFACT && !c.assets.workAudio) return [];
  return audioPlaces(c.area, isTweak(c) ? 'existing' : 'new');
}

export const recordings: Hook = {
  fields: (p) => visible(p).map(({ place }) => assetKey(place)),
  render: (p) => visible(p).map(({ place, label, hint }) => (
    <AudioPicker key={p.component.id + place} owner={p.component.id} fieldKey={assetKey(place)} what={label} hint={hint}
      assetId={p.component.assets[place] ?? null}
      onChange={(id) => p.update((now) => ({ assets: withAsset(now.assets, place, id) }))} />
  )),
};
