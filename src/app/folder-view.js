// Demo app: the studies a hosted page reads from a folder (docs/FOLDER_STUDY.md).
// Each is listed on the Studies view beside the demo studies, marked "Folder".
// Opening one reads its index and every table of its latest snapshot
// (folder-study.js), keeps its raw tables in the app as gsm's raw files are
// kept, for the tabs that read raw data (RBQM), hands its analysis tables (the
// 3_adam folder) to the charts by a fixed rule on their ids (folder-charts.js),
// and shows the whole study in the tables viewer, its tables grouped by folder
// in layout order. A study with no 3_adam tables still opens: the charts then
// have no file to read.
//
// The page (page.js) lists these with the studies its sources list; nothing
// here changes how any other study opens. On the hosted page the list comes
// from the portfolio index (portfolio-index.js, at the address
// portfolio-config.js holds), with the bundled studies as its fallback.

import { FOLDERS, readFolderStudy } from './folder-study.js';
import { readPortfolio } from './portfolio-index.js';
import { plural } from './dom.js';
import { chartFilesOf, chartsReadSaid } from './folder-charts.js';
import { chartsNoteOf } from './studies.js';

/** The kind a study read from a folder is listed as. */
export const FOLDER_KIND = 'Folder';

/** The id a folder study is listed and loaded under. */
export const folderStudyId = (study) => `folder:${study.id}`;

/**
 * What the page is told a study read from a folder is called, and what the
 * tables viewer is handed for it.
 * @param {Object} study The study as the page was given it: `{id, name, about, origin, base}`.
 * @param {Object} read The study as folder-study.js read it.
 * @param {{files: Array, left: Array}} [placed] What the charts read of it (folder-charts.js), when already worked out.
 * @returns {Object} The page's `named` for the study, with `folder`, the study the viewer shows, `charts`, what the charts read of it (`{read, left, notes}`, `notes` the sentences to bear in mind as they are read, or null when they read none of it), and `origin`, as the page was given it ('simulated' makes its downloads say so).
 */
export function folderNamed(study, read, placed = chartFilesOf(read.tables)) {
  const filled = read.folders.filter((folder) => folder.count > 0).length;
  const charts =
    placed.files.length || placed.left.length
      ? {
          read: chartsReadSaid(placed.files),
          left: placed.left.map((one) => ({ ...one })),
          notes: chartsNoteOf(read.studyId)
        }
      : null;
  // What the charts read, what they leave out and why, and what to bear in
  // mind as they are read: after the four facts every folder study has.
  const chartFacts = charts
    ? [
        { label: 'Charts read', value: charts.read || 'None of its tables' },
        ...charts.left.map((one) => ({ label: 'Not charted', value: `${one.id}: ${one.why}` })),
        ...charts.notes.map((one) => ({ label: 'About the charts', value: one }))
      ]
    : [];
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
      },
      ...chartFacts
    ],
    charts,
    folder: { name: study.name || read.name, tables: read.tables }
  };
}

/**
 * Open a folder study when asked, and keep what is said while it opens and when
 * it does not: what is on its way, and what did not open, each with the turn
 * it was chosen on (page.js's `choose`), as builder-view.js keeps them. Each is
 * said only while it is still the last thing the reader chose, so a later
 * choice of any study, of any kind, clears it.
 * @param {Function} [fetch] The fetch to read with; the page's own by default.
 * @returns {{open: Function, busy: Function, problem: Function}} `open(app, study)`, and what to say now.
 */
function folderOpener(fetch) {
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
      const placed = chartFilesOf(read.tables);
      const named = folderNamed(study, read, placed);
      // Its raw tables (the 1_raw folder, if the index lists it) are kept as
      // gsm's raw files are, and its analysis tables are handed to the charts
      // in the domains the rule names, as two parts of one study: both, or
      // neither, since nothing is awaited between them. Every table is in the
      // viewer. With neither, the study is still the one in use (page.js's
      // `inUse`).
      const raw = read.tables
        .filter((table) => table.group === FOLDERS[0].label)
        .map((table) => ({ name: table.file, text: table.text }));
      app.loadRaw(raw, { as: named });
      app.loadPlaced(placed.files, { as: named });
      app.explore();
    }
    app.retag();
    app.redrawView('studies');
  }

  return {
    open,
    busy: () => (opening && opening.last() ? opening.say : ''),
    problem: () => (unopened && unopened.last() ? unopened.say : '')
  };
}

/** A bundled study's line on the Studies view. */
const bundledEntry = (app, opener, study) => ({
  id: folderStudyId(study),
  name: study.name,
  kind: FOLDER_KIND,
  size: 'A study folder',
  about: study.about || '',
  open: () => opener.open(app, study)
});

/**
 * The studies a page reads from a folder, as a list the page's Studies view
 * takes beside its sources' (page.js's `portfolio`).
 * @param {Array<{id: string, name: string, about?: string, origin?: string, base: string}>} studies Each study folder and where the page reaches it.
 * @param {{fetch?: Function}} [options] The fetch to read with; the page's own by default.
 * @returns {{list: Function}} `list(app)` answers as a source's `studies.list` does.
 */
export function folderStudies(studies, { fetch } = {}) {
  const opener = folderOpener(fetch);
  return {
    list(app) {
      return {
        studies: studies.map((study) => bundledEntry(app, opener, study)),
        busy: opener.busy(),
        problem: opener.problem()
      };
    }
  };
}

/** What the Studies view says while the portfolio index is read. */
export const PORTFOLIO_LOADING = 'Reading the list of folder studies…';

/** How long the portfolio index may take to arrive before the bundled list stands in. */
export const PORTFOLIO_TIME_LIMIT_MS = 10000;

/** Why the bundled list stands in when the index took longer than `PORTFOLIO_TIME_LIMIT_MS`. */
export const portfolioTooSlow = (address) =>
  `The portfolio index (${address}) took too long: it did not arrive within ${PORTFOLIO_TIME_LIMIT_MS / 1000} seconds.`;

/** Where a study's rows come from, in a sentence: the "simulated" marking step 1 settled on. */
export function originSaid(origin) {
  return origin === 'simulated' ? 'Simulated: every row is synthetic.' : `Origin: ${origin}.`;
}

/** A study's snapshot dates, in a sentence. */
export function datesSaid(dates) {
  if (!dates.length) return 'No snapshot dates listed.';
  return dates.length === 1 ? `Snapshot ${dates[0]}.` : `Snapshots ${dates.join(', ')}.`;
}

/** Why a listed study cannot be opened, in a sentence; '' when it can. */
export function unavailableSaid(study) {
  if (study.problem) return `Listed in the portfolio, but it cannot be opened: ${study.problem}`;
  if (!study.published) {
    return 'Listed in the portfolio, but its data is not published yet, so it cannot be opened.';
  }
  return '';
}

/**
 * The folder studies a portfolio index lists (portfolio-index.js), as a list
 * the page's Studies view takes beside its sources' (page.js's `portfolio`).
 * The index is read once, the first time the list is asked for; until it
 * arrives the list says it is being read (`loading`, drawn only where the list
 * is). It has `PORTFOLIO_TIME_LIMIT_MS` to arrive; after that the bundled list
 * stands in, and a late answer changes nothing. Each listed study shows its title,
 * phase, origin and snapshot dates; one whose data is published opens as a
 * bundled study does, and one that is not, or whose path is refused, is listed
 * with a sentence saying why it cannot be opened. When the index cannot be
 * read, the bundled studies are listed in its place, with one line saying so
 * and why: a failure never leaves the list without them.
 * @param {Array<{id: string, name: string, about?: string, origin?: string, base: string}>} bundled The bundled studies, as `folderStudies` takes them.
 * @param {Object} options
 * @param {string} options.address The portfolio index's address (portfolio-config.js).
 * @param {Function} [options.fetch] The fetch to read with; the page's own by default.
 * @returns {{list: Function, ready: Function}} `list(app)` answers as a source's `studies.list` does, with `loading` while the index is read and a `note` while the bundled list stands in; `ready()` is a promise of the read, settled either way (or at the time limit).
 */
export function portfolioFolderStudies(bundled, { address, fetch } = {}) {
  const opener = folderOpener(fetch);
  let state = 'idle'; // idle → loading → listed | fallback
  let listed = [];
  let reason = '';
  let reading = null;

  function start(app) {
    state = 'loading';
    let timer = null;
    const late = new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error(portfolioTooSlow(address))),
        PORTFOLIO_TIME_LIMIT_MS
      );
    });
    // Whichever settles first decides; the other, settling later, changes nothing.
    reading = Promise.race([readPortfolio(address, fetch ? { fetch } : {}), late])
      .then(
        (portfolio) => {
          listed = portfolio.studies;
          state = 'listed';
        },
        (error) => {
          reason = (error && error.message) || String(error);
          state = 'fallback';
        }
      )
      .finally(() => clearTimeout(timer));
    reading.then(() => {
      app.retag();
      app.redrawView('studies');
    });
  }

  function listedEntry(app, study) {
    const unavailable = unavailableSaid(study);
    const about = [
      study.phase ? `${study.phase}.` : '',
      originSaid(study.origin),
      datesSaid(study.dates)
    ]
      .filter(Boolean)
      .join(' ');
    const entry = {
      id: folderStudyId(study),
      name: study.title,
      kind: FOLDER_KIND,
      size: 'A study folder',
      about
    };
    if (unavailable) return { ...entry, unavailable };
    const opened = {
      id: study.id,
      name: study.title,
      about,
      origin: study.origin,
      base: study.base
    };
    return { ...entry, open: () => opener.open(app, opened) };
  }

  return {
    list(app) {
      if (state === 'idle') start(app);
      const studies =
        state === 'listed'
          ? listed.map((study) => listedEntry(app, study))
          : state === 'fallback'
            ? bundled.map((study) => bundledEntry(app, opener, study))
            : [];
      return {
        studies,
        busy: opener.busy(),
        // Said only where the list is drawn, never in place of another source's busy sentence.
        loading: state === 'loading' ? PORTFOLIO_LOADING : '',
        problem: opener.problem(),
        note:
          state === 'fallback'
            ? `The folder studies listed are the ones bundled with this page. ${reason}`
            : ''
      };
    },
    ready: () => reading || Promise.resolve()
  };
}
