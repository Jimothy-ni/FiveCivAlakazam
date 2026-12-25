import { saveProblem } from './saveProblem';
import { useRef, useState } from 'react';
import { asUtf8, BUILDING_ART_REST, BUILDING_ART_UNSURE, checkSource, defaultPurpose, extension, extensions, FEATURE_MODEL_WHY, mapPath, NAME_LETTERS, nameProblem, needsFirst, purposes, readFromSource, safeName, tooLarge, type PackFile } from '../../core/packFiles';
import { mapScriptLines, type MapScriptInfo } from '../../core/mapScriptInfo';
import { isGameSound3d, isSound3dName } from '../../core/schema/gameSounds3d';
import { gameSoundtrack, gameSoundtrackChoices, isGameSound2d, isSound2dName, soundWords } from '../../core/schema/gameSounds2d';
import { BASE_CIVILIZATIONS } from '../../core/schema/civ5data';
import { newMapPack } from '../../core/mapPacks';
import { mapsOf, packTargets, planPack, soundLevel, tagForPurpose, takesTag, writtenMapPath } from '../../core/packPlan';
import { useGoToRequest } from './editors/shared/widgets';
import { normalizeTypePrefix } from '../../core/ids';
import { ChoicePlace } from './editors/shared/choiceUndo';
import { MapOptions } from './MapOptions';
import { useListSearch } from './listSearch';
import { useAppState } from './state';
import { Field, NumberInput, Select, TextInput } from './ui';
import { flushSync } from 'react-dom';
import { trackFile } from './exportsInFlight';
import { useSayIfGone } from './sayIfGone';
import { Terms } from './terms';

class ImportProblem extends Error {}

/** Why a file's name or kind is refused (packFiles.ts nameProblem), whichever it is. */
const NAME_PROBLEM = (name: string) =>
  nameProblem(name) === 'reserved' ? 'Windows does not allow a file with this name. Rename it, then add it again.'
  : nameProblem(name) === 'long' ? `This name is too long. Shorten it to ${NAME_LETTERS} characters or fewer before the last dot, then add it again.`
  : extensions.includes(extension(name))
    ? 'The game may not find a file with this name. Rename it to start with a plain English letter or a number and to hold only letters, numbers, spaces and _ . ( ) \' -, then add it again.'
    : `This kind of file cannot be added. Use a map, a map script, a model or its files, a sound or a PNG picture (${extensions.map((x) => '.' + x).join(', ')}).`;

/** A map file's entry, named as setup will show it when its script writes the name in words 5CAM could read. */
function newMap(name: string, info: MapScriptInfo | undefined) {
  const own = info?.name && !/^TXT_KEY_|\uFFFD/.test(info.name) ? info.name : undefined;
  return { ...newMapPack(mapPath(name)), ...(own ? { name: own } : {}) };
}

/**
 * A use chosen before any file is added ("Add to your mod" search: "civilization music", "map script"): the page
 * opens saying so, and the next file that can have that use starts with it.
 */
let pendingPurpose: PackFile['purpose'] | undefined;
export function requestMediaPurpose(purpose: PackFile['purpose']): void {
  pendingPurpose = purpose;
}

/** Move to a file's row once it is drawn open (a problem's "Go to"). */
function focusRow(name: string) {
  setTimeout(() => [...document.querySelectorAll<HTMLElement>('[data-file]')].find((e) => e.dataset.file === name)
    ?.querySelector<HTMLElement>('button[aria-expanded]')?.focus(), 0);
}

/** The game's music sets, named by their civilization (BASE_CIVILIZATIONS labels without the leader). */
const SOUNDTRACK_CHOICES = gameSoundtrackChoices((civ) => BASE_CIVILIZATIONS.find((c) => c.civ === civ)?.label.replace(/ \(.*\)$/, ''));

type Purpose = PackFile['purpose'];
const tips: Record<Purpose,string> = {
  map: 'Use a map made in the game’s World Builder (.Civ5Map) or a map script (.lua).\nIf the script needs other files, add them too, as supporting files.\nThe wars, religions and rules of a scenario are often in its mod’s scripts, not in the map.',
  glyph: 'A transparent PNG becomes a 22-pixel symbol in tooltips. Check the result in game.',
  scene: 'Add the scene file (.xml) and its models, animations and textures. Not with a still leader picture as well.\nFor a new civilization, leave “Use a different leader scene” on “Follows Looks like”.',
  building: `${BUILDING_ART_UNSURE}\nAdd the art file (.xml) and its model files, and type the art name written in that file. ${BUILDING_ART_REST}`,
  model: 'Choose the model file (.fxsxml). Add its textures, meshes and animations too, with their original names.\nA unit keeps its formation. Leave “Model changes with the era” and “Model changes with the civilization’s culture” empty, or set both to No. To give its sounds recordings of your own, add its trigger file (.ftsxml) too.',
  support: 'The game can find this file by its name. Keep the exact spelling used by the other files.',
  music: 'Experimental, probably silent. For music of your own, use “Civilization music” instead.\nIt adds this recording to the era’s list for every player, but nothing in the game is known to read that list. Use MP3, Ogg Vorbis or stereo 16-bit WAV at 44.1 kHz.',
  track: 'Background music while playing this civilization, in peace or at war. Not tried in a game yet.\nThe game may not play it. It replaces the civilization’s music, unless you add it to one of the game’s sets under “Plays with”. For music when you talk with the leader, use the peace or war recording on a new civilization.',
  unitSound: 'A sound an imported model plays at a moment of its animation. Add its trigger file (.ftsxml) too.\nIt can be a unit’s attack, or a leader scene’s voice. Choose the name the trigger file gives it.',
};
function purposeLabel(name: string, purpose: Purpose) {
  if (purpose === 'track') return `${purposes.track} · not a leader theme`;
  if (purpose === 'music') return 'Era music (experimental, probably silent)';
  if (purpose === 'support' && defaultPurpose(name) === 'music') return 'Supporting file · the game does not play it by itself';
  return purposes[purpose];
}

function choices({name,hasLeaderScene,purpose}: PackFile): Purpose[] {
  const main = defaultPurpose(name);
  if (main === 'support') return ['support'];
  if (main === 'scene' && hasLeaderScene === false && purpose !== 'scene') return ['building','support'];
  // Era music is probably silent (art-sounds-map-scripts.md, "Era music"): kept only for a file already set to it.
  return main === 'scene' ? ['scene','building','support'] : main === 'music' ? ['track','unitSound',...(purpose === 'music' ? ['music' as const] : []),'support'] : [main,'support'];
}

/** The level choices of a model's sound, as the game's own of its kind (packPlan.ts modelSoundSql). */
function levelOptions(sound: string) {
  return sound.startsWith('AS2D_')
    ? [{value:'voice',label:'Speech (the speech volume, as the game’s leaders speak)'},{value:'effect',label:'Sound effect (the effects volume, as a scene’s other sounds)'}]
    : [{value:'voice',label:'Voice (35 to 60, as the game’s unit voices)'},{value:'effect',label:'Weapon or effect (65 to 90, as the game’s weapon sounds)'}];
}

export function MediaPage() {
  const {state,dispatch} = useAppState();
  const project = state.project!;
  const files = project.pack?.files ?? [];
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const sayIfGone = useSayIfGone();
  const [over,setOver] = useState(false);
  /** The scripts among the files just added that look cut short, said where the adding is. */
  const [cut,setCut] = useState<string[]>([]);
  /** Those still in the mod: one removed again is not spoken of. */
  const cutNow = cut.filter((name) => files.some((f) => f.name === name));
  const [expanded,setExpanded] = useState('');
  const [wanted] = useState(() => { const w = pendingPurpose; pendingPurpose = undefined; return w; });
  const picker = useRef<HTMLInputElement>(null);
  /** What was dropped while other files were being added. */
  const missed = useRef<string[]>([]);
  // Each file's name under each use it has had while this page is open, so going back to a use brings its name back.
  const tags = useRef(new Map<string, Partial<Record<Purpose, string | undefined>>>());
  // A problem's "Go to" about one file (`file:<name>`, validation): open that file's row and move to it.
  useGoToRequest((field) => {
    if (!field.startsWith('file:')) return false;
    const file = files.find(f => f.name === field.slice(5));
    if (!file) return false;
    clear();
    setExpanded(file.sourceAssetId);
    focusRow(file.name);
    return true;
  });
  const { shown: visible, search, clear } = useListSearch(files, 'Search file names', file => file.name);
  const all = mapsOf(files, project.properties.guid);
  const plan = planPack(project);
  const save = (next: PackFile[]) => dispatch({type:'setFiles',files:next});
  // PNGs and music tags need an explicit choice even when there is only one eligible item.
  const targetFor = (purpose: Purpose) => {
    if (purpose === 'glyph' || purpose === 'track' || purpose === 'unitSound') return '';
    const options = packTargets(project,purpose);
    return options.length === 1 ? options[0]!.value : '';
  };
  async function add(batch: File[]): Promise<string | void> {
    if (!state.projectDir || batch.length === 0) return;
    if (busy) {
      // Said now, and again when the files before are done (their result replaces these words).
      const words = `${batch.map((f) => f.name).join(', ')}: not added, because the files before ${batch.length === 1 ? 'it' : 'them'} were still being added. Add ${batch.length === 1 ? 'it' : 'them'} again.`;
      missed.current.push(words);
      setError(words);
      return;
    }
    setBusy(true);
    clear();
    setError('');
    setCut([]);
    const failures: string[] = [];
    const names = new Set(files.map(f => f.name.toLowerCase()));
    for (const source of batch) {
      try {
        const name = source.name;
        if (!safeName(name)) throw new ImportProblem(NAME_PROBLEM(name));
        const large = tooLarge(name, source.size);
        if (large) throw new ImportProblem(large);
        if (names.has(name.toLowerCase())) throw new ImportProblem('Already added. Remove the old copy first.');
        const bytes = asUtf8(name, new Uint8Array(await source.arrayBuffer()));
        try {
          checkSource(name, bytes);
        } catch (e) {
          throw new ImportProblem(e instanceof Error ? e.message : String(e));
        }
        // A recording starts as civilization music: era music is probably silent (art-sounds-map-scripts.md, "Era music").
        let purpose: Purpose = defaultPurpose(name) === 'music' ? 'track' : defaultPurpose(name);
        // The use chosen in the search, when this file can have it.
        if (wanted && choices({name,purpose,sourceAssetId:'',target:''}).includes(wanted)) purpose = wanted;
        let hasLeaderScene: boolean | undefined;
        // What a script tells setup, a model's sounds and the files it names.
        const sourceText = /\.(?:lua|\w*xml)$/i.test(name) ? new TextDecoder().decode(bytes) : '';
        const read = readFromSource(name, sourceText);
        if (read.mapInfo?.missing) purpose = 'support';
        if (extension(name).endsWith('xml')) {
          const xml = new DOMParser().parseFromString(sourceText,'application/xml');
          if (xml.querySelector('parsererror')) throw new ImportProblem('This file is damaged or was changed wrongly, so the game could not read it. Get a fresh copy, or correct it, then add it again.');
          if (purpose === 'scene') {
            hasLeaderScene = !!xml.querySelector('LeaderScene');
            if (!hasLeaderScene) purpose = 'support';
          }
          if (purpose === 'model' && (!xml.querySelector('Model') || batch.filter(f => extension(f.name) === 'fxsxml').length > 1)) purpose = 'support';
        }
        const asset = await window.fiveCam.saveMedia(state.projectDir,name,bytes,'pack').catch((e: unknown) => { throw new ImportProblem(saveProblem(e, 'Could not import this file. Check that you can read it and write to the project folder.')); });
        const file: PackFile = {name,purpose,sourceAssetId:asset.id,target:targetFor(purpose),
          ...(hasLeaderScene !== undefined ? {hasLeaderScene} : {}),
          ...read,
          ...(purpose === 'map' ? {map:newMap(name, read.mapInfo)} : {})};
        flushSync(() => dispatch({type:'importFile',asset,file,session:state.session}));
        names.add(name.toLowerCase());
        if (read.mapInfo?.open) setCut(now => [...now, name]);
        if (purpose !== 'support') setExpanded(asset.id);
      } catch (e) { failures.push(source.name + ': ' + (e instanceof ImportProblem ? e.message : 'Could not import this file. Check that you can read it and write to the project folder.')); }
    }
    setBusy(false);
    const words = [...failures, ...missed.current.splice(0)].join('\n');
    setError(words);
    if (words) sayIfGone(words);
    return words;
  }
  return <div className="editor rj-form">
    <h1 id="editor-heading" tabIndex={-1}>Maps and media</h1>
    <p className="fc-intro">Add maps and map scripts, 3D models and the sounds they play, animated leader scenes, small text icons, civilization music and supporting files here.</p>
    {wanted && <p className="fc-note"><Terms>Add a file to use as <strong>{purposeLabel('', wanted)}</strong>: {tips[wanted]}</Terms></p>}
    <p className="fc-intro">Open a civilization’s <strong>Basics</strong> tab to design its emblem or frame a leader portrait under <strong>Look</strong>.
      On a new civilization, add narration and leader themes under <strong>Sound</strong>.</p>
    <div className={over ? 'rj-drop rj-over fc-file-drop' : 'rj-drop fc-file-drop'} onDragOver={e => {e.preventDefault(); setOver(true);}}
      onDragLeave={e => {if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);}}
      onDrop={e => {e.preventDefault(); setOver(false); trackFile(add(Array.from(e.dataTransfer.files)));}}>
      <strong>{busy ? 'Adding files…' : over ? 'Drop to add the files' : 'Add files together'}</strong>
      <span>Drop them here, up to 100 MB each. Use files you can share. Only add scripts you trust, as the game runs them; it runs a map script as soon as you set up a game.</span>
      <label className="rj-btn rj-secondary rj-small">Choose files<input ref={picker} type="file" multiple disabled={busy} accept={extensions.map(x => '.' + x).join(',')} onChange={e => {
        trackFile(add(Array.from(e.target.files ?? []))); e.target.value = '';
      }}/></label>
    </div>
    <p role="status" className={error ? 'rj-error' : 'rj-visually-hidden'} style={{whiteSpace:'pre-line'}}>
      {error || (busy ? 'Adding files…' : cutNow.length > 0 && `${cutNow.join(', ')}: added, but may be cut short. See the warning below.`)}
    </p>
    {[...plan.issues.filter(i => i.severity === 'error'), ...plan.issues.filter(i => i.severity === 'warning')].map(({severity,message,file},i) =>
      <p key={i} className={severity === 'error' ? 'rj-notice rj-bad' : 'rj-notice rj-warn'}>{message}{' '}
        {file && files.some(f => f.name === file) && <button type="button" className="rj-text-btn" aria-label={`Go to ${file}`} onClick={() => {
          const f = files.find(x => x.name === file)!;
          clear();
          setExpanded(f.sourceAssetId);
          focusRow(f.name);
        }}>Go to {file}</button>}
      </p>)}
    {search}
    {visible.map((file,index) => {
      const {name,purpose,target,sourceAssetId:id} = file;
      const targets = packTargets(project,purpose);
      const update = (patch: Partial<PackFile>) => save(files.map(f => f === file ? {...f,...patch} : f));
      const selected = targets.find(o => o.value === target);
      const source = targets.find(o => o.value === state.toolOrigin);
      const needsTarget = purpose !== 'map' && purpose !== 'support' && purpose !== 'unitSound';
      // The sounds the mod's trigger files play that the game does not have, and no other recording has taken: the
      // names a recording can be for.
      const taken = new Set(files.filter(f => f !== file && f.purpose === 'unitSound' && f.tag).map(f => f.tag));
      const ownSounds = [...new Set(files.flatMap(f => f.sounds ?? []))]
        .filter(n => ((isSound3dName(n) && !isGameSound3d(n)) || (isSound2dName(n) && !isGameSound2d(n))) && !taken.has(n));
      const lines = purpose === 'map' && file.mapInfo ? mapScriptLines(file.mapInfo) : [];
      const sets = purpose === 'track' && file.tag && !gameSoundtrack(file.tag)
        ? [{value:file.tag,label:`Only these, under the music name “${file.tag}”`}, ...SOUNDTRACK_CHOICES] : SOUNDTRACK_CHOICES;
      return <section className="fc-pack-item" key={id} data-file={name} data-field={`file:${name}`}>
        <button type="button" className="fc-pack-head" aria-expanded={expanded === id} onClick={() => setExpanded(expanded === id ? '' : id)}>
          <span><strong>{name}</strong> · {purposeLabel(name,purpose)} {needsTarget && (' · ' + (selected ? selected.label || 'Unnamed item' : 'Choose an item'))}
          {file.mapInfo?.open && ' · May be cut short'}</span>
          <span className="rj-icon rj-i-down" aria-hidden="true" />
        </button>
        {expanded === id && <div className="fc-pack-body rj-form">
          <Field label="Use as" hint={tips[purpose]}><Select value={purpose} options={choices(file).map(value => ({value,label:purposeLabel(name,value)}))} onChange={v => {
            const next = v as Purpose;
            const had = tags.current.get(id) ?? {};
            if (takesTag(purpose)) had[purpose] = file.tag;
            tags.current.set(id, had);
            const tag = next in had ? had[next] : tagForPurpose(next, file.tag);
            const changed: PackFile = {...file,purpose:next,target:targetFor(next),...(next === 'map' && !file.map ? {map:newMap(name, file.mapInfo)} : {})};
            delete changed.tag;
            save(files.map(f => f === file ? {...changed,...(tag ? {tag} : {})} : f));
          }}/></Field>
          {purpose === 'glyph' && <p className="fc-note"><Terms>For an emblem, remove this file and drop the PNG into Design civilization icon on the civilization’s Basics tab, under Look.</Terms></p>}
          {purpose === 'track' && <p className="fc-note"><Terms>This file does not set a leader theme. For diplomacy, open a new civilization’s Basics tab and, under “Sound”, choose peace or war.</Terms></p>}
          {purpose === 'support' && file.mapInfo?.missing && <p className="fc-note"><Terms>5CAM found nothing in this script that tells setup about a map, so it is kept as a supporting file. If this is your main map script, choose “{purposeLabel(name,'map')}” above.</Terms></p>}
          {purpose === 'map' && file.map && <ChoicePlace.Provider value={`file ${file.sourceAssetId}`}><MapOptions value={file.map} fileName={writtenMapPath(project.properties.guid, name)} all={all} onChange={map => update({map})}/></ChoicePlace.Provider>}
          {purpose === 'map' && file.mapInfo && <section aria-label="What setup will show">
            <p className="fc-note"><Terms><strong>What setup will show</strong> (read from the script, not run). Setup shows the script’s own name, not the “Map name” above.</Terms></p>
            <ul>{lines.map((line,i) => <li key={i}>{line.text}
              {line.warnings.map((w,j) => <p key={j} className="rj-notice rj-warn">{w}</p>)}</li>)}</ul>
          </section>}
          {purpose === 'unitSound' && <Field label="Sound in the model" hint={ownSounds.length || file.tag ? 'The sounds your trigger files play that the game does not have and no other recording is for.' : 'Add the model’s trigger file (.ftsxml) to choose from its sounds, or type the name it gives the sound.'}>
            {ownSounds.length || (file.tag && files.some(f => f.sounds?.includes(file.tag!)))
              ? <Select value={file.tag ?? ''} options={[{value:'',label:'Choose…'},...[...new Set([...ownSounds,...(file.tag ? [file.tag] : [])])].map(n => ({value:n,label:soundWords(n, normalizeTypePrefix(project.properties.typePrefix))}))]} onChange={tag => update({tag})}/>
              : <TextInput value={file.tag ?? ''} onChange={tag => update({tag:tag.trim().toUpperCase()})}/>}
            {file.tag && <p className="fc-muted"><Terms>Name in the model: <code>{file.tag}</code></Terms></p>}
          </Field>}
          {purpose === 'unitSound' && file.tag && <Field label="How loud" hint="As loud as the game’s own sounds of the kind. The player’s volume settings still apply.">
            <Select value={soundLevel(file)} options={levelOptions(file.tag)} onChange={v => update({level:v === 'voice' ? 'voice' : 'effect'})}/>
          </Field>}
          {needsTarget && <Field label="Use for" hint={targets.length ? 'Choose the item that will use this file.' : needsFirst[purpose]}>
            <Select value={selected?.value ?? ''} options={[{value:'',label:'Choose…'},...targets.map(o => o === source
              ? {...o, label: (o.label || 'Unnamed item') + ' (where you started)'} : o)]} onChange={v => update({target:v})}/>
          </Field>}
          {purpose === 'building' && <Field label="Art name"><TextInput value={file.tag ?? ''} onChange={tag => update({tag})}/></Field>}
          {purpose === 'track' && <Field label="Plays" hint="The game plays the peace music while at peace and the war music at war.">
            <Select value={file.mood ?? 'peace'} options={[{value:'peace',label:'In peace'},{value:'war',label:'At war'}]} onChange={v => update({mood:v === 'war' ? 'war' : 'peace'})}/>
          </Field>}
          {purpose === 'track' && <Field label="Plays with" hint={'Only this mod’s recordings, or these added to a set of the game’s, whose civilization then plays them too.\nAmerica plays them too if you choose America’s music, for example. Give every recording of one civilization the same choice.'}>
            <Select value={file.tag ? gameSoundtrack(file.tag)?.tag ?? file.tag : ''} options={[{value:'',label:'Only this mod’s recordings'},...sets]} onChange={tag => update({tag})}/>
          </Field>}
          {/* Why a feature is missing from "Use for", only when one is: the project has a feature this choice leaves out. */}
          {purpose === 'model' && project.components.some(c => c.area === 'feature' && !targets.some(o => o.value === c.id)) && <p className="fc-note"><Terms>{FEATURE_MODEL_WHY}</Terms></p>}
          {purpose === 'model' && <Field label="Scale" hint="Leave it empty for the usual size: a unit keeps its own, and scenery uses the size the model was made at.">
            <NumberInput allowEmpty min={0} placeholder="" value={file.scale ?? null} onChange={scale => update({scale:scale ?? undefined})}/>
          </Field>}
          <button className="rj-btn rj-secondary rj-small" type="button" aria-label={`Remove from mod · ${name}`} onClick={event => {
            // Only one file can be open. The adjacent disclosure stays mounted.
            const item = event.currentTarget.closest('.fc-pack-item')!;
            const neighbour = index + 1 < visible.length ? item.nextElementSibling : index ? item.previousElementSibling : null;
            (neighbour?.querySelector<HTMLButtonElement>('button[aria-expanded]') ?? picker.current)?.focus();
            setExpanded('');
            if (visible.length === 1) clear();
            dispatch({ type: 'removeFile', id });
          }}>Remove from mod</button>
        </div>}
      </section>;
    })}
  </div>;
}
