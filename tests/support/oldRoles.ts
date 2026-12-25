/**
 * 0.5.0-shaped saved projects whose translations are under roles this version gives otherwise,
 * and reading a project back as a saved file is read. Used by tests/translation-roles-upgrade*.
 */
import { newCivilization, newProject, newUnit } from '../../src/core/factory';
import { loadProject } from '../../src/core/migrate';
import { generateMod, TRANSLATIONS_FILE } from '../../src/core/generate';
import { validateProject } from '../../src/core/validate';
import type { ModComponent, ModProject, Translation } from '../../src/core/types';

/** A project as a saved file is read: through JSON and the loader, with what the loader said. */
export function reopened(p: ModProject): { p: ModProject; changed: string[] } {
  const changed: string[] = [];
  return { p: loadProject(JSON.parse(JSON.stringify(p)), [], changed), changed };
}
export const projectOf = (prefix: string, ...components: ModComponent[]): ModProject => {
  const p = newProject('Roles', 'Test');
  p.properties.typePrefix = prefix;
  p.components.push(...components);
  return p;
};
export const fr = (key: string, of: string, words: string): Translation => ({ key, of, words: { fr_FR: words } });
/** The French row of each tag in the translations file. */
export function french(p: ModProject): Map<string, string> {
  const xml = generateMod(p).files.find((f) => f.path === TRANSLATIONS_FILE)!.content;
  const block = /<Language_FR_FR>([\s\S]*?)<\/Language_FR_FR>/.exec(xml)![1]!;
  return new Map([...block.matchAll(/<Row Tag="([^"]+)">\s*<Text>([^<]*)<\/Text>/g)].map((m) => [m[1]!, m[2]!]));
}
export const translationIssues = (p: ModProject) => validateProject(p).filter((i) => i.field?.startsWith('translations'));

/** 0.5.0's saved shapes (roles as 0.5.0 generated them for these items). */
export function savedBy050() {
  const civ = newCivilization('Bob');
  civ.ext.leader.name = 'Bob';
  civ.texts = { ...civ.texts, Civilopedia: 'Bob led the Bobs.' };
  civ.lists = { ...civ.lists, Diplomacy_Responses: { added: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'Hello there.' }] } };
  civ.translations = [
    // One English, "Bob", for its short name and its leader's name and Civilopedia title: typed once, kept alike.
    ...['TXT_KEY_CIVILIZATION_{ITEM}_SHORT_DESC', 'TXT_KEY_LEADER_{ITEM}', 'TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_{ITEM}_NAME'].map((k) => fr(k, 'Bob', 'Bobu')),
    fr('TXT_KEY_LEADER_{ITEM}_RESPONSE__1', 'Hello there.', 'Bonjour.'),
    ...['TXT_KEY_CIV5_5CAM_{ITEM}_TEXT_1', 'TXT_KEY_LEADER_{ITEM}_PEDIA', 'TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_{ITEM}_TEXT_1'].map((k) => fr(k, 'Bob led the Bobs.', 'Bob menait les Bob.')),
  ];
  const help = newUnit('Help');
  help.row = { ...help.row, new: 'UNIT_SCOUT' };
  help.texts = { Help: 'Please' };
  help.translations = [fr('TXT_KEY_UNIT_{ITEM}', 'Help', 'Aide'), ...['{ITEM}', 'STRATEGY', 'PEDIA'].map((r) => fr(`TXT_KEY_UNIT_{ITEM}_${r}`, 'Please', 'S’il vous plaît'))];
  const unit = newUnit('Unit');
  unit.row = { ...unit.row, new: 'UNIT_SCOUT' };
  unit.texts = { Help: 'Please' };
  unit.translations = [fr('TXT_KEY_{ITEM}_UNIT', 'Unit', 'Unité'), ...['HELP', 'STRATEGY', 'PEDIA'].map((r) => fr(`TXT_KEY_{ITEM}_UNIT_${r}`, 'Please', 'Je vous prie'))];
  const saved = (p: ModProject): ModProject => ({ ...p, formatVersion: 15 });
  return { civ: saved(projectOf('', civ)), help: saved(projectOf('EX', help)), unit: saved(projectOf('', unit)) };
}

