import { isScript, MAP_PICTURES, MAP_SIZES, type MapFile, type MapPack } from '../../core/mapPacks';
import { UndoNote, useReplaced } from './editors/shared/choiceUndo';
import { useListSearch } from './listSearch';
import { Field, Select, TextArea, TextInput } from './ui';
import { Terms } from './terms';
import { quotedName } from '../../core/format';

const MAP_UNDO = Symbol('map joined');

interface Props {
  value: MapPack;
  onChange: (value: MapPack) => void;
  fileName: string;
  all?: readonly MapFile[];
}

export function MapOptions({ value, onChange, fileName, all = [] }: Props) {
  const script = isScript(fileName);
  const update = (patch: Partial<MapPack>) => onChange({ ...value, ...patch });
  const siblings = all.filter((m) => m.fileName !== fileName && m.pack.size);
  const families = siblings.filter(({ pack }, i) =>
    i === siblings.findIndex((m) => m.pack.name === pack.name && m.pack.folder === pack.folder));
  const { shown: visible, search } = useListSearch(families, 'Find a map', ({ pack }) => pack.folder + ' ' + pack.name);
  const replaced = useReplaced<MapPack>(MAP_UNDO, value);
  const join = (pack: MapPack) => {
    const taken = siblings.filter((m) => m.pack.name === pack.name && m.pack.folder === pack.folder).map((m) => m.pack.size);
    const size = value.size && !taken.includes(value.size) ? value.size : MAP_SIZES.find((s) => !taken.includes(s.type))?.type;
    if (!size) return;
    replaced.replace({ ...pack, size }, `Its name, description, picture and folder are now those of ${quotedName(pack.name)}.`);
    onChange({ ...pack, size });
  };
  return (
    <>
      {script && <p className="rj-hint"><Terms>The game reads the map sizes, the options and the expansions it needs from the script. Only add scripts you trust.</Terms></p>}
      {!script && search}
      {!script && visible.length > 0 && (
        <div className="rj-actions">
          {visible.map(({ pack, fileName: key }) => {
            const same = siblings.filter((m) => m.pack.name === pack.name && m.pack.folder === pack.folder);
            const full = MAP_SIZES.every((s) => same.some((m) => m.pack.size === s.type));
            return <button key={key} type="button" className="rj-btn rj-quiet" disabled={full} onClick={() => join(pack)}>
              {full ? 'All sizes used for' : 'Use another size of'} {pack.folder ? pack.folder + ' / ' : ''}{pack.name}
            </button>;
          })}
        </div>
      )}
      <UndoNote
        said={replaced.said}
        button="Undo: put back what this map had"
        onUndo={(button) => {
          button.closest('.fc-pack-item')?.querySelector<HTMLElement>('button')?.focus();
          onChange(replaced.back());
        }}
      />
      <Field label="Map name" hint={script
        ? 'Only for you: it names this script in the mod’s list of files. Players never see it.\nSetup shows the name the script gives itself (under “What setup will show”). This starts as that name.'
        : 'Shown when choosing a map.'}>
        <TextInput value={value.name} onChange={(name) => update({ name })} />
      </Field>
      <Field label="Map description" optional>
        <TextArea value={value.description} onChange={(description) => update({ description })} rows={2} />
      </Field>
      {(!script || value.size) && (
        <Field label="World size" hint="Choose the size this file was made for to group several sizes under one name. This leaves the terrain unchanged.">
          <Select value={value.size} allowEmpty="Standalone map" options={MAP_SIZES.map((s) => ({ value: s.type, label: s.label }))}
            onChange={(size) => update({ size, folder: size ? value.folder : '' })} />
        </Field>
      )}
      {!script && !!value.size && (
        <Field label="Map picture">
          <Select value={String(value.picture)} options={MAP_PICTURES.map((p) => ({ value: String(p.index), label: p.label }))}
            onChange={(picture) => update({ picture: Number(picture) })} />
        </Field>
      )}
      {(!!value.size || !!value.folder) && (
        <Field label="Setup folder" hint="Use the same folder name to keep related maps together." optional>
          <TextInput value={value.folder} onChange={(folder) => update({ folder })} />
        </Field>
      )}
    </>
  );
}
