/**
 * A civilization's Basics hooks (its layout is data, src/core/schema/editorLayout.ts): its leader's name, "Looks
 * like", its city look, its colours, its leader scene, the other columns of its row, and a way to name its capital.
 * Its own name, texts and pictures are the shell's shared boxes.
 */

import { UndoNote, useReplaced } from '../shared/choiceUndo';
import { BASE_CIVILIZATIONS, CITY_LOOK_COLUMNS, CITY_LOOK_OPTIONS, cityLookOf } from '../../../../core/schema/civ5data';
import { borrowedLook } from '../../../../core/generate/order';
import { DB_CIVILIZATIONS } from '../../../../core/schema/civ5db.generated';
import { leaderTypeName } from '../../../../core/ids';
import { followedMusicTag, LEADER_MUSIC_CHOICES, ownMusicMoods, ownMusicNote, ownThemeMoods } from '../../../../core/civilizationMusic';
import { MUSIC_CHOICES, musicChoice } from '../../../../core/schema/gameSounds2d';
import { useAppState } from '../../state';
import { ColorInput, Field, Select, TextInput } from '../../ui';
import { OtherColumnsSection, removeKeepingFocus, useTypePrefix, withChildEdit } from '../shared';
import { civNames, numberedNames } from '../../../../core/schema/civilizationLists';
import { LEADER_PICTURE_WINS, LEADER_PICTURE_WINS_FOLLOWS } from '../../../../core/schema/fieldLabels';
import type { ExtraColumns } from '../shared';
import { L, leaderUpdater, modders, type CivTabProps } from './common';
import { Terms } from '../../terms';

const LOOKS_LIKE = BASE_CIVILIZATIONS.map((c) => ({ value: c.civ, label: c.label }));
const LEADER_SCENES = BASE_CIVILIZATIONS.map((c) => ({ value: c.leader, label: c.label }));

/** "Use Atlantis as the capital", shown on Basics and on Cities, text and speech while the list is empty. */
export function CapitalNote({ component, update }: CivTabProps) {
  const names = civNames(component, 'Civilization_CityNames');
  const capital = names[0]?.trim();
  const cityCount = names.length;
  if (capital) {
    return (
      <p className="rj-note">
        <Terms>Capital: {capital}. {cityCount === 1 ? '1 city name' : `${cityCount} city names`}.</Terms>
      </p>
    );
  }
  return (
    <p className="rj-note">
      <Terms>A civilization needs at least its capital’s name.{' '}
      {component.name.trim() && (
        <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => {
            const before = component.lists?.Civilization_CityNames;
            const after = numberedNames('Civilization_CityNames', before, { ...(before ?? {}), added: [component.name.trim(), ...names].map((CityName) => ({ CityName })) });
            removeKeepingFocus(e.currentTarget, () => update({ lists: withChildEdit(component.lists, 'Civilization_CityNames', after) }));
          }}>
          Use {component.name.trim()} as the capital
        </button>
      )}</Terms>
    </p>
  );
}

/** The scene follows Looks like unless the user picked another; a blank one follows too. */
const sceneOf = (civ: string) => BASE_CIVILIZATIONS.find((c) => c.civ === civ)?.leader ?? '';
function ownSceneOf(component: CivTabProps['component']): string {
  const { borrowSceneFromLeader, borrowArtFromCiv } = component.ext;
  return borrowSceneFromLeader && borrowSceneFromLeader !== sceneOf(borrowArtFromCiv) ? borrowSceneFromLeader : '';
}
const looksLikeLabel = (component: CivTabProps['component']) => LOOKS_LIKE.find((o) => o.value === component.ext.borrowArtFromCiv)?.label;
/** Its city look's columns have their pick; the rest are other settings of its row. */
const isLook = (col: string) => (CITY_LOOK_COLUMNS as readonly string[]).includes(col);

/** Its leader's name (the leader's linked edit), with its game name for modders. */
export function LeaderName(props: CivTabProps) {
  const { component } = props;
  const prefix = useTypePrefix();
  const leaderType = leaderTypeName(component, prefix);
  return (
    <Field label={L('ext.leader.name').label} hint={modders(L('ext.leader.name').hint, leaderType)} fieldKey="ext.leader.name">
      <TextInput value={component.ext.leader.name} onChange={(leaderName) => leaderUpdater(props)({ name: leaderName })} />
    </Field>
  );
}

/** "Looks like": the game civilization whose art it borrows (its leader scene follows unless chosen). */
export function LooksLike({ component, update }: CivTabProps) {
  const ownScene = ownSceneOf(component);
  return (
    <Field label={L('ext.borrowArtFromCiv').label} hint={L('ext.borrowArtFromCiv').hint} fieldKey="ext.borrowArtFromCiv">
      <Select
        value={component.ext.borrowArtFromCiv}
        options={LOOKS_LIKE}
        // Only while nothing is chosen: once picked, there is no going back to "none".
        allowEmpty={component.ext.borrowArtFromCiv ? undefined : 'Choose a civilization…'}
        onChange={(civ) => update({ ext: { ...component.ext, borrowArtFromCiv: civ, borrowSceneFromLeader: ownScene || sceneOf(civ) } })}
      />
    </Field>
  );
}

/** Its city look: one pick over its three ArtStyle columns, "Same as" Looks like when blank. */
export function CityLook(props: CivTabProps) {
  const { component, update } = props;
  const like = looksLikeLabel(component);
  return (
    <Field label={L('cityLook').label} hint={L('cityLook').hint} fieldKey="cityLook">
      <Select
        value={cityLookOf(component.columns)?.id ?? ''}
        options={CITY_LOOK_OPTIONS}
        allowEmpty={like ? `Same as ${like}` : 'Same as “Looks like”'}
        onChange={(cityLook) => update({ columns: withCityLook(component.columns, cityLook) })}
      />
      <CityLookUndrawn {...props} />
    </Field>
  );
}

const COLOURS_UNDO = Symbol('colours copied');

/** Its two colours, and a pick that copies a game civilization's. */
export function Colours({ component, update }: CivTabProps) {
  const { primaryColor, secondaryColor } = component.ext;
  const replaced = useReplaced(COLOURS_UNDO, { primaryColor, secondaryColor });
  return (
    <div data-colours>
      <div className="field-row rj-form-grid rj-auto">
        <Field compound label={L('ext.primaryColor').label} fieldKey="ext.primaryColor" hint={L('ext.primaryColor').hint}>
          <ColorInput label={L('ext.primaryColor').label} value={component.ext.primaryColor} onChange={(primaryColor) => update({ ext: { ...component.ext, primaryColor } })} />
        </Field>
        <Field compound label={L('ext.secondaryColor').label} fieldKey="ext.secondaryColor" hint={L('ext.secondaryColor').hint}>
          <ColorInput label={L('ext.secondaryColor').label} value={component.ext.secondaryColor} onChange={(secondaryColor) => update({ ext: { ...component.ext, secondaryColor } })} />
        </Field>
        <Field label={L('copyColours').label} hint={L('copyColours').hint}>
          <Select
            value=""
            allowEmpty="Pick to copy"
            options={DB_CIVILIZATIONS.map((c) => ({
              value: c.type,
              label: BASE_CIVILIZATIONS.find((b) => b.civ === c.type)?.label ?? c.label,
            }))}
            onChange={(civType) => {
              const c = DB_CIVILIZATIONS.find((x) => x.type === civType);
              // PlayerColors' SecondaryColor is the dominant colour; ours is "primary", so swap on copy.
              if (!c) return;
              const copied = { primaryColor: { ...c.secondaryColor }, secondaryColor: { ...c.primaryColor } };
              replaced.replace(copied, 'Both colours were replaced.');
              update({ ext: { ...component.ext, ...copied } });
            }}
          />
        </Field>
      </div>
      <UndoNote
        said={replaced.said}
        button="Undo: put back your colours"
        onUndo={(button) => {
          button.closest('[data-colours]')?.querySelector<HTMLElement>('input')?.focus();
          update({ ext: { ...component.ext, ...replaced.back() } });
        }}
      />
    </div>
  );
}

/** Whether "More pictures" starts open: when one of its pictures or its own leader scene is set. */
export const morePicturesOpen = (component: CivTabProps['component']) =>
  !!(component.assets.alphaIcon || component.assets.dawnOfMan || component.assets.map || component.ext.leader.assets.scene || ownSceneOf(component));

/** Its leader scene: follows Looks like unless another is chosen; its leader's own picture, when set, wins (said here). */
export function LeaderScene({ component, update }: CivTabProps) {
  const like = looksLikeLabel(component);
  return (
    <Field label={L('ext.borrowSceneFromLeader').label} optional fieldKey="ext.borrowSceneFromLeader" hint={L('ext.borrowSceneFromLeader').hint}>
      <Select
        value={ownSceneOf(component)}
        options={LEADER_SCENES}
        allowEmpty={like ? `Follows Looks like (${like})` : 'Follows Looks like'}
        onChange={(leader) => update({ ext: { ...component.ext, borrowSceneFromLeader: leader || sceneOf(component.ext.borrowArtFromCiv) } })}
      />
      {component.ext.leader.assets.scene && <span className="rj-note"><Terms>{ownSceneOf(component) ? LEADER_PICTURE_WINS : LEADER_PICTURE_WINS_FOLLOWS}</Terms></span>}
    </Field>
  );
}

/** The other columns of its Civilizations row it holds (its `columns`; the companion SQL writes them), keyed by each. */
export const otherColumns = (component: CivTabProps['component'], otherFields?: ReadonlySet<string>) => Object.keys(component.columns).filter((col) => shownHere(col, otherFields));

/** Its music at peace and at war: follows Looks like unless another of the game's sets, or none, is chosen; its own recordings, when it has some, play instead (said here). */
export function Music({ component, update }: CivTabProps) {
  const { state: { project } } = useAppState();
  const stored = component.columns.SoundtrackTag;
  const tag = typeof stored === 'string' ? stored : '';
  const like = musicChoice(followedMusicTag(component));
  // A name no set of the game has (an older project's, or another mod's music) stays shown as it is.
  const value = musicChoice(tag)?.value ?? tag;
  const note = ownMusicNote(ownMusicMoods(project, component.id), 'under Maps and media');
  return (
    <Field label={L('SoundtrackTag').label} hint={L('SoundtrackTag').hint} fieldKey="SoundtrackTag">
      <Select
        value={value}
        options={value && !musicChoice(tag) ? [...MUSIC_CHOICES, { value, label: `Another mod’s music, “${value}”` }] : [...MUSIC_CHOICES]}
        allowEmpty={`Follows Looks like${like ? `: ${like.label}` : ''}`}
        onChange={(next) => {
          const columns = { ...component.columns };
          if (next) columns.SoundtrackTag = next;
          else delete columns.SoundtrackTag;
          update({ columns });
        }}
      />
      {note && <span className="rj-note"><Terms>{note}</Terms></span>}
    </Field>
  );
}

/** Its leader's theme in diplomacy: follows the leader's scene unless another leader's, or none, is chosen; recordings of its own play instead, each in its mood (said here). */
export function LeaderMusic({ component, update }: CivTabProps) {
  const followed = LEADER_SCENES.find((o) => o.value === borrowedLook(component).leader)?.label;
  const note = ownMusicNote(ownThemeMoods(component), 'below');
  return (
    <Field label={L('ext.leaderMusic').label} hint={L('ext.leaderMusic').hint} fieldKey="ext.leaderMusic">
      <Select
        value={component.ext.leaderMusic ?? ''}
        options={[...LEADER_MUSIC_CHOICES]}
        allowEmpty={`Follows the leader’s scene${followed ? `: ${followed}` : ''}`}
        onChange={(leader) => {
          const ext = { ...component.ext };
          if (leader) ext.leaderMusic = leader;
          else delete ext.leaderMusic;
          update({ ext });
        }}
      />
      {note && <span className="rj-note"><Terms>{note}</Terms></span>}
    </Field>
  );
}

/** A column of its Civilizations row shown under Other settings: not its city look or its music, nor another mod's its "From" tab draws. */
const shownHere = (col: string, otherFields: ReadonlySet<string> | undefined) => !isLook(col) && col !== 'SoundtrackTag' && !otherFields?.has(col);

/** Other columns of its Civilizations row an older project file holds, so a problem about one can be fixed here. */
export function OtherColumns({ component, update, otherFields }: CivTabProps) {
  if (otherColumns(component, otherFields).length === 0) return null;
  return (
    <details className="rj-disclosure" open>
      <summary>Other settings</summary>
      <div className="rj-body rj-form">
        <OtherColumnsSection
          table="Civilizations"
          value={Object.fromEntries(Object.entries(component.columns).filter(([col]) => shownHere(col, otherFields)))}
          onChange={(changes: ExtraColumns) => update({ columns: { ...Object.fromEntries(Object.entries(component.columns).filter(([col]) => !shownHere(col, otherFields))), ...changes } })}
        />
      </div>
    </details>
  );
}

/** Columns with one city look's three set (one pick sets them together, as a change's city look does), or none of them for "Same as". */
function withCityLook(columns: ExtraColumns, id: string): ExtraColumns {
  const next = { ...columns };
  for (const col of CITY_LOOK_COLUMNS) delete next[col];
  const look = CITY_LOOK_OPTIONS.find((o) => o.value === id);
  return look ? { ...next, ...look.values } : next;
}

/** A city look the pick cannot show (its columns set by hand to no look the app knows): said in words, with Remove. */
function CityLookUndrawn({ component, update }: CivTabProps) {
  const set = CITY_LOOK_COLUMNS.filter((col) => component.columns[col] !== undefined);
  if (set.length === 0 || cityLookOf(component.columns)) return null;
  return (
    <span className="rj-note">
      <Terms>Holds {set.map((col) => `“${String(component.columns[col])}”`).join(', ')}, which this box cannot show.{' '}
      <button
        type="button"
        className="rj-btn rj-secondary rj-small"
        aria-label={`Remove the value of ${L('cityLook').label}`}
        onClick={(e) => removeKeepingFocus(e.currentTarget, () => update({ columns: withCityLook(component.columns, '') }))}
      >
        Remove
      </button></Terms>
    </span>
  );
}
