/**
 * The game's mouse pointers (Cursors), in words: the pointer an interface mode shows while choosing a tile
 * (InterfaceModes.CursorType, set by InGame.lua 825-845). Their files are the game's own (encyclopedia-and-screens.md Part 5).
 */
export const CURSORS: readonly { value: string; label: string }[] = [
  ['CURSOR_DEFAULT', 'The usual pointer'], ['CURSOR_BUSY', 'Busy'], ['CURSOR_PING', 'Ping'], ['CURSOR_GO_TO', 'Go to'], ['CURSOR_ROUTE_TO', 'Build a road to'],
  ['CURSOR_AIRLIFT', 'Airlift'], ['CURSOR_NUKE', 'Nuclear strike'], ['CURSOR_AIRSTRIKE', 'Air strike'], ['CURSOR_RECON', 'Reconnaissance'],
  ['CURSOR_PARADROP', 'Paradrop'], ['CURSOR_AIRBOMB', 'Bombing'], ['CURSOR_REBASE', 'Rebase'], ['CURSOR_MOVE', 'Move'], ['CURSOR_SPLITV', 'Split up and down'],
  ['CURSOR_SPLITH', 'Split left and right'], ['CURSOR_SIZEV', 'Resize up and down'], ['CURSOR_SIZEH', 'Resize left and right'], ['CURSOR_SIZENE', 'Resize diagonally (north-east)'],
  ['CURSOR_SIZENW', 'Resize diagonally (north-west)'], ['CURSOR_SIZEALL', 'Resize every way'], ['CURSOR_LINK', 'Link'], ['CURSOR_GRIP', 'Grip'],
  ['CURSOR_EDIT', 'Edit'], ['CURSOR_GOLD', 'Gold (buying)'], ['CURSOR_GIFT', 'Gift'],
].map(([value, label]) => ({ value: value!, label: label! }));
