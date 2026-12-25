/**
 * "Add to your mod": the one chooser for everything a mod can hold. It leads with one search over what you can
 * create, the game's own items and the game rules, each result worded as what pressing it does; then the most used
 * starts, those that make something as buttons with a plus and those that lead to a page as places with an arrow; then everything you can create and everything you can change, grouped by the same purposes; then the
 * examples. A new project opens here, and so does the side list's Add button.
 */
import { WORDS } from '../../core/vocabulary';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { newUnique } from '../../core/factory';
import { EXAMPLE_PROJECTS, exampleParts } from '../../core/examples';
import { goalAnswers, type AnswerOpens, type GoalAnswer } from '../../core/goalAnswers';
import { ExampleCards, ExamplePicture } from './ExampleCards';
import { saveExamplePictures } from './examplePictures';
import { trackFile } from './exportsInFlight';
import { useSayIfGone } from './sayIfGone';
import { focusButtonOf, focusEditorHeading, formatCount } from './analysis';
import { ChangeGameItem } from './ChangeGameItem';
import { addStart } from './openStart';
import { requestMediaPurpose } from './MediaPage';
import {
  ADD_TO_MOD, START_FROM_EXAMPLE, byPurpose, CHANGE_AREAS, CREATE_CHOICES, createBasedOn, openItemChange, purposeOfArea, searchAdd, searchAddByWords, startFor,
  type CreateChoice, type Result,
} from './addChoices';
import { useShowGameNames } from './gameNames';
import { saveProblem } from './saveProblem';
import { useAppDispatch, useAppState } from './state';
import { ArrowWords, foldSearch } from './ui';
import { Terms, Words } from './terms';

/** How many search results show before "Show all". */
const FIRST_RESULTS = 12;

const lineOf = (goal: CreateChoice['goal']) => CREATE_CHOICES.find((c) => c.goal === goal)!.outcome;
/** The most used starts that make something: buttons, with the plus. */
const MOST_CREATED: { id: string; title: string; goal: CreateChoice['goal'] }[] = [
  { id: 'most-civilization', title: 'Create a civilization', goal: 'civilization' },
  { id: 'most-unit', title: 'Create a unit', goal: 'unit' },
  { id: 'most-building', title: 'Create a building', goal: 'building' },
];
/** The ones that lead to a page, where something is then chosen: a link with an arrow, not a button with a plus. Each id is its page. */
const MOST_OPENED: { id: string; title: string; line: string }[] = [
  { id: 'page:add:change', title: 'Change a game item', line: 'Make something the game already has stronger, cheaper or different.' },
  { id: 'page:rules', title: 'Change a game rule', line: 'Longer golden ages, cities further apart, faster growth.' },
  { id: 'page:media', title: 'Add files', line: 'A map, music or models of your own, in Maps and media.' },
];

/**
 * What a closed fold holds, in words under its title. The groups of the two long ones have the same names, so each says
 * kinds instead that tell it from the other (tests/look-of-screens.test.tsx holds them to the lists).
 */
function Holds({ words }: { words: string }) {
  return <span className="fc-muted fc-fold-holds">{words}</span>;
}
export const HOLDS_CREATE = 'Something new: a civilization, unit, wonder, technology, city-state, religion or victory.';
export const HOLDS_CHANGE = 'What the game already has: its leaders, terrains, natural wonders, roads, map sizes or keyboard controls.';

/** Create one new item of a kind (a click on one of its buttons; a double click adds one, not two). */
function useCreate() {
  const dispatch = useAppDispatch();
  const creating = useRef(false);
  return (choice: CreateChoice) => {
    if (creating.current) return;
    creating.current = true;
    addStart(dispatch, startFor(choice));
  };
}

function CreateList({ create }: { create: (choice: CreateChoice) => void }) {
  const groups = byPurpose(CREATE_CHOICES, (c) => c.purpose);
  const main = groups.filter((g) => g.purpose !== 'Advanced');
  const advanced = groups.find((g) => g.purpose === 'Advanced');
  const goal = (choice: CreateChoice) => (
    <div className="fc-goal" key={choice.goal}>
      <button type="button" className="rj-add" data-create={choice.goal} aria-describedby={'about-' + choice.goal}
        onClick={() => create(choice)}>{choice.title}</button>
      <span className="fc-muted" id={'about-' + choice.goal}><Terms>{choice.outcome}</Terms></span>
    </div>
  );
  return <>
    <nav className="fc-contents" aria-label="Jump to a group">
      {main.map(({ purpose }) => {
        const id = 'create-' + foldSearch(purpose);
        return <a key={id} href={'#' + id} onClick={(event) => {
          event.preventDefault();
          const target = document.getElementById(id);
          target?.focus();
          target?.scrollIntoView?.({ block: 'start' });
        }}>{purpose}</a>;
      })}
    </nav>
    <div className="fc-goals">
      {main.map(({ purpose, items }) => (
        <section key={purpose} aria-labelledby={'create-' + foldSearch(purpose)}>
          <h3 id={'create-' + foldSearch(purpose)} tabIndex={-1}>{purpose}</h3>
          {items.map(goal)}
        </section>
      ))}
    </div>
    {advanced && <details className="rj-disclosure">
      <summary>Advanced ({formatCount(advanced.items.length)})</summary>
      <div className="rj-body fc-goals">{advanced.items.map(goal)}</div>
    </details>}
  </>;
}

function ChangeList({ open }: { open: (selection: string) => void }) {
  const groups = byPurpose(CHANGE_AREAS, (a) => purposeOfArea(a.target));
  const kind = (area: (typeof CHANGE_AREAS)[number]) => (
    <button key={area.target} type="button" className="rj-place rj-slim fc-place" data-change={area.target} onClick={() => open('page:add:change:' + area.target)}>
      {/* Its fold says “Advanced” for all of them. */}
      {area.areaLabel.replace(/, advanced$/, '')}
      <span className="rj-icon rj-i-right" aria-hidden="true" />
    </button>
  );
  const advanced = groups.find((g) => g.purpose === 'Advanced');
  return <>
    <p className="fc-note"><Terms>Choose a kind, then the item.</Terms></p>
    <div className="fc-goals">
      {groups.filter((g) => g.purpose !== 'Advanced').map(({ purpose, items }) => (
        <section key={purpose} aria-label={purpose}>
          <h3>{purpose}</h3>
          <div>{items.map(kind)}</div>
        </section>
      ))}
    </div>
    {advanced && <details className="rj-disclosure">
      <summary>Advanced ({formatCount(advanced.items.length)})</summary>
      <div className="rj-body">{advanced.items.map(kind)}</div>
    </details>}
  </>;
}

/** Adds a finished example's parts to the project, with their pictures. */
function useAddExample() {
  const { state, dispatch } = useAppState();
  const [adding, setAdding] = useState(false);
  const sayIfGone = useSayIfGone();
  const [error, setError] = useState('');
  const add = async (slug: string): Promise<string | void> => {
    const parts = exampleParts(slug);
    if (!parts || !state.projectDir || adding) return;
    setAdding(true);
    setError('');
    try {
      const saved = await saveExamplePictures(state.projectDir, slug, parts);
      flushSync(() => dispatch({ type: 'addExample', parts, saved, session: state.session }));
      focusEditorHeading();
    } catch (err) {
      const words = saveProblem(err, 'Check that you can write to the project folder, then try again.');
      setError(words);
      setAdding(false);
      sayIfGone(`The example could not be added. ${words}`);
      return `The example could not be added. ${words}`;
    }
  };
  return { add, adding, failed: error && <p className="rj-notice rj-bad" role="alert">The example could not be added. {error}</p> };
}

function Examples({ add, adding }: Pick<ReturnType<typeof useAddExample>, 'add' | 'adding'>) {
  return <>
    <p className="fc-note"><Terms>Adds the parts of a finished example to your mod, to look at and change as you like.</Terms></p>
    <ExampleCards button="Add it to your mod" disabled={adding} onPick={(ex) => trackFile(add(ex.slug))} />
  </>;
}

/** Whether pressing a result makes something new in the mod, or opens what is there to choose or change. */
function makes({ act }: Result): boolean {
  return 'create' in act || 'unique' in act || 'example' in act || 'recording' in act || ('item' in act && !!act.basedOn);
}

function Results({ results, act }: { results: Result[]; act: (result: Result) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? results : results.slice(0, FIRST_RESULTS);
  return <section aria-labelledby="add-results-head">
    <h2 id="add-results-head">{results.length > shown.length
      ? `First ${formatCount(shown.length)} of ${formatCount(results.length)} results` : `${formatCount(results.length)} ${results.length === 1 ? 'result' : 'results'}`}</h2>
    <ul className="fc-add-results">
      {shown.map((result) => (
        <li key={result.key} className="fc-goal">
          <button type="button" className={makes(result) ? 'rj-add' : 'rj-place rj-slim fc-place'} onClick={() => act(result)}
            aria-describedby={result.note ? 'note-' + result.key : undefined}>
            <span className={'example' in result.act ? 'fc-result-example' : undefined}>
              {'example' in result.act && <ExamplePicture slug={result.act.example} className="fc-in-result" />}
              <span><ArrowWords text={result.words} heard="then" /></span>
            </span>
            {!makes(result) && <span className="rj-icon rj-i-right" aria-hidden="true" />}
          </button>
          {result.note && <span className="fc-muted" id={'note-' + result.key}><Terms>{result.note}</Terms></span>}
        </li>
      ))}
    </ul>
    {shown.length < results.length && <button type="button" className="rj-btn rj-quiet" onClick={(e) => { focusButtonOf(e.currentTarget.previousElementSibling, shown.length); setAll(true); }}>
      Show all {formatCount(results.length)} results
    </button>}
  </section>;
}

/** What 5CAM says to a goal it or the game cannot do, or that is met on another page, with the closest thing it can. */
function Answers({ answers, open }: { answers: GoalAnswer[]; open: (opens: AnswerOpens) => void }) {
  return <>
    {answers.map(({ id, says, closest }) => (
      <div key={id} className="rj-note" role="note" data-answer={id}>
        <p id={'answer-' + id}><Words text={says} /></p>
        {closest && <button type="button" className="rj-btn rj-secondary" aria-describedby={'answer-' + id}
          onClick={() => open(closest.opens)}>{closest.words}</button>}
      </div>
    ))}
  </>;
}

function Chooser({ step }: { step: string }) {
  const { state, dispatch } = useAppState();
  const project = state.project!;
  const gameNames = useShowGameNames();
  const create = useCreate();
  const example = useAddExample();
  const [query, setQuery] = useState('');
  const searchId = useId();
  const input = useRef<HTMLInputElement>(null);
  const exact = useMemo(() => searchAdd(query, project.components, gameNames), [query, project.components, gameNames]);
  const answers = useMemo(() => goalAnswers(query), [query]);
  // A sentence ("make units stronger") finds nothing as it is: then what holds the most of its words, said to be that.
  const near = useMemo(() => (exact.length || answers.length ? [] : searchAddByWords(query, project.components, gameNames)), [exact, answers, query, project.components, gameNames]);
  const results = exact.length ? exact : near;
  const searching = foldSearch(query).length >= 2;
  const open = (selection: string) => {
    dispatch({ type: 'select', selection });
    if (!selection.startsWith('page:add')) focusEditorHeading();
  };
  const act = (result: Result) => {
    const what = result.act;
    if ('create' in what) create(what.create);
    else if ('unique' in what) {
      const { kind, civilization } = what.unique;
      addStart(dispatch, { id: 'unique:' + kind, title: result.words, kind, field: kind === 'unit' ? 'row' : 'name', preset: () => [newUnique(kind, civilization)] });
    }
    else if ('change' in what) open('page:add:change:' + what.change.target);
    else if ('rule' in what) open('page:rules:' + what.rule);
    else if ('example' in what) trackFile(example.add(what.example));
    else if ('media' in what) {
      requestMediaPurpose(what.media);
      open('page:media');
    } else if ('recording' in what) {
      // The item as its own start makes it (a civilization with its leader and ability), opened at the recording.
      const { kind, field, title } = what.recording;
      const choice = CREATE_CHOICES.find((c) => c.goal === kind);
      addStart(dispatch, { ...(choice ? startFor(choice) : { id: kind, title, kind }), field });
    }
    else {
      focusEditorHeading();
      if (what.basedOn) createBasedOn(dispatch, what.basedOn, what.item.value);
      else openItemChange(dispatch, project.components, what.item.area.target, what.item.value, state.toolOrigin);
    }
  };
  const openAnswer = (opens: AnswerOpens) => {
    if ('create' in opens) {
      const choice = CREATE_CHOICES.find((c) => c.goal === opens.create);
      if (choice) create(choice);
    } else if ('change' in opens) open('page:add:change:' + opens.change);
    else if ('item' in opens) {
      focusEditorHeading();
      openItemChange(dispatch, project.components, opens.item[0], opens.item[1], state.toolOrigin);
    } else if ('rule' in opens) open('page:rules:' + opens.rule);
    else if ('media' in opens) {
      requestMediaPurpose(opens.media);
      open('page:media');
    } else open(opens.page);
  };
  // A project with nothing in it yet, and still the name it was created with: offer its details first.
  const fresh = project.components.length === 0 && !project.pack?.files.length;
  return (
    <div className="editor rj-form fc-start">
      <h1 id="editor-heading" tabIndex={-1}>{ADD_TO_MOD}</h1>
      <div className="fc-add-search">
        <label htmlFor={searchId}>Search for anything to create or change</label>
        <input id={searchId} ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="For example, Swordsman, golden age or civilization" />
        <span className="rj-visually-hidden" role="status">
          {searching ? [...answers.map((a) => a.says), ...(near.length ? ['No exact match. The closest:'] : []), results.length ? `${formatCount(results.length)} ${results.length === 1 ? 'result' : 'results'}.` : answers.length ? '' : WORDS.noMatch(query)].join(' ').trim() : ''}
        </span>
      </div>
      {searching ? <>
        {example.failed}
        <Answers answers={answers} open={openAnswer} />
        {near.length > 0 && <p className="rj-note"><Terms>Nothing is called “{query.trim()}”. These come closest.</Terms></p>}
        {results.length ? <Results key={query} results={results} act={act} /> : answers.length === 0 && (
          <p className="rj-empty rj-inline">{WORDS.noMatch(query)} Try one word, such as a unit’s name, or clear the search to see everything.</p>
        )}
        <button type="button" className="rj-text-btn" onClick={() => {
          setQuery('');
          input.current?.focus();
        }}>Clear the search</button>
      </> : <>
        <section aria-labelledby="most-used-head">
          <h2 id="most-used-head">To start with</h2>
          <div className="fc-tasks">
            {MOST_CREATED.map(({ id, title, goal }) => (
              <div className="fc-goal" key={id}>
                <button type="button" id={id} className="rj-add" aria-describedby={'about-' + id}
                  onClick={() => create(CREATE_CHOICES.find((c) => c.goal === goal)!)}>{title}</button>
                <span className="fc-muted" id={'about-' + id}><Terms>{lineOf(goal)}</Terms></span>
              </div>
            ))}
          </div>
          <div className="rj-places" role="group" aria-label="Change the game, or add files">
            {MOST_OPENED.map(({ id, title, line }) => (
              <button type="button" id={id} className="rj-place" key={id} aria-label={title} aria-describedby={'about-' + id} onClick={() => open(id)}>
                {title}<small id={'about-' + id}>{line}</small><span className="rj-icon rj-i-right" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
        <details className="rj-disclosure" id="page:add:create" open={step === 'create' || undefined}>
          <summary>Everything you can create <span className="rj-count">{formatCount(CREATE_CHOICES.length)}</span><Holds words={HOLDS_CREATE} /></summary>
          <div className="rj-body"><CreateList create={create} /></div>
        </details>
        <details className="rj-disclosure" id="page:add:changes" open={step === 'changes' || undefined}>
          <summary>Everything you can change <span className="rj-count">{formatCount(CHANGE_AREAS.length)}</span><Holds words={HOLDS_CHANGE} /></summary>
          <div className="rj-body"><ChangeList open={open} /></div>
        </details>
        <details className="rj-disclosure" id="page:add:examples" open={step === 'examples' || undefined}>
          <summary>{START_FROM_EXAMPLE} <span className="rj-count">{formatCount(EXAMPLE_PROJECTS.length)}</span><Holds words={EXAMPLE_PROJECTS.map((ex) => ex.title).join(' · ')} /></summary>
          <div className="rj-body"><Examples {...example} />{example.failed}</div>
        </details>
        {fresh && <p className="fc-note">
          <Terms>Or <button type="button" className="rj-text-btn" onClick={() => open('properties')}>fill in the mod’s name and details first</button>.</Terms>
        </p>}
      </>}
    </div>
  );
}

/** The chooser, or one of its steps (changing a game item). */
export function StartPanel({ step }: { step: string }) {
  const { state, dispatch } = useAppState();
  const backTo = useRef(state.returnTask ?? '');
  // Focus before paint so a deferred heading focus cannot steal the first field.
  useLayoutEffect(() => {
    const back = backTo.current;
    const target = (back && (back.startsWith('[') ? document.querySelector<HTMLElement>(back) : document.getElementById(back)))
      || document.getElementById('editor-heading');
    const disclosure = target?.closest('details');
    if (disclosure) disclosure.open = true;
    backTo.current = '';
    target?.focus();
  }, [step]);
  const [first, ...rest] = step.split(':');
  if (first === 'change') return (
    <>
      <button type="button" className="rj-btn rj-quiet rj-small fc-back-tasks" onClick={() => {
        backTo.current = rest[0] ? `[data-change="${rest[0]}"]` : 'page:add:change';
        dispatch({ type: 'select', selection: rest[0] ? 'page:add:changes' : 'page:add' });
      }}>Back to {ADD_TO_MOD}</button>
      <ChangeGameItem area={rest[0]} />
    </>
  );
  return <Chooser key={state.session} step={step} />;
}
