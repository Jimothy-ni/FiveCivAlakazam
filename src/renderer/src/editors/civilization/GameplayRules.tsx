/**
 * A civilization's effects during play (core/gameplay.ts: "Tables first, Lua last"), one fold at the end of a new
 * civilization's Unique ability tab, and on Basics of a change to a game civilization.
 *
 * - First, the effects the game's own tables give: each a button that sets the item's own fields (the ability's lists,
 *   or the building every city gets free) and goes to them. Nothing of its own is stored.
 * - Then the effects that run as a script: each drawn from its inputs' data (RULE_INPUTS), in the one word source's
 *   words (ruleWords.ts), with Remove struck through and Undo as a list's rows have; one "Add effect", the only
 *   primary button here.
 */
import { useEffect, useState } from 'react';
import {
  describeRule,
  gameAbilityOf,
  inputField,
  inputShown,
  inputValue,
  inputWords,
  isKeptKind,
  newRule,
  RULE_INPUTS,
  ruleLabel,
  ruleTargets,
  SCRIPT_KINDS,
  TABLE_FORMS,
  tableFormWords,
  withInput,
  type GameplayRule,
  type RuleInput,
  type ScriptKind,
} from '../../../../core/gameplay';
import { newFreeBonusBuilding, newPromotion, newTweak } from '../../../../core/factory';
import { componentTypeName } from '../../../../core/ids';
import { autoTweakName, tweakRowLabel } from '../../../../core/schema/tweaks';
import { DB_UNIT_COMBATS } from '../../../../core/schema/civ5db.generated';
import { EFFECT_UI_WORDS, SCRIPT_WORDS } from '../../../../core/schema/ruleWords';
import { isTweak, type ModComponent, type ModProject, type TweakComponent } from '../../../../core/types';
import { focusEditorHeading } from '../../analysis';
import { useAppState, withUniqueNames } from '../../state';
import { Checkbox, Field, Hint, LazyDisclosure, NumberInput, Select } from '../../ui';
import { useGoToField, useTypePrefix } from '../shared';
import { useKept } from '../shared/choiceUndo';
import { useBonusBuilding } from './bonusBuilding';
import { traitUpdater, type CivTabProps } from './common';
import { Terms } from '../../terms';

const EFFECTS_UNDO = Symbol('effects removed');

type RuleProps = CivTabProps | { component: TweakComponent; update: (patch: Partial<TweakComponent>) => void };

const kinds = SCRIPT_KINDS.map((value) => ({ value, label: ruleLabel(value) }));

/** The item numbered as adding it would, so a link made with it names what it ends up as. */
function numbered<T extends ModComponent>(project: ModProject, item: T): T {
  return withUniqueNames(project.components, [item])[0] as T;
}

export function GameplayRules(props: RuleProps) {
  const { component } = props;
  const rules = component.ext.gameplayRules ?? [];
  const count = rules.length;
  return (
    <div data-fields="ext.gameplayRules">
      <LazyDisclosure summary={SCRIPT_WORDS.fold} rememberKey="civilization:effects" count={count} defaultOpen={count > 0}>
        {() => <Effects {...props} />}
      </LazyDisclosure>
    </div>
  );
}

function Effects(props: RuleProps) {
  const { component } = props;
  const { state } = useAppState();
  const project = state.project!;
  const [kind, choose] = useState<ScriptKind>('policy');
  // Removed effects, struck through where they were, each with Undo.
  const [gone, setGone] = useKept<{ rule: GameplayRule; at: number }[]>(EFFECTS_UNDO, []);
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!focus) return;
    document.querySelector<HTMLButtonElement>(`[data-effect-button="${focus}"]`)?.focus();
    setFocus(null);
  }, [focus]);
  const rules = component.ext.gameplayRules ?? [];
  function save(next: GameplayRule[]) {
    const ext = { ...component.ext };
    if (next.length) ext.gameplayRules = next;
    else delete ext.gameplayRules;
    if ('ability' in ext) (props as CivTabProps).update({ ext });
    else (props.update as (patch: Partial<TweakComponent>) => void)({ ext });
  }
  const shown: { rule: GameplayRule; removed: boolean }[] = rules.map((rule) => ({ rule, removed: false }));
  for (const g of [...gone].sort((a, b) => a.at - b.at)) shown.splice(Math.min(g.at, shown.length), 0, { rule: g.rule, removed: true });
  function remove(rule: GameplayRule) {
    setGone((all) => [...all, { rule, at: shown.findIndex((s) => s.rule.id === rule.id) }]);
    save(rules.filter((r) => r.id !== rule.id));
    setFocus(rule.id);
  }
  function undo(rule: GameplayRule) {
    const at = shown.findIndex((s) => s.rule.id === rule.id);
    const before = shown.slice(0, at).filter((s) => !s.removed).length;
    setGone((all) => all.filter((g) => g.rule.id !== rule.id));
    save([...rules.slice(0, before), rule, ...rules.slice(before)]);
    setFocus(rule.id);
  }
  const owner = isTweak(component) ? tweakRowLabel('civilization', component.row.existing) : component.name || 'this civilization';
  return (
    // The fold's own summary names it: the part holding its controls carries its key, for "Go to".
    <div className="rj-form" data-field="ext.gameplayRules">
      <p className="rj-note"><Terms>{EFFECT_UI_WORDS.intro}</Terms></p>
      <h3>{EFFECT_UI_WORDS.tables}</h3>
      {isTweak(component) ? <GameAbilityForms component={component} /> : <TableForms {...(props as CivTabProps)} />}
      <h3>{EFFECT_UI_WORDS.scripts}</h3>
      <p className="rj-note">
        <Terms>{SCRIPT_WORDS.runs} {SCRIPT_WORDS.multiplayer}</Terms>
      </p>
      {shown.length === 0 && <p className="rj-note"><Terms>{EFFECT_UI_WORDS.none}</Terms></p>}
      {shown.map(({ rule, removed }, index) => {
        const label = ruleLabel(rule.kind);
        const button = (
          <button
            type="button"
            className="rj-btn rj-secondary rj-small"
            data-effect-button={rule.id}
            aria-label={removed ? `Undo removing the effect “${label}” for ${owner}` : `Remove the effect “${label}” for ${owner}`}
            onClick={() => (removed ? undo(rule) : remove(rule))}
          >
            {removed ? 'Undo' : 'Remove'}
          </button>
        );
        if (removed)
          return (
            <div key={rule.id} className="fc-game-rows rj-rows"><div className="rj-row">
              <span className="rj-grow"><s>{label}</s></span> <span className="rj-row-actions">{button}</span>
            </div></div>
          );
        const change = (next: GameplayRule) => save(rules.map((r) => (r.id === rule.id ? next : r)));
        return (
          <fieldset className="fc-fold" key={rule.id}>
            <legend>
              {index + 1}. {label}
            </legend>
            <p className="rj-note" aria-live="polite">
              {describeRule(project, rule)}
            </p>
            {isKeptKind(rule.kind) ? (
              <p role="note">{EFFECT_UI_WORDS.kept}: see the problem above for how to use the game’s table instead.</p>
            ) : (
              <RuleInputs project={project} rule={rule} kind={rule.kind as ScriptKind} change={change} owner={component} />
            )}
            <div className="field-row">{button}</div>
          </fieldset>
        );
      })}
      <div className="fc-field-and-button">
        <Field label={EFFECT_UI_WORDS.add}>
          <Select value={kind} onChange={(value) => choose(value as ScriptKind)} options={kinds} />
        </Field>
        <button type="button" className="rj-btn rj-primary" onClick={() => save([...rules, newRule(kind)])}>
          {EFFECT_UI_WORDS.addButton}
        </button>
      </div>
    </div>
  );
}

/** One script effect's inputs, drawn from their data. */
function RuleInputs({ project, rule, kind, change, owner }: { project: ModProject; rule: GameplayRule; kind: ScriptKind; change: (r: GameplayRule) => void; owner: ModComponent }) {
  const { dispatch } = useAppState();
  const start = newRule(kind);
  const set = (input: RuleInput, value: unknown) => change(withInput(rule, input, value));
  function create(input: RuleInput, training: boolean) {
    const t = newFreeBonusBuilding(
      `${owner.name || 'City'} Bonus`,
      training
        ? { Building_DomainFreeExperiences: { added: ['DOMAIN_LAND', 'DOMAIN_SEA', 'DOMAIN_AIR'].map((DomainType) => ({ DomainType, Experience: 15 })) } }
        : { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 1 }] } }
    );
    dispatch({ type: 'addComponent', component: t, keepSelection: true });
    set(input, t.id);
  }
  return (
    <div className="field-row rj-form-grid rj-auto">
      {RULE_INPUTS[kind]
        .filter((input) => inputShown(rule, input, start))
        .map((input) => {
          const { label, hint } = inputWords(kind, input.key);
          const key = inputField(kind, input.key);
          const value = inputValue(rule as never, input);
          switch (input.kind) {
            case 'number': {
              const max = typeof input.max === 'function' ? input.max(rule as never) : input.max;
              return (
                <Field key={key} label={label} hint={hint} fieldKey={key}>
                  <NumberInput integer min={input.min} max={max} value={typeof value === 'number' ? value : null} onChange={(n) => n !== null && set(input, n)} />
                </Field>
              );
            }
            case 'flag':
              return (
                <div key={key} data-field={key}>
                  <Checkbox label={label} checked={value === true} onChange={(on) => set(input, on)} />
                  <div><Hint text={hint} of={label} /></div>
                </div>
              );
            case 'choice':
              return (
                <Field key={key} label={label} hint={hint} fieldKey={key}>
                  <Select value={String(value ?? '')} options={input.options!(project, rule as never)} onChange={(v) => set(input, v)} />
                </Field>
              );
            case 'target':
              return (
                <div key={key} style={{ gridColumn: '1 / -1' }}>
                  <Field label={label} hint={hint} fieldKey={key}>
                    <Select
                      value={String(value ?? '')}
                      options={ruleTargets(project, kind).map((t) => ({ value: t.id, label: t.name }))}
                      onChange={(v) => set(input, v)}
                      allowEmpty="Choose a bonus building"
                    />
                  </Field>
                  <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => create(input, false)}>
                    {EFFECT_UI_WORDS.createBuilding}
                  </button>{' '}
                  {kind === 'timedCapture' && (
                    <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => create(input, true)}>
                      {EFFECT_UI_WORDS.createTraining}
                    </button>
                  )}
                </div>
              );
            case 'pick': {
              const picked = Array.isArray(value) ? (value as string[]) : [];
              const options = input.options!(project, rule as never);
              return (
                <div key={key} style={{ gridColumn: '1 / -1' }}>
                  <Field compound label={`${label} (${picked.length})`} hint={hint} fieldKey={key}>
                    <details className="rj-disclosure">
                      <summary>{label}</summary>
                      <div className="rj-form-grid rj-auto">
                        {options.map((o) => (
                          <Checkbox
                            key={o.value}
                            label={o.label}
                            checked={picked.includes(o.value)}
                            onChange={(on) => set(input, on ? [...picked, o.value] : picked.filter((x) => x !== o.value))}
                          />
                        ))}
                      </div>
                    </details>
                  </Field>
                </div>
              );
            }
          }
        })}
    </div>
  );
}

/** The same effects for a change to a game civilization: said, with the change to its ability that holds them. */
function GameAbilityForms({ component }: { component: TweakComponent }) {
  const { state, dispatch } = useAppState();
  const project = state.project!;
  // A game civilization's ability is a game row of its own: its table forms are a change to it.
  const trait = gameAbilityOf(component.row.existing);
  if (!trait) return null;
  const existing = project.components.find((c) => isTweak(c) && c.area === 'trait' && c.row.existing === trait);
  return (
    <>
      <ul>
        {TABLE_FORMS.map((f) => (
          <li key={f.id}>
            <strong>{tableFormWords(f.id).label}.</strong> {tableFormWords(f.id).hint} {tableFormWords(f.id).differs}
          </li>
        ))}
      </ul>
      <p className="rj-note"><Terms>{EFFECT_UI_WORDS.gameAbility}</Terms></p>
      <button
        type="button"
        className="rj-btn rj-secondary"
        onClick={() => {
          dispatch(existing
            ? { type: 'select', selection: existing.id }
            : { type: 'addComponent', component: { ...newTweak(autoTweakName('trait', trait)), area: 'trait', row: { existing: trait } } });
          focusEditorHeading();
        }}
      >
        {EFFECT_UI_WORDS.openAbility} ({tweakRowLabel('trait', trait)})
      </button>
    </>
  );
}

/** The effects the game's own tables give a new civilization: each sets the item's own fields and goes to them. */
function TableForms(props: CivTabProps) {
  const { component: civ, update } = props;
  const { state, dispatch } = useAppState();
  const project = state.project!;
  const prefix = useTypePrefix();
  const goTo = useGoToField();
  const { carrier, open: onCarrier } = useBonusBuilding(project, civ, traitUpdater(props));
  function friendlyLand() {
    const rows = civ.lists?.Trait_FreePromotionUnitCombats?.added ?? [];
    const own = project.components.find((c) => c.area === 'promotion' && 'new' in c.row && Number(c.columns.FriendlyLandsModifier) > 0 && rows.some((r) => r.PromotionType === componentTypeName('promotion', c, prefix)));
    if (!own) {
      const p = numbered(project, newPromotion(`${civ.name || 'Home'} Guard`));
      p.columns = { FriendlyLandsModifier: 10, CannotBeChosen: true };
      const type = componentTypeName('promotion', p, prefix);
      dispatch({ type: 'addComponent', component: p, keepSelection: true });
      const added = [...rows, ...DB_UNIT_COMBATS.map((u) => ({ PromotionType: type, UnitCombatType: u.type }))];
      update({ lists: { ...civ.lists, Trait_FreePromotionUnitCombats: { ...civ.lists?.Trait_FreePromotionUnitCombats, added } } });
    }
    goTo('Trait_FreePromotionUnitCombats');
  }
  return (
    <>
      {/* Said once for the two forms whose yields the free building holds. */}
      <p className="rj-note"><Terms>{carrier.kind === 'other' ? EFFECT_UI_WORDS.carrierOther : EFFECT_UI_WORDS.carrier}</Terms></p>
      {carrier.kind === 'own' && carrier.shared && <p className="rj-note"><Terms>{EFFECT_UI_WORDS.carrierShared(carrier.building.name.trim() || 'this building')}</Terms></p>}
      <ul>
        {TABLE_FORMS.map((f) => {
          const words = tableFormWords(f.id);
          const blocked = f.where.on === 'carrier' && carrier.kind === 'other';
          const act = () => (f.id === 'friendlyLand' ? friendlyLand() : f.where.on === 'carrier' ? onCarrier(f.where.field) : goTo(f.where.field));
          return (
            <li key={f.id}>
              <button type="button" className="rj-btn rj-secondary rj-small" disabled={blocked} onClick={act}>
                {words.label}
              </button>{' '}
              {words.hint}
              <br />
              <span className="rj-note"><Terms>{words.differs}</Terms></span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
