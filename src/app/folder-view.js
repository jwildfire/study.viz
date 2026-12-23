// Demo app: the studies a hosted page reads from a folder (docs/FOLDER_STUDY.md).
// Each is listed on the Studies view beside the demo studies, marked "Folder".
// Opening one reads its index and every table of its latest snapshot
// (folder-study.js), keeps its raw tables in the app as gsm's raw files are
// kept, so they are what the charts read, and shows the whole study in the
// tables viewer, its tables grouped by folder in layout order. A study with no
// raw tables still opens: the charts then have no file to read.
//
// The page (page.js) lists these with the studies its sources list; nothing
// here changes how any other study opens.

import { FOLDERS, readFolderStudy } from './folder-study.js';
import { plural } from './dom.js';

/** The kind a study read from a folder is listed as. */
export const FOLDER_KIND = 'Folder';

/** The id a folder study is listed and loaded under. */
export const folderStudyId = (study) => `folder:${study.id}`;

/**
 * What the page is told a study read from a folder is called, and what the
 * tables viewer is handed for it.
 * @param {Object} study The study as the page was given it: `{id, name, about, origin, base}`.
 * @param {Object} read The study as folder-study.js read it.
 * @returns {Object} The page's `named` for the study, with `folder`, the study the viewer shows, and `origin`, as the page was given it ('simulated' makes its downloads say so).
 */
export function folderNamed(study, read) {
  const filled = read.folders.filter((folder) => folder.count > 0).length;
  return {
    id: folderStudyId(study),
    name: study.name || read.name,
    kind: FOLDER_KIND,
    size: `${plural(read.tables.length, 'table')} · ${plural(filled, 'folder')}`,
    about: study.about || '',
    origin: typeof study.origin === 'string' ? study.origin : '',
    facts: [
      { label: 'Read from', value: `A study folder (${read.studyId})` },
      { label: 'Snapshot', value: read.date },
      {
        label: 'Tables',
        value: `${read.tables.length} in ${filled} of ${read.folders.length} folders`
      },
      {
        label: 'Checksums',
        value: read.checked ? 'Every table matches its index' : 'Not checked in this browser'
      }
    ],
    folder: { name: study.name || read.name, tables: read.tables }
  };
}

/**
 * The studies a page reads from a folder, as a list the page's Studies view
 * takes beside its sources' (page.js's `portfolio`).
 * @param {Array<{id: string, name: string, about?: string, origin?: string, base: string}>} studies Each study folder and where the page reaches it.
 * @param {{fetch?: Function}} [options] The fetch to read with; the page's own by default.
 * @returns {{list: Function}} `list(app)` answers as a source's `studies.list` does.
 */
export function folderStudies(studies, { fetch } = {}) {
  // What is on its way, and what did not open, each with the turn it was
  // chosen on (page.js's `choose`), as builder-view.js keeps them: each is said
  // only while it is still the last thing the reader chose, so a later choice
  // of any study, of any kind, clears it.
  let opening = null; // { say, last }
  let unopened = null; // { say, last }

  async function open(app, study) {
    let last = () => true;
    const mine = { say: `Opening ${study.name}…`, last: () => last() };
    opening = mine;
    unopened = null;
    last = app.choose();
    app.retag();
    app.redrawView('studies');
    let read = null;
    let failed = null;
    try {
      read = await readFolderStudy(study.base, fetch ? { fetch } : {});
    } catch (error) {
      failed = error || new Error('it could not be read.');
    }
    if (!last()) {
      // Another study was chosen while this one was read: it says nothing more.
      if (opening === mine) opening = null;
      return;
    }
    opening = null;
    if (failed) unopened = { say: `${study.name} did not open. ${failed.message || failed}`, last };
    else {
      const named = folderNamed(study, read);
      // Its raw tables (the 1_raw folder, if the index lists it) are kept as
      // gsm's raw files are; every table is in the viewer. With none, the
      // study is still the one in use (page.js's `inUse`).
      const raw = read.tables
        .filter((table) => table.group === FOLDERS[0].label)
        .map((table) => ({ name: table.file, text: table.text }));
      app.loadRaw(raw, { as: named });
      app.explore();
    }
    app.retag();
    app.redrawView('studies');
  }

  return {
    list(app) {
      return {
        studies: studies.map((study) => ({
          id: folderStudyId(study),
          name: study.name,
          kind: FOLDER_KIND,
          size: 'A study folder',
          about: study.about || '',
          open: () => open(app, study)
        })),
        busy: opening && opening.last() ? opening.say : '',
        problem: unopened && unopened.last() ? unopened.say : ''
      };
    }
  };
}
