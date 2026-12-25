import type { CitedValue, TableFields } from './types';

/** Timing per movement style and distance, read by CvUnitClasses.cpp 377–411. */
export const MOVEMENT_RATES_FIELDS: TableFields = {
  featured: ['Type', 'NumHexes'],
  tabs: [{ id: 'basics', label: 'Basics' }],
  hidden: [],
  groups: [{
    id: 'timing', label: 'Movement on the map', tab: 'basics', fold: 'open',
    numbers: [
      { column: 'TotalTime', label: 'Time for the move', hint: 'Seconds to show the whole move. Lower this to speed up the animation. On foot, two tiles take 1.2 seconds.', fraction: true, min: 0.001 },
      { column: 'EaseIn', label: 'Time to speed up', hint: 'How gradually the unit starts moving. Use 0 for an immediate start.', fraction: true, min: 0 },
      { column: 'EaseOut', label: 'Time to slow down', hint: 'How gradually the unit comes to a stop. Use 0 for an immediate stop.', fraction: true, min: 0 },
      { column: 'IndividualOffset', label: 'Delay between figures', hint: 'Stagger the figures in a unit. Use 0 to start them together.', fraction: true, min: 0 },
      { column: 'RowOffset', label: 'Delay between rows', hint: 'Stagger the rows of figures within the unit. Use 0 to start the rows together.', fraction: true, min: 0 },
      { column: 'CurveRoll', label: 'Lean on turns', hint: 'By its name, how far figures lean on a bend. Its exact effect is not known: check it in the game.', fraction: true },
      { column: 'PathSubdivision', label: 'Extra steps along the path', hint: 'By its name, how finely the path is drawn. Its exact effect is not known: check it in the game.', min: 0 },
    ],
  }],
};

export const CITED: CitedValue[] = [
  { table: 'MovementRates', type: 'BIPED', where: { NumHexes: 2 }, column: 'TotalTime', value: 1.2, hint: 'column:MovementRates.TotalTime' },
];
