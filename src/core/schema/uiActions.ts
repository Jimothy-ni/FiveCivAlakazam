/**
 * The game's screen controls a mod may change (docs/reference/game-code/encyclopedia-and-screens.md
 * Part 5): the unit commands (Commands), the ways of choosing a tile for a unit's order (InterfaceModes), the keyboard
 * controls (Controls) and the replay graphs (ReplayDataSets). Their rows are fixed lists in the game's code, so none is
 * added; a change gives a row new words (its name and the tooltip the unit panel shows, CvLuaGameInfo.cpp 67, 84-85;
 * UnitPanel.lua 1284-1293, 1523-1531), another button picture (UnitPanel.lua 90-123), another keyboard key (the game
 * finds an action by its key, CvGame.cpp 10094-10150; the keys it knows, CvInfos.cpp 168-290) and, for a command or an
 * interface mode, its place among the buttons and whether it is shown. Here: the rows in words, the keys in words and
 * the button pictures. Pure data, browser-safe.
 */

import { DB_ACTION_BUTTONS } from './civ5db.generated';
import { CURSORS } from './uiCursors';

type Option = { value: string; label: string };

/** A Type in words, after its prefix: COMMAND_CANCEL_ALL → "Cancel all". */
function words(type: string, prefix: string): string {
  const w = type.slice(prefix.length).toLowerCase().split('_').filter(Boolean).join(' ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** The unit commands (Commands, `enum CommandTypes`, CvEnums.h 1642-1657). */
export const COMMANDS: readonly Option[] = [
  'COMMAND_PROMOTION', 'COMMAND_UPGRADE', 'COMMAND_AUTOMATE', 'COMMAND_WAKE', 'COMMAND_CANCEL', 'COMMAND_CANCEL_ALL', 'COMMAND_STOP_AUTOMATION',
  'COMMAND_DELETE', 'COMMAND_GIFT', 'COMMAND_HOTKEY',
].map((t) => ({ value: t, label: words(t, 'COMMAND_') }));

/** The ways of choosing a tile for an order (InterfaceModes, `enum InterfaceModeTypes`, CvEnums.h 530-559). */
export const INTERFACE_MODES: readonly Option[] = [
  ['INTERFACEMODE_DEBUG', 'Debug'], ['INTERFACEMODE_SELECTION', 'Selecting'], ['INTERFACEMODE_PING', 'Pinging the map'], ['INTERFACEMODE_MOVE_TO', 'Move to'],
  ['INTERFACEMODE_MOVE_TO_TYPE', 'Move all of a kind to'], ['INTERFACEMODE_MOVE_TO_ALL', 'Move all to'], ['INTERFACEMODE_ROUTE_TO', 'Build a road to'],
  ['INTERFACEMODE_AIRLIFT', 'Airlift'], ['INTERFACEMODE_NUKE', 'Nuclear strike'], ['INTERFACEMODE_PARADROP', 'Paradrop'], ['INTERFACEMODE_ATTACK', 'Attack'],
  ['INTERFACEMODE_RANGE_ATTACK', 'Ranged attack'], ['INTERFACEMODE_AIRSTRIKE', 'Air strike'], ['INTERFACEMODE_AIR_SWEEP', 'Air sweep'],
  ['INTERFACEMODE_REBASE', 'Rebase'], ['INTERFACEMODE_PLACE_UNIT', 'Place a unit'], ['INTERFACEMODE_EMBARK', 'Embark'], ['INTERFACEMODE_DISEMBARK', 'Disembark'],
  ['INTERFACEMODE_GIFT_UNIT', 'Gift a unit'], ['INTERFACEMODE_CITY_PLOT_SELECTION', 'Choose a tile for a city'], ['INTERFACEMODE_PURCHASE_PLOT', 'Buy a tile'],
  ['INTERFACEMODE_CITY_RANGE_ATTACK', 'City ranged attack'], ['INTERFACEMODE_GIFT_TILE_IMPROVEMENT', 'Gift a tile improvement'],
].map(([value, label]) => ({ value: value!, label: label! }));

/** The keyboard controls (Controls, `enum ControlTypes`, CvEnums.h 1660-1709), in words (their game names run words together). */
export const CONTROLS: readonly Option[] = [
  ['CONTROL_CENTERONSELECTION', 'Centre on the selected unit'], ['CONTROL_SELECTYUNITTYPE', 'Select every unit of its kind'], ['CONTROL_SELECTYUNITALL', 'Select every unit'],
  ['CONTROL_SELECTCITY', 'Select the city'], ['CONTROL_SELECTCAPITAL', 'Select the capital'], ['CONTROL_NEXTCITY', 'Next city'], ['CONTROL_PREVCITY', 'Previous city'],
  ['CONTROL_NEXTUNIT', 'Next unit'], ['CONTROL_PREVUNIT', 'Previous unit'], ['CONTROL_CYCLEUNIT', 'Cycle units'], ['CONTROL_CYCLEUNIT_ALT', 'Cycle units (second key)'],
  ['CONTROL_CYCLEWORKER', 'Cycle workers'], ['CONTROL_LASTUNIT', 'Last unit'], ['CONTROL_ENDTURN', 'End turn'], ['CONTROL_ENDTURN_ALT', 'End turn (second key)'],
  ['CONTROL_FORCEENDTURN', 'Force the end of turn'], ['CONTROL_AUTOMOVES', 'Automatic moves'], ['CONTROL_PING', 'Ping'], ['CONTROL_YIELDS', 'Show tile yields'],
  ['CONTROL_RESOURCE_ALL', 'Show resources'], ['CONTROL_UNIT_ICONS', 'Show unit icons'], ['CONTROL_SCORES', 'Show scores'], ['CONTROL_LOAD_GAME', 'Load a game'],
  ['CONTROL_OPTIONS_SCREEN', 'Options screen'], ['CONTROL_RETIRE', 'Retire'], ['CONTROL_SAVE_GROUP', 'Save (group)'], ['CONTROL_SAVE_NORMAL', 'Save'],
  ['CONTROL_QUICK_SAVE', 'Quick save'], ['CONTROL_QUICK_LOAD', 'Quick load'], ['CONTROL_CIVILOPEDIA', 'Civilopedia'], ['CONTROL_POLICIES_SCREEN', 'Social policies screen'],
  ['CONTROL_FOREIGN_SCREEN', 'Diplomacy screen'], ['CONTROL_MILITARY_SCREEN', 'Military screen'], ['CONTROL_TECH_CHOOSER', 'Technology tree'],
  ['CONTROL_TURN_LOG', 'Notification log'], ['CONTROL_DOMESTIC_SCREEN', 'Economic screen'], ['CONTROL_VICTORY_SCREEN', 'Victory progress screen'],
  ['CONTROL_INFO', 'Info'], ['CONTROL_SELECT_HEALTHY', 'Select healthy units'], ['CONTROL_TOGGLE_STRATEGIC_VIEW', 'Strategic view'],
  ['CONTROL_ADVISOR_COUNSEL', 'Advisor counsel'], ['CONTROL_ESPIONAGE_OVERVIEW', 'Espionage overview'], ['CONTROL_RELIGION_OVERVIEW', 'Religion overview'],
].map(([value, label]) => ({ value: value!, label: label! }));

/** The replay graphs (ReplayDataSets), in words (their game names run words together). */
export const REPLAY_GRAPHS: readonly Option[] = [
  ['REPLAYDATASET_SCORE', 'Score'], ['REPLAYDATASET_PRODUCTIONPERTURN', 'Production per turn'], ['REPLAYDATASET_TOTALGOLD', 'Total gold'],
  ['REPLAYDATASET_GOLDPERTURN', 'Gold per turn'], ['REPLAYDATASET_CITYCOUNT', 'Number of cities'], ['REPLAYDATASET_TECHSKNOWN', 'Technologies known'],
  ['REPLAYDATASET_SCIENCEPERTURN', 'Science per turn'], ['REPLAYDATASET_TOTALCULTURE', 'Total culture'], ['REPLAYDATASET_CULTUREPERTURN', 'Culture per turn'],
  ['REPLAYDATASET_EXCESSHAPINESS', 'Excess happiness'], ['REPLAYDATASET_HAPPINESS', 'Happiness'], ['REPLAYDATASET_UNHAPPINESS', 'Unhappiness'],
  ['REPLAYDATASET_GOLDENAGETURNS', 'Golden age turns'], ['REPLAYDATASET_POPULATION', 'Population'], ['REPLAYDATASET_FOODPERTURN', 'Food per turn'],
  ['REPLAYDATASET_TOTALLAND', 'Total land'], ['REPLAYDATASET_GPTCITYCONNECTIONS', 'Gold per turn from city connections'],
  ['REPLAYDATASET_GPTDEALS', 'Gold per turn from deals'], ['REPLAYDATASET_UNITMAINTENANCE', 'Unit upkeep'], ['REPLAYDATASET_BUILDINGMAINTENANCE', 'Building upkeep'],
  ['REPLAYDATASET_IMPROVEMENTMAINTENANCE', 'Improvement upkeep'], ['REPLAYDATASET_NUMBEROFPOLICIES', 'Number of social policies'],
  ['REPLAYDATASET_NUMBEROFWORKERS', 'Number of workers'], ['REPLAYDATASET_IMPROVEDTILES', 'Improved tiles'], ['REPLAYDATASET_WORKEDTILES', 'Worked tiles'],
  ['REPLAYDATASET_MILITARYMIGHT', 'Military might'],
].map(([value, label]) => ({ value: value!, label: label! }));

/** Words of the keys whose game names are not a letter, digit or F-key (CvInfos.cpp 181-290). */
const KEY_WORDS: Readonly<Record<string, string>> = {
  ESCAPE: 'Escape', MINUS: 'Minus (-)', EQUALS: 'Equals (=)', BACKSPACE: 'Backspace', TAB: 'Tab', LBRACKET: 'Left bracket ([)', RBRACKET: 'Right bracket (])',
  RETURN: 'Enter', LCONTROL: 'Left Ctrl', SEMICOLON: 'Semicolon (;)', APOSTROPHE: 'Apostrophe (\')', GRAVE: 'Backtick (`)', LSHIFT: 'Left Shift',
  BACKSLASH: 'Backslash (\\)', COMMA: 'Comma (,)', PERIOD: 'Full stop (.)', SLASH: 'Slash (/)', RSHIFT: 'Right Shift', NUMPADSTAR: 'Numpad *', LALT: 'Left Alt',
  SPACE: 'Space', CAPSLOCK: 'Caps Lock', NUMLOCK: 'Num Lock', SCROLL: 'Scroll Lock', NUMPADMINUS: 'Numpad -', NUMPADPLUS: 'Numpad +', NUMPADPERIOD: 'Numpad .',
  NUMPADEQUALS: 'Numpad =', AT: 'At (@)', UNDERLINE: 'Underscore (_)', COLON: 'Colon (:)', NUMPADENTER: 'Numpad Enter', RCONTROL: 'Right Ctrl',
  VOLUMEDOWN: 'Volume down', VOLUMEUP: 'Volume up', NUMPADCOMMA: 'Numpad ,', NUMPADSLASH: 'Numpad /', SYSRQ: 'Print Screen', RALT: 'Right Alt', PAUSE: 'Pause',
  HOME: 'Home', UP: 'Up arrow', PGUP: 'Page Up', LEFT: 'Left arrow', RIGHT: 'Right arrow', END: 'End', DOWN: 'Down arrow', PGDN: 'Page Down',
  INSERT: 'Insert', DELETE: 'Delete',
};

/** The keys the game knows (CvHotKeyInfo::GetHotKeyInt, CvInfos.cpp 168-290: any other name is no key), in words. */
export const KEYS: readonly Option[] = [
  'ESCAPE', ...'0123456789'.split(''), 'MINUS', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), 'EQUALS', 'BACKSPACE', 'TAB', 'LBRACKET', 'RBRACKET', 'RETURN',
  'LCONTROL', 'SEMICOLON', 'APOSTROPHE', 'GRAVE', 'LSHIFT', 'BACKSLASH', 'COMMA', 'PERIOD', 'SLASH', 'RSHIFT', 'NUMPADSTAR', 'LALT', 'SPACE', 'CAPSLOCK',
  ...Array.from({ length: 10 }, (_, i) => `F${i + 1}`), 'NUMLOCK', 'SCROLL', ...['7', '8', '9'].map((d) => `NUMPAD${d}`), 'NUMPADMINUS',
  ...['4', '5', '6'].map((d) => `NUMPAD${d}`), 'NUMPADPLUS', ...['1', '2', '3', '0'].map((d) => `NUMPAD${d}`), 'NUMPADPERIOD', 'F11', 'F12', 'NUMPADEQUALS',
  'AT', 'UNDERLINE', 'COLON', 'NUMPADENTER', 'RCONTROL', 'VOLUMEDOWN', 'VOLUMEUP', 'NUMPADCOMMA', 'NUMPADSLASH', 'SYSRQ', 'RALT', 'PAUSE', 'HOME', 'UP', 'PGUP',
  'LEFT', 'RIGHT', 'END', 'DOWN', 'PGDN', 'INSERT', 'DELETE',
].map((k) => ({ value: `KB_${k}`, label: KEY_WORDS[k] ?? (/^NUMPAD\d$/.test(k) ? `Numpad ${k.slice(6)}` : k) }));

/** A button picture to borrow: the picture of one of the game's action buttons (a unit command, order, worker action…). */
export const BUTTON_PICTURES: readonly { value: string; label: string; values: Record<string, string | number> }[] = (() => {
  const seen = new Set<string>();
  const out: { value: string; label: string; values: Record<string, string | number> }[] = [];
  for (const b of DB_ACTION_BUTTONS) {
    const key = `${b.atlas}:${b.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Two actions of one name with pictures of their own: the worker's order and its automatic one ("Build").
    const named = (what: string) => `The ${what}${b.label.toLowerCase()} button’s`;
    const label = out.some((o) => o.label === named('')) && b.type.startsWith('AUTOMATE_') ? named('automatic ') : named('');
    out.push({ value: key, label, values: { IconAtlas: b.atlas, IconIndex: b.index } });
  }
  return out;
})();

export { CURSORS };
