import { BASE_CIVILIZATIONS } from '../../core/schema/civ5data';
import { tweakTargetInfo } from '../../core/schema/tweaks';
import { useShowGameNames } from './gameNames';

// Both the chooser and the editor use the same game records and database keys.
const leaders = tweakTargetInfo('leader').groups.map(group => ({
  ...group,
  options: group.options.map(option => ({
    ...option,
    label: BASE_CIVILIZATIONS.find(c => c.leader === option.value)?.label ?? option.label.split(' — ')[0]!,
  })),
}));

export function useItemGroups(info: ReturnType<typeof tweakTargetInfo> | undefined) {
  const show = useShowGameNames();
  return info?.target === 'leader' && !show ? leaders : info?.groups;
}
