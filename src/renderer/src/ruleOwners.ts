import type { TweakComponent } from '../../core/types';
import { GAME_RULES_CHANGE_NAMES } from '../../core/schema/tweaks';

/**
 * Keep reference links and the global rules editor on the same effective writer. `dedicated` is the one change the
 * Game rules page puts a new rule in: the first named "Game rules" (or "Rule changes", its name in older
 * projects). A rule another change already sets stays in that change (`owners`); a new one never goes silently into
 * whichever change came last.
 */
export function ruleOwners(rules: readonly TweakComponent[], change?: TweakComponent) {
  const owners = new Map<string, TweakComponent>();
  const earlier = new Map<string, TweakComponent>();
  const defaults = new Map<string, TweakComponent>();
  let dedicated: TweakComponent | undefined;
  for (const c of rules) {
    if (c.area === 'defines') {
      if (!dedicated && GAME_RULES_CHANGE_NAMES.includes(c.name.trim())) dedicated = c;
      // Match the generator. A blank or null value never overwrites an earlier rule.
      for (const [name, value] of Object.entries(c.columns)) {
        if (value == null || value === '') continue;
        const previous = owners.get(name);
        if (previous) earlier.set(name, previous);
        owners.set(name, c);
      }
    } else if (c.area === 'postDefine') {
      const previous = defaults.get(c.row.existing);
      const hasChoice = (item: TweakComponent) => item.columns.Key != null && item.columns.Key !== '';
      if (!previous || hasChoice(c) || (change?.id === c.id && !hasChoice(previous))) defaults.set(c.row.existing, c);
    }
  }
  return { owners, defaults, earlier, dedicated };
}
