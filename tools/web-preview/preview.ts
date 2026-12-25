/**
 * Web preview: runs the real renderer in an ordinary browser with a stub of the
 * preload bridge, so the interface can be seen and screenshotted without
 * Electron. Nothing is written anywhere: saves and exports are pretended.
 *
 *   npm run preview:web            (then open the address it prints)
 *   ?project=none                  start on the Welcome screen
 *   ?theme=dark|light              force a theme (otherwise the system setting)
 *
 * It loads tests/fixtures/examples/atlantis. Not part of the app build.
 */
import { dataUrlOf, previewSaveMedia } from './saveMedia';
import type { FiveCamApi, Theme } from '../../src/preload/api';
import type { ModProject } from '../../src/core/types';
import { loadProject } from '../../src/core/migrate';
import { defaultTypePrefix, newProject } from '../../src/core/factory';
import { projectFolderName } from '../../src/core/exportNames';
import { getExportProfile } from '../../src/core/exportProfiles';
import atlantis from '../../tests/fixtures/examples/atlantis/project.5cam.json';

const assetUrls = import.meta.glob('../../tests/fixtures/examples/atlantis/assets/*', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const params = new URLSearchParams(location.search);
const start = params.get('project') === 'none' ? null : { projectDir: '/examples/atlantis', project: loadProject(atlantis) as ModProject };

let home = '/preview/Documents';
let look: Theme = 'system';
let zipDir: string | null = null;

const api: FiveCamApi = {
  initialProject: async () => start,
  confirmProject: async () => {},
  onProjectOffered: () => () => {},
  onHistoryRequest: () => () => {},
  theme: async () => look,
  setTheme: async (theme) => { look = theme; document.documentElement.dataset.theme = theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme; },
  // A new project is made as the main process makes one (main/projectStore.ts): fresh properties, a new
  // Mod id, the prefix from the name. Copying the example's properties showed its summary and id.
  newProjectFolder: async (name, wishes) => ({ parent: home, folder: wishes?.itself ? home : `${home}/${projectFolderName(wishes?.called || name)}`, ...(home === '/preview/Mods' ? { empty: true } : {}), ...(wishes?.itself ? { itself: true } : {}) }),
  chooseProjectsHome: async () => { home = '/preview/Mods'; return true; },
  createProject: async (name, authors, folder) => ({ projectDir: folder, project: newProject(name, authors, { typePrefix: defaultTypePrefix(name) }) }),
  openProject: async () => start ?? { projectDir: '/examples/atlantis', project: loadProject(atlantis) as ModProject },
  saveProject: async () => {},
  saveMedia: previewSaveMedia((fileName, url) => { assetUrls[`../../tests/fixtures/examples/atlantis/assets/${fileName}`] = url; }),
  importAsset: async () => null,
  // A data URL, as the desktop gives: the picture preview reads its bytes. An example's own picture is an address here.
  readAssetDataUrl: async (_dir, fileName) => {
    const url = assetUrls[`../../tests/fixtures/examples/atlantis/assets/${fileName}`] ?? '';
    return !url || url.startsWith('data:') ? url : dataUrlOf(await (await fetch(url)).blob());
  },
  // The label of the profile chosen, as the main process reports it (main/exportService.ts).
  exportMod: async (_dir, project, profileId) => ({ modDir: `/preview/MODS/${project.properties.name} (v ${project.properties.version})`, fileCount: 39, warnings: [], explain: [], profile: getExportProfile(profileId).label }),
  detectModsFolders: async () => [],
  // The game's own words come from the user's install (src/main/civ5Game.ts); here there is none.
  leaderLines: () => Promise.resolve({ found: false as const, why: 'noBridge' as const }),
  inspectMod: async () => null,
  learnMod: async () => null,
  showFolder: async () => {},
  recentProjects: async () => [{ dir: '/examples/atlantis', name: 'Atlantis', available: true }],
  openRecentProject: async () => ({ projectDir: '/examples/atlantis', project: loadProject(atlantis) as ModProject }),
  forgetRecentProject: async () => {},
  closeProject: async () => {},
  exportFolder: async () => null,
  exportFolderPlace: async () => null,
  chooseExportFolder: async () => '/preview/MODS',
  zipFolder: async () => ({ dir: zipDir, there: true }),
  chooseZipFolder: async (toBuild) => ({ dir: (zipDir = toBuild ? null : '/preview/Desktop'), there: true }),
  onCloseRequest: () => () => {},
};
(window as unknown as { fiveCam: FiveCamApi }).fiveCam = api;

const theme = params.get('theme');
if (theme === 'dark' || theme === 'light') {
  // Write only on a difference: writing the same value would wake the observer again, forever.
  const set = () => { if (document.documentElement.dataset.theme !== theme) document.documentElement.dataset.theme = theme; };
  new MutationObserver(set).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  set();
}

await import('../../src/renderer/src/main');
