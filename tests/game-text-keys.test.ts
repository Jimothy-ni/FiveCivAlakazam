/**
 * The game's own text keys (src/core/schema/gameTextKeys.ts) and the check
 * that a mod never inserts one: Language_en_US's Tag is unique, so the insert
 * fails and the game drops the mod's whole GameText.xml. A unit named "Brute"
 * is UNIT_BRUTE, new to the game, but its name key TXT_KEY_UNIT_BRUTE is the
 * Barbarian Warrior's: the Type check passes and every text of the mod was lost.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newBelief, newBuilding, newCivilization, newPolicy, newProject, newPromotion, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { GAME_TEXT_KEYS_PACKED, GAME_TEXT_KEY_COUNT } from '../src/core/schema/gameTextKeys.generated';
import { decodeGameTextKeys, gameTextKeys, isGameTextKey } from '../src/core/schema/gameTextKeys';
import type { ModComponent, ModProject, TweakComponent } from '../src/core/types';
// @ts-expect-error: a plain .mjs script without type declarations
import { GAME_TEXT_KEYS_BUDGET, GAME_TEXT_KEYS_FILE, checkGameTextKeysBudget, encodeGameTextKeys, sortKeys } from '../tools/game-text-keys.mjs';
import { exportTableRows, exportTables } from './support/civ5dbReal';
import { applyUpdateFiles, freshRealDb, projectDatabaseState } from './support/civ5dbState';
import { namesEdit } from './support/lists';

const projectOf = (components: ModComponent[], typePrefix = ''): ModProject => {
  const p = newProject('Keys', 'Test', { typePrefix });
  p.components.push(...components);
  return p;
};
const keyErrors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error' && /gives its text (?:a label|labels) /.test(i.message) && /already uses for words of its own/.test(i.message));

describe('the game text key list', () => {
  const keys = gameTextKeys();

  it('holds every English key of the base game, Gods and Kings, Brave New World and the DLC', () => {
    expect(keys.size).toBe(GAME_TEXT_KEY_COUNT);
    expect(keys.size).toBeGreaterThan(24000);
    for (const key of [
      'TXT_KEY_UNIT_BRUTE', // base: the Barbarian Warrior's name
      'TXT_KEY_CIV_AMERICA_DESC', // base
      'TXT_KEY_CITY_NAME_WASHINGTON', // base
      'TXT_KEY_CIV_CELTS_DESC', // Gods and Kings
      'TXT_KEY_CIV_ZULU_DESC', // Brave New World
      'TXT_KEY_TRAIT_BOER', // Brave New World scenario (Scramble for Africa)
      'TXT_KEY_CIV_MONGOL_DESC', // DLC_01 (Mongolia)
      'TXT_KEY_CIV_POLYNESIA_DESC', // DLC_03 (Polynesia)
      'TXT_KEY_CIV_BABYLON_DESC', // DLC_Deluxe (Babylon)
    ]) {
      expect(isGameTextKey(key), key).toBe(true);
    }
    expect(isGameTextKey('TXT_KEY_UNIT_KEYS_BRUTE')).toBe(false);
  });

  it('leaves out only keys the game names in a table but never writes a text for', () => {
    const missing = new Set<string>();
    for (const name of exportTables(/./)) for (const r of exportTableRows(name).slice(1)) for (const v of r) if (/^TXT_KEY_\w+$/.test(v) && !keys.has(v)) missing.add(v);
    // 235 keys the export's tables name have no text in any of the game's text files (checked by searching the
    // installed game): a unit class's TXT_KEY_UNIT_PROPHET, a season's TXT_KEY_SEASON_WINTER, a
    // concept's TXT_KEY_WORLDCONGRESS. The game has no text row for them, so a mod inserting one does not clash.
    expect(missing.size).toBe(235);
    for (const k of ['TXT_KEY_UNIT_PROPHET', 'TXT_KEY_SEASON_WINTER', 'TXT_KEY_WORLDCONGRESS']) expect(missing.has(k), k).toBe(true);
    // Every kind of name key the export names is there: units, buildings, civilizations, leaders, techs, policies.
    for (const k of ['TXT_KEY_UNIT_WARRIOR', 'TXT_KEY_BUILDING_MONUMENT_DESC', 'TXT_KEY_CIV_ROME_DESC', 'TXT_KEY_LEADER_AUGUSTUS', 'TXT_KEY_TECH_WRITING_TITLE', 'TXT_KEY_POLICY_LIBERTY_HELP']) expect(keys.has(k), k).toBe(true);
  });

  it('decodes to exactly what the encoder was given', () => {
    const list = decodeGameTextKeys(GAME_TEXT_KEYS_PACKED);
    expect(list).toEqual(sortKeys(list));
    expect(encodeGameTextKeys(list)).toEqual([...GAME_TEXT_KEYS_PACKED]);
    const sample = ['TXT_KEY_A', 'TXT_KEY_AB', 'TXT_KEY_AB_C', 'TXT_KEY_B', `TXT_KEY_${'X'.repeat(80)}`, `TXT_KEY_${'X'.repeat(80)}1`];
    expect(decodeGameTextKeys(encodeGameTextKeys(sample))).toEqual(sample);
    expect(() => encodeGameTextKeys(['TXT_KEY_lower'])).toThrow(/not a text key/);
  });

  it('keeps the generated file within its size budget', () => {
    const text = readFileSync(join(__dirname, '..', GAME_TEXT_KEYS_FILE), 'utf8');
    expect(checkGameTextKeysBudget(text)).toEqual([]);
    expect(checkGameTextKeysBudget(text + 'x'.repeat(GAME_TEXT_KEYS_BUDGET))[0]).toMatch(/over its budget/);
  });
});

describe('a mod never inserts a game text key', () => {
  it('a unit named "Brute" is refused: its name key is the Barbarian Warrior\'s', () => {
    const unit = newUnit('Brute');
    const p = projectOf([unit]);
    expect(generateMod(p).newTextKeys!.map((k) => k.tag)).toContain('TXT_KEY_UNIT_BRUTE');
    const errors = keyErrors(p);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ componentId: unit.id, field: 'name' });
    expect(errors[0]!.message).toContain('TXT_KEY_UNIT_BRUTE');
    expect(errors[0]!.message).toMatch(/Rename it, or set an identifier prefix in Mod properties/);
    expect(errors[0]!.message).toMatch(/every name and description in the mod would be missing/);
  });

  it('the database shows why: the insert fails and the game loses the whole text file', () => {
    // Applied as the game would, past the validation that now refuses it.
    const files = generateMod(projectOf([newUnit('Brute')])).files.filter((f) => f.updateDatabase).map(({ path, content }) => ({ path, content }));
    const db = freshRealDb();
    try {
      const errors = applyUpdateFiles(db, files);
      expect(errors).toEqual([expect.objectContaining({ file: 'XML/GameText.xml', message: expect.stringMatching(/UNIQUE constraint failed: Language_en_US\.Tag/) })]);
      expect(db.prepare(`SELECT Text FROM Language_en_US WHERE Tag = 'TXT_KEY_UNIT_BRUTE_HELP'`).all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('says it in plain words: a label the game files words under, the key itself only for modders', () => {
    const [error] = keyErrors(projectOf([newUnit('Brute')]));
    expect(error!.message).toMatch(/^“Brute”: its name gives its text a label \(the code the game files words under\) that the game already uses for words of its own \(Modders: TXT_KEY_UNIT_BRUTE\)\./);
    expect(error!.message).not.toMatch(/text key/);
  });

  it('an exported item (its database name fixed) is told the prefix or Duplicate first, not to rename it', () => {
    const unit = { ...newUnit('Brute'), dbName: 'BRUTE' };
    const [error] = keyErrors(projectOf([unit]));
    expect(error!.message).toMatch(/Renaming it no longer changes this: the name the game knows it by was fixed when the mod was first exported\. Set the identifier prefix in Mod properties and choose “Keep the new prefix”, or use Duplicate, give the copy a new name and delete this one\./);
    expect(error!.message).not.toMatch(/Rename it[,. ]/);
    // An exported civilization's ability: the fix names the ability.
    const civ = newCivilization('Keyland');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Keyton']) };
    civ.ext.ability = { ...civ.ext.ability, name: 'Boer', dbName: 'BOER' };
    const [traitError] = keyErrors(projectOf([civ], 'KEY'));
    expect(traitError).toBeUndefined(); // the prefix is in the frozen Type too: TRAIT_KEY_BOER
    const [noPrefix] = keyErrors(projectOf([civ]));
    expect(noPrefix!.message).toMatch(/Renaming the unique ability no longer changes this.*Set the identifier prefix/);
    // The same for a Type the game already has.
    const warrior = { ...newUnit('Warrior'), dbName: 'WARRIOR' };
    const typeError = validateProject(projectOf([warrior])).find((i) => i.componentId === warrior.id && i.message.includes('UNIT_WARRIOR'))!;
    expect(typeError.message).toMatch(/Renaming it no longer changes this/);
    expect(typeError.message).toMatch(/use Duplicate/);
    const fresh = newUnit('Warrior');
    expect(validateProject(projectOf([fresh])).find((i) => i.componentId === fresh.id && i.message.includes('UNIT_WARRIOR'))!.message).toMatch(/Set an identifier prefix in Mod properties \(or rename it\)/);
  });

  it('a Type clash hides only the label clashes made from that Type: an ability\'s clash shows at once', () => {
    const civ = newCivilization('America'); // CIVILIZATION_AMERICA is the game's
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Keyton']) };
    civ.ext.leader.name = 'Key Leader';
    civ.ext.ability.name = 'Boer'; // TXT_KEY_TRAIT_BOER: a game label, from a Type of its own
    const p = projectOf([civ]);
    expect(validateProject(p).some((i) => i.componentId === civ.id && i.message.includes('CIVILIZATION_AMERICA'))).toBe(true);
    const errors = keyErrors(p);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ componentId: civ.id, field: 'ext.ability.name' });
    expect(errors[0]!.message).toContain('TXT_KEY_TRAIT_BOER');
    // The civ's own labels (TXT_KEY_CIVILIZATION_AMERICA…, its spies' TXT_KEY_SPY_NAME_AMERICA_0) come from the clashing Type.
    expect(errors[0]!.message).not.toMatch(/AMERICA/);
  });

  it('with an identifier prefix the same unit is fine', () => {
    expect(keyErrors(projectOf([newUnit('Brute')], 'KEY'))).toEqual([]);
  });

  it('every kind that makes keys is covered, and Go to opens the box the key comes from', () => {
    const building = newBuilding('Academy'); // TXT_KEY_BUILDING_ACADEMY: the game's Academy is an improvement
    const resource = newResource('Bananas'); // TXT_KEY_RESOURCE_BANANAS (the game's is RESOURCE_BANANA)
    const tech = newTechnology('Calculus'); // TXT_KEY_TECH_CALCULUS_HELP and others: the game’s tech is TECH_CALCULUS's text, kept from an old tree
    const promotion = newPromotion('Discipline');
    const policy = newPolicy('Barter System'); // POLICY_BARTER_SYSTEM is no game Type, but TXT_KEY_POLICY_BARTER_SYSTEM_HELP is a game text
    const belief = newBelief('Hajj'); // TXT_KEY_BELIEF_HAJJ, a scenario's belief // TXT_KEY_PROMOTION_DISCIPLINE
    const civ = newCivilization('Keyland');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Keyton']) };
    civ.ext.ability.name = 'Boer'; // TXT_KEY_TRAIT_BOER, the Scramble for Africa scenario's
    const p = projectOf([building, resource, tech, promotion, policy, belief, civ]);
    const errors = keyErrors(p);
    const on = (c: ModComponent) => errors.filter((e) => e.componentId === c.id);
    expect(on(building)[0]!.message).toContain('TXT_KEY_BUILDING_ACADEMY');
    expect(on(resource)[0]!.message).toContain('TXT_KEY_RESOURCE_BANANAS');
    expect(on(tech)[0]!.message).toContain('TXT_KEY_TECH_CALCULUS_HELP');
    expect(on(policy)[0]!.message).toContain('TXT_KEY_POLICY_BARTER_SYSTEM_HELP');
    expect(on(belief)[0]!.message).toContain('TXT_KEY_BELIEF_HAJJ');
    expect(on(promotion)[0]!.message).toContain('TXT_KEY_PROMOTION_DISCIPLINE');
    expect(on(civ)[0]).toMatchObject({ field: 'ext.ability.name' });
    expect(on(civ)[0]!.message).toMatch(/its unique ability’s name gives its text labels \(the codes the game files words under\) that the game already uses for words of its own \(Modders: TXT_KEY_TRAIT_BOER and TXT_KEY_TRAIT_BOER_SHORT\)/);
    expect(on(civ)[0]!.message).toMatch(/Rename the unique ability/);
  });

  it('a change rewriting a game text on purpose (deleted first) is not refused', () => {
    const t: TweakComponent = { ...newTweak('Honor change'), name: 'Honor change', area: 'policyBranch', row: { existing: 'POLICY_BRANCH_HONOR' }, texts: { Description: 'Glory', Help: 'Fighting pays.' } };
    const p = projectOf([t]);
    const xml = generateMod(p).files.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(xml).toContain('<Delete Tag="TXT_KEY_POLICY_BRANCH_HONOR_CAP"/>');
    expect(generateMod(p).newTextKeys!.map((k) => k.tag)).not.toContain('TXT_KEY_POLICY_BRANCH_HONOR_CAP');
    expect(keyErrors(p)).toEqual([]);
    expect(projectDatabaseState(p).errors).toEqual([]);
  });

  it('a name that is already a game Type gets the Type error only, not a second one for its keys', () => {
    const unit = newUnit('Warrior');
    const p = projectOf([unit]);
    expect(validateProject(p).some((i) => i.componentId === unit.id && i.message.includes('UNIT_WARRIOR'))).toBe(true);
    expect(keyErrors(p)).toEqual([]);
  });
});
