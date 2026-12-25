const projectPages = [
  { id: 'page:add', title: 'Add to your mod' },
  { id: 'page:rules', title: 'Game rules' },
  { id: 'page:media', title: 'Maps and media' },
  { id: 'page:tables', title: 'Look up the game' },
] as const;

export function projectPage(selection: string) {
  return projectPages.find(page => selection === page.id || selection.startsWith(page.id + ':'));
}
