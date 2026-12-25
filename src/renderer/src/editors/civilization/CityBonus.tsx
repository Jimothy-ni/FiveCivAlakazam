/**
 * A new civilization's city bonus: the building every city gets free (Traits.FreeBuilding, the carrier of the
 * per-resident and per-technology yields, core/gameplay.ts). One button makes one (core/factory.ts
 * `newFreeBonusBuilding`) and opens it; its effects, placement, upkeep and problems are then the building's own, said
 * by its editor, its validation and "What this mod does" as for any building. Which building it is (and the one for
 * captured cities) are the ability's own boxes.
 */
import type { CivilizationComponent, LinkedEdit } from '../../../../core/types';
import { focusEditorHeading, useAnalysis } from '../../analysis';
import { useAppState } from '../../state';
import { useBonusBuilding } from './bonusBuilding';
import { Terms } from '../../terms';

interface Props {
  component: CivilizationComponent;
  setTrait: (patch: Partial<LinkedEdit>) => void;
}

const WORDS = {
  none: 'Every city can get a bonus building of this mod that nobody can build: give it yields, happiness or anything a building gives.',
  create: 'Give every city a bonus building',
  open: 'Open',
  other: 'Every city gets a game building free. Its effects are the game’s.',
};

export function CityBonus({ component, setTrait }: Props) {
  const { state, dispatch } = useAppState();
  const explain = useAnalysis().analysis?.generated?.explain;
  const { carrier, open } = useBonusBuilding(state.project!, component, setTrait);
  if (carrier.kind === 'other') return <p className="rj-note"><Terms>{WORDS.other}</Terms></p>;
  if (carrier.kind === 'own') {
    const b = carrier.building;
    // What the building gives, in the preview's own words (its explanation, the same lines as "What this mod does").
    const lines = (explain ?? []).filter((e) => e.componentId === b.id).flatMap((e) => e.details);
    return (
      <div className="rj-note" role="status">
        <p>
          Every city gets {b.name} free.{' '}
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => { dispatch({ type: 'select', selection: b.id }); focusEditorHeading(); }}>
            {WORDS.open} {b.name}
          </button>
        </p>
        {lines.length > 0 && (
          <ul>
            {lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <p className="rj-note">
      <Terms>{WORDS.none}{' '}
      <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => open('Building_YieldChanges')}>
        {WORDS.create}
      </button></Terms>
    </p>
  );
}
