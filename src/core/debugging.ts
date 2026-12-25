/**
 * Built-in debugging guide for mods this tool produces.
 *
 * Civ V fails quietly: a mod can load with no error yet do nothing in-game,
 * because a yield is a no-op, a clone source ships with a DLC the player lacks,
 * or a database statement was rejected and logged rather than surfaced. This
 * module lists such symptoms with likely causes and what to check, for the app and
 * for docs/debugging.md.
 *
 * Effect-specific no-ops are derived from the method registry's own
 * `limitations`, so the guide can't drift from what the generator actually
 * emits. Kept React/Electron-free like the rest of core.
 */

import { METHOD_CATALOG } from './methodCatalog';

interface DebugCheck {
  /** The underlying cause, in plain terms. */
  cause: string;
  /** What to do about it. */
  fix: string;
}

interface DebugTopic {
  /** Stable id, e.g. 'mod-not-listed'. */
  id: string;
  /** The in-game symptom a user would search for. */
  symptom: string;
  /** Why it happens, one or two sentences. */
  explanation: string;
  checks: DebugCheck[];
}

/**
 * How to turn on the game's logs, as steps a beginner can follow: the
 * settings file (config.ini) and the log files are each named and explained
 * once. Almost every "it loaded but did nothing" case is explained by
 * Database.log. The Proton folder is apart, for the app to fold away.
 */
export const LOGGING_HELP = {
  heading: 'It loaded but does not work? Turn on the game’s logs first.',
  intro: 'Civilization V can write down what went wrong while loading a mod, in files called logs. It does so only once logging is turned on, which you do once:',
  steps: [
    'Close Civilization V.',
    'Open the game’s own folder for your settings and mods. On Windows it is Documents › My Games › Sid Meier’s Civilization 5. With the game made for Linux, it is the hidden folder .local/share/Aspyr/Sid Meier’s Civilization 5 in your home folder. Your MODS folder is in it too.',
    'In that folder, open config.ini with a plain text editor (such as Notepad on Windows). config.ini holds the game’s settings.',
    'Find the line LoggingEnabled = 0, change the 0 to 1, and save the file.',
    'Start the game and make the problem happen again.',
    'Open the Logs folder, in that same folder, and read the logs below. Each one is a text file.',
  ],
  keyLogs: [
    'Database.log: every line of a mod the game refused, with the reason. Look here first.',
    'Modding.log and xml.log: files of a mod the game could not read while loading it.',
  ],
  proton: {
    summary: 'If you play on Linux with Proton',
    text: 'The game then keeps its folder inside Steam’s own: in your Steam library, steamapps › compatdata › 8930 › pfx › drive_c › users › steamuser › Documents › My Games › Sid Meier’s Civilization 5. Everything above happens in that folder.',
  },
};

/** The topic under which the app lists the notes on each effect (`effectNoopNotes`). */
export const EFFECT_NOOP_TOPIC = 'effect-noop';

export const DEBUG_TOPICS: DebugTopic[] = [
  {
    id: 'mod-not-listed',
    symptom: "My mod doesn’t appear in the Mods menu",
    explanation:
      'Civilization V lists only the mods it finds, each in its own folder, directly inside the MODS folder. A folder in the wrong place, or one folder too deep, is the usual cause.',
    checks: [
      {
        cause: 'The mod folder is in the wrong place, or one folder too deep.',
        fix: 'Put the folder export made (named after your mod and its version, like My Mod (v 1)) straight inside MODS, not inside another folder of its own.',
      },
      {
        cause: 'The mod’s files were changed by hand, and the game can no longer read them.',
        fix: 'Export again from 5CAM instead of changing the files by hand. The game skips a mod it cannot read, without saying so.',
      },
    ],
  },
  {
    id: 'changes-not-applied',
    symptom: 'The mod is ticked but nothing changed in the game',
    explanation:
      'A mod’s changes are made when a game is set up with the mod on. A game set up another way, an existing save, or one refused line can leave them out.',
    checks: [
      {
        cause: 'The game was not set up from the Mods screen.',
        fix: 'In Mods, tick the mod, choose Next, then set up the game from that screen.',
      },
      {
        cause: 'You loaded an existing save instead of starting a new game.',
        fix: 'Start a new game with the mod on. Most changes take effect from game setup.',
      },
      {
        cause: 'One line of the mod was refused, and part of the mod with it.',
        fix: 'Turn on logging (above) and read Database.log: the first error names the item. Fix it here and export again. In a file ending in .sql, what comes after the refused line is left out; a file ending in .xml is probably left out whole.',
      },
      {
        cause: '“Games saved with this mod need it to load” was unticked.',
        fix: 'In Mod properties, under “Saved games”, keep “Games saved with this mod need it to load” ticked, as it starts: everything 5CAM makes changes the game, and the game must know it.',
      },
    ],
  },
  {
    id: 'tooltip-old-numbers',
    symptom: 'My change works, but the tooltip still shows the old numbers',
    explanation:
      'The game’s own description of an item is separate text. Changing a number does not rewrite it.',
    checks: [
      {
        cause: 'The game’s own description text is not changed by a change to its numbers.',
        fix: 'In the change, write a “New description” that says what it does now, for example “Walls now give +8 defence.”',
      },
    ],
  },
  {
    id: 'civ-missing-in-setup',
    symptom: 'My new civilization is missing from the game-setup list',
    explanation:
      'A civilization needs all its parts and text to load cleanly; a clash, or a missing expansion, leaves it out of setup.',
    checks: [
      {
        cause: 'Two items share the hidden name the game tells them apart by.',
        fix: '5CAM shows such a clash as an error before export: fix it (the error says how), then export again.',
      },
      {
        cause: 'The mod uses Brave New World content but does not require it.',
        fix: 'In Mod properties, under “What players need”, set Brave New World to “Automatic” or “Always require”.',
      },
    ],
  },
  {
    id: 'icons-pink',
    symptom: 'My icons show up pink, black, or blank',
    explanation:
      'The game draws icons from picture sheets the mod lists. A sheet that is not listed, or a picture that was not made, leaves the icon blank.',
    checks: [
      {
        cause: 'The mod was exported without its pictures, or the mod folder was changed by hand.',
        fix: 'Export again with the “Export to Civilization V” button (it includes the pictures); 5CAM makes and lists every picture itself.',
      },
    ],
  },
  {
    id: EFFECT_NOOP_TOPIC,
    symptom: 'A building or unit effect is there but seems to do nothing',
    explanation:
      'Many effects only act in a situation: a worked resource, a kind of tile, a specialist at work. Otherwise they do nothing, which is not a fault. An item the player’s game lacks (from a DLC) does nothing too.',
    checks: [
      {
        cause: 'The effect only acts in a situation the test city did not have.',
        fix: 'Check that the effect has something to act on: see the notes on each effect below.',
      },
      {
        cause: 'The item it is based on comes with a DLC or expansion the player does not have.',
        fix: 'In Mod properties, under “What players need”, set that DLC or expansion to “Automatic” or “Always require”, so nobody plays the mod without it. Or base the item on something of the base game.',
      },
    ],
  },
  {
    id: 'text-shows-key',
    symptom: 'In-game text shows as TXT_KEY_… instead of words',
    explanation:
      'Such a code on screen means the game found no words for that item: the mod’s text did not load, or the names no longer match.',
    checks: [
      {
        cause: 'The mod’s text did not load, often because an earlier error stopped it.',
        fix: 'Read Database.log for the first error and fix that item; once the file loads cleanly, the text shows.',
      },
      {
        cause:
          'Every name and description of the mod is missing. The game finds each text by a hidden name. One of this mod’s hidden names is already used by the game, so the game refused all of the mod’s texts. Database.log then has the line “columns Language, Tag are not unique”. A mod exported by an older 5CAM can have this.',
        fix: 'Open the project here: it now names the item to rename. Rename it and export again. You can also change the “Identifier prefix” in Mod properties instead: then choose “Keep the new prefix”, export, and start a new game, because games saved with the old prefix no longer load.',
      },
      {
        cause: 'The mod’s files were changed by hand, so a name no longer matches its text.',
        fix: 'Make every change in 5CAM and export again: renaming something here keeps its text in step.',
      },
    ],
  },
  {
    id: 'crash-on-load',
    symptom: 'The game crashes or hangs while loading',
    explanation:
      'A crash at loading is often a line the game cannot read, or a clash with something else ticked in the Mods screen. The logs often say which.',
    checks: [
      {
        cause: 'Something else ticked in the Mods screen changes the same items.',
        fix: 'In the Mods screen, untick everything except this mod and try again; if it then loads, tick the others back one at a time to find the one that clashes.',
      },
      {
        cause: 'A line of the mod stopped the game.',
        fix: 'Turn on logging (above) and read Database.log: the last lines name what failed. Fix that item here and export again.',
      },
    ],
  },
];

/**
 * Effect-specific no-op notes, derived from each catalogue method's own
 * `limitations` so they always match what the generator emits. Covers every
 * component-level effect (skipping always-on infrastructure like localisation
 * and project-scope .modinfo methods, which have no per-effect no-op). Used by
 * the "effect does nothing" topic.
 */
export function effectNoopNotes(): { ids: string[]; label: string; notes: string[] }[] {
  const out = new Map<string, { ids: string[]; label: string; notes: string[] }>();
  for (const m of METHOD_CATALOG.filter((x) => x.componentKinds.length > 0 && !x.infrastructure)) {
    // The same effect on each kind of item ("Uses its own words for the …") says the same: one note for them all.
    const words = m.id.startsWith('words.');
    const key = words ? `words:${m.limitations.join('\n')}` : m.id;
    const same = out.get(key);
    if (same) same.ids.push(m.id);
    else out.set(key, { ids: [m.id], label: words ? 'Uses its own words, such as a help text' : m.label, notes: m.limitations });
  }
  return [...out.values()];
}

/** Render the debugging guide as Markdown. Test-guarded against docs/debugging.md. */
export function renderDebuggingGuide(): string {
  const lines: string[] = [
    '<!-- Made from src/core/debugging.ts by `UPDATE_DOCS=1 npm test`: change the words there. -->',
    '',
    '# Troubleshooting',
    '',
    'Civilization V tends to fail quietly: a mod can load with no visible error and',
    'still do nothing, because an effect only acts in some situations, an item it is',
    'based on needs a DLC the player lacks, or one line was refused and only logged.',
    'This guide pairs each common symptom with its likely causes and what to check.',
    '',
    '## Turn on logging first',
    '',
    LOGGING_HELP.intro,
    '',
    ...LOGGING_HELP.steps.map((step, i) => `${i + 1}. ${step}`),
    '',
    ...LOGGING_HELP.keyLogs.map((l) => `- ${l}`),
    '',
    `**${LOGGING_HELP.proton.summary}:** ${LOGGING_HELP.proton.text}`,
    '',
  ];

  for (const topic of DEBUG_TOPICS) {
    lines.push(`## ${topic.symptom}`, '', topic.explanation, '');
    for (const c of topic.checks) {
      lines.push(`- **${c.cause}**`, `  ${c.fix}`);
    }
    lines.push('');
    if (topic.id === EFFECT_NOOP_TOPIC) {
      lines.push('### Notes on each effect', '');
      for (const e of effectNoopNotes()) {
        lines.push(`- **${e.label}**`);
        for (const n of e.notes) lines.push(`  - ${n}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}
