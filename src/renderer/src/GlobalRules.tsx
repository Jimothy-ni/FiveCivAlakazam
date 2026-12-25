/** The same authoring path from a project's sidebar, related topics, table links and a rules change's own page. */
import { useMemo } from 'react';
import { RULE_WORDS } from '../../core/schema/defineWords';
import { dormantRuleNote } from '../../core/dormantRules';
import { newTweak } from '../../core/factory';
import { joinHints } from '../../core/hintParts';
import { normalizeTypePrefix } from '../../core/ids';
import { isTweak, type TweakComponent } from '../../core/types';
import { autoTweakName } from '../../core/schema/tweaks';
import { postDefineChoices, postDefineRowWords } from '../../core/schema/postDefines';
import { addedByMod, ruleGameValue, ruleHint, ruleRange, ruleReadsWholeNumbers, ruleRefusal, ruleTitle, type BrowseRule } from '../../core/schema/ruleTopics';
import { WORDS } from '../../core/vocabulary';
import { Field, NumberInput, TextInput } from './ui';
import { ruleOwners } from './ruleOwners';
import { useAppState } from './state';
import { quotedName } from '../../core/format';

type Value = string | number | null;

export function useRuleEdits(change?: TweakComponent, focused?: { name: string; id: string }) {
  const { state, dispatch } = useAppState();
  const rules = state.project?.components.filter(isTweak) ?? [];
  const { owners, earlier, defaults, dedicated } = ruleOwners(rules, change);
  // A blank is saved immediately, but retyping before blur still edits the same change.
  if (focused) {
    const owner = rules.find(c => c.id === focused.id && c.area === 'defines');
    if (owner) {
      const inherited = owners.get(focused.name);
      if (inherited && inherited !== owner) earlier.set(focused.name, inherited);
      owners.set(focused.name, owner);
    }
  }
  function write(existing: TweakComponent | undefined, area: 'defines' | 'postDefine', name: string, value: Value) {
    const columns = { ...existing?.columns };
    const key = area === 'defines' ? name : 'Key';
    if (value === '' || value === null) delete columns[key];
    else columns[key] = value;
    if (existing) {
      dispatch({ type: 'updateComponent', id: existing.id, patch: { columns } });
    } else if (Object.keys(columns).length) {
      const row = { existing: area === 'defines' ? '' : name };
      dispatch({
        type: 'addComponent', keepSelection: true,
        component: { ...newTweak(autoTweakName(area, row.existing)), area, row, columns },
      });
    }
  }
  return {
    owners, earlier, defaults, dedicated,
    set: (name: string, value: Value) => write(owners.get(name) ?? (change?.area === 'defines' ? change : dedicated), 'defines', name, value),
    setDefault: (name: string, value: string) => write(defaults.get(name), 'postDefine', name, value),
    /** Puts a cleared value back in the change it was in. */
    putBack: (id: string, name: string, value: Value) => write(rules.find((c) => c.id === id) ?? dedicated, 'defines', name, value),
    removeHere: (name: string) => write(change, 'defines', name, null),
  };
}

/** Resolve choices through the same hook as a change's Key field, including this mod's own rows. */
export function useDefaultChoices(rule: string, base: string | undefined) {
  const { project } = useAppState().state;
  return useMemo(() => {
    const prefix = normalizeTypePrefix(project?.properties.typePrefix);
    const choices = postDefineChoices(rule, project ?? undefined, prefix);
    const game = choices.filter((c) => !c.own);
    const own = choices.filter((c) => c.own);
    const kept = base ? postDefineRowWords(rule, base, project ?? undefined, prefix) : undefined;
    return {
      groups: [{ label: 'In the game', options: game }, ...(own.length ? [{ label: 'This mod', options: own }] : [])],
      allowEmpty: WORDS.keep(kept ?? 'the game’s'),
    };
  }, [rule, base, project]);
}

interface RuleBoxProps {
  rule: BrowseRule;
  owner: TweakComponent | undefined;
  onChange: (name: string, value: Value) => void;
  currentId?: string | undefined;
  earlier?: TweakComponent | undefined;
}

export function RuleBox({ rule, owner, onChange, currentId, earlier }: RuleBoxProps) {
  const { name, common } = rule;
  const scale = common?.scale ?? 1;
  const numeric = Number.isFinite(Number(rule.value));
  const components = useAppState().state.project?.components;
  // A limit that is the game's number of technologies or resources grows with this mod's own.
  const range = ruleRange(name, addedByMod(components ?? []));
  const game = ruleGameValue(rule);
  const current = owner?.columns[name];
  const notice = owner && owner.id !== currentId ? `Editing this value updates ${quotedName(owner.name)}.` : '';
  const previous = earlier?.columns[name];
  const kept = earlier && numeric && Number.isFinite(Number(previous)) ? Number(previous) / scale : earlier ? String(previous) : game;
  const source = earlier ? `Clearing restores ${kept} from ${quotedName(earlier.name)}.` : '';
  // The rule's own words in full (ruleTopics.ts ruleHint), then what this box adds: whose change it edits, and why.
  // A dormant rule (dormantRules.ts) says softly that it waits for a row this mod does not have yet; no title tag.
  const project = useAppState().state.project ?? undefined;
  const dormant = useMemo(() => dormantRuleNote(name, project), [name, project]);
  // A number the game takes but nobody means (below 0 tiles): saved, and said here as in the list of problems.
  const unwise = numeric && current != null && current !== '' ? ruleRefusal(name, Number(current), addedByMod(components ?? [])) : undefined;
  // The empty box shows the game's value ("Keep (25)"), so the hint says it only while the box shows another.
  const empty = current == null || current === '';
  const hint = joinHints(ruleHint(rule, { game: !empty || kept !== game, note: dormant }), notice, source, `(Modders: ${name}${RULE_WORDS[name]?.nameNote ? `: ${RULE_WORDS[name].nameNote}` : ''})`);
  return (
    <Field label={ruleTitle(rule)} fieldKey={name} hint={hint}>
      {numeric ? (
        <NumberInput allowEmpty integer={common ? !common.fraction : ruleReadsWholeNumbers(name)}
          min={range.min === undefined ? undefined : range.min / scale} max={range.max === undefined ? undefined : range.max / scale}
          value={current == null || current === '' || typeof current === 'boolean' || !Number.isFinite(Number(current)) ? null : Number(current) / scale}
          placeholder={WORDS.keep(kept)} onChange={(v) => onChange(name, v == null ? null : v * scale)} />
      ) : <TextInput value={String(current ?? '')} placeholder={WORDS.keep(kept)} onChange={(v) => onChange(name, v)} />}
      {unwise?.soft && <span className="rj-error" data-unwise>It {unwise.why}.</span>}
    </Field>
  );
}
