// A study from a folder: a study laid out as numbered folders of CSV files
// under each snapshot's date, with an index at the folder's root that lists
// every snapshot and every table:
//
//   index.json
//   snapshots/<YYYY-MM-DD>/<folder path>/<Table>.csv
//
// This module is the one place that knows the index's shape
// (docs/FOLDER_STUDY.md): the folders and the order they come in, the format
// string, what an index must hold, and how a table's file is found from it. The reader below reads a folder with it, and
// scripts/folder-study-lib.mjs writes one with it, so the two cannot drift.
//
// The index is provisional: its format string says which shape it is, and a
// change to the shape changes the string. Nothing here computes a statistic: a
// table is read as text and handed on as it is.

/** The index's format string: the one shape this reader knows. */
export const FOLDER_STUDY_FORMAT = 'study.portfolio/index/1';

/** The index's file name, at the study folder's root. */
export const INDEX_FILE = 'index.json';

/**
 * The study folder's leaf folders, in layout order: each an id, its path under
 * the study folder, and the name a reader sees. An index may list any of them.
 * A writer leaves out a folder with no tables, and a folder an index does not
 * list is absent from the study. The reader knows a folder by its path: it
 * shows its own id and name for it, whatever id and label the index gives.
 */
export const FOLDERS = Object.freeze(
  [
    { id: 'raw', path: '1_raw', label: '1 Raw' },
    { id: 'sdtm', path: '2_standard/2_1_sdtm', label: '2.1 SDTM' },
    { id: 'operations', path: '2_standard/2_2_operations', label: '2.2 Operations' },
    { id: 'adam', path: '3_adam', label: '3 ADaM' },
    { id: 'ard', path: '4_reporting/4_1_ard', label: '4.1 ARD' },
    { id: 'metrics', path: '4_reporting/4_2_metrics', label: '4.2 Metrics' },
    { id: 'results', path: '4_reporting/4_3_results', label: '4.3 Results' },
    { id: 'displays', path: '5_displays', label: '5 Displays' }
  ].map((folder) => Object.freeze(folder))
);

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.length > 0;
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SHA256 = /^[0-9a-f]{64}$/;
// A table's file is a plain name in its folder: no folder of its own, no way out of it.
const TABLE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/**
 * How much one snapshot may hold for the reader to read it (docs/FOLDER_STUDY.md).
 * Provisional, like the index: every table of a snapshot is read when the study
 * opens, so these keep a page from being asked to hold more than it can.
 */
export const MAX_TABLES = 500;
/** The most bytes one table may be, by its index. */
export const MAX_TABLE_BYTES = 64 * 1024 * 1024;
/** The most bytes one snapshot's tables may be together, by its index. */
export const MAX_SNAPSHOT_BYTES = 256 * 1024 * 1024;
/** How many tables the reader asks for at a time. */
export const FETCH_AT_ONCE = 6;

/** A table's file name in its folder: its id, as a CSV file. */
export const tableFile = (id) => `${id}.csv`;

/** A table's path under the study folder, in one snapshot and one folder. */
export const tablePath = (date, folder, table) => `snapshots/${date}/${folder.path}/${table.file}`;

/**
 * Make an index, in the shape this module knows.
 * @param {Object} study The study.
 * @param {string} study.studyId The study's id.
 * @param {string} study.name The study's name.
 * @param {string} study.note Where the tables came from, in a sentence or two.
 * @param {Array<{date: string, tables: Object<string, Object[]>}>} study.snapshots Each snapshot, oldest first: its date, as YYYY-MM-DD, and each folder's tables keyed by the folder's id, each `{id, sourceId, label, rows, columns, bytes, sha256}`, `columns` being the column names in file order. A folder with none may be left out.
 * @returns {Object} The index. A folder with no tables is left out of it, and
 *   a table's `source_id` is written only when it differs from its `id`.
 */
export function makeIndex({ studyId, name, note, snapshots }) {
  return {
    format: FOLDER_STUDY_FORMAT,
    study_id: studyId,
    name,
    source: { note },
    snapshots: snapshots.map(({ date, tables }) => ({
      date,
      folders: FOLDERS.filter((folder) => (tables[folder.id] || []).length).map((folder) => ({
        id: folder.id,
        path: folder.path,
        label: folder.label,
        tables: tables[folder.id].map((table) => ({
          id: table.id,
          file: tableFile(table.id),
          label: table.label,
          rows: table.rows,
          columns: table.columns,
          bytes: table.bytes,
          sha256: table.sha256,
          // Written only where the table was renamed: a missing one is its id.
          ...(table.sourceId !== undefined && table.sourceId !== table.id
            ? { source_id: table.sourceId }
            : {})
        }))
      }))
    }))
  };
}

/** What is wrong with one snapshot's list of folders. */
function foldersProblems(date, folders) {
  const problems = [];
  if (!Array.isArray(folders)) return [`its snapshot ${date} has no list of folders.`];
  const known = new Map(FOLDERS.map((folder) => [folder.path, folder]));
  const seenFolders = new Set();
  const seenTables = new Set();
  for (const folder of folders) {
    if (!isRecord(folder) || !known.has(folder.path)) {
      const named = isRecord(folder) ? String(folder.path) : 'not an object';
      problems.push(`its snapshot ${date} lists a folder that is not one of the eight (${named}).`);
      continue;
    }
    const where = `${date}/${folder.path}`;
    if (seenFolders.has(folder.path))
      problems.push(`its snapshot ${date} lists ${folder.path} twice.`);
    seenFolders.add(folder.path);
    if (!Array.isArray(folder.tables)) {
      problems.push(`its folder ${where} has no list of tables.`);
      continue;
    }
    for (const table of folder.tables) {
      if (!isRecord(table)) {
        problems.push(`a table in ${where} is not an object.`);
        continue;
      }
      const name = `${where}/${isText(table.id) ? table.id : '?'}`;
      if (typeof table.id !== 'string' || !TABLE_ID.test(table.id)) {
        problems.push(`a table in ${where} has no id that can name a file.`);
      } else if (seenTables.has(table.id)) {
        problems.push(`the table id ${table.id} is used twice in the snapshot ${date}.`);
      }
      seenTables.add(table.id);
      if (table.source_id !== undefined && !isText(table.source_id)) {
        problems.push(`the table ${name} gives a source_id that is not a name.`);
      }
      if (table.file !== tableFile(table.id)) {
        problems.push(`the table ${name} does not name its file as its id, a CSV file.`);
      }
      if (!isText(table.label)) problems.push(`the table ${name} has no label.`);
      if (!isCount(table.rows)) problems.push(`the table ${name} gives no count of rows.`);
      if (!Array.isArray(table.columns) || !table.columns.every(isText)) {
        problems.push(`the table ${name} does not list its columns by name.`);
      }
      if (!isCount(table.bytes)) problems.push(`the table ${name} gives no size in bytes.`);
      if (typeof table.sha256 !== 'string' || !SHA256.test(table.sha256)) {
        problems.push(`the table ${name} gives no sha256 checksum.`);
      }
    }
  }
  // A folder a snapshot does not list is absent from it: that is no problem.
  return problems;
}

/**
 * What is wrong with an index, as sentences a person can read; an empty list
 * means it has the shape this module knows.
 * @param {*} index The index, as parsed.
 * @returns {string[]} The problems.
 */
export function indexProblems(index) {
  if (!isRecord(index)) return ['it is not a JSON object.'];
  if (index.format === undefined) {
    return [`it names no format; this reader knows "${FOLDER_STUDY_FORMAT}".`];
  }
  if (index.format !== FOLDER_STUDY_FORMAT) {
    return [
      `it names the format "${String(index.format)}"; this reader knows "${FOLDER_STUDY_FORMAT}".`
    ];
  }
  const problems = [];
  if (!isText(index.study_id)) problems.push('it gives no study_id.');
  if (!isText(index.name)) problems.push('it gives no name.');
  if (!isRecord(index.source) || typeof index.source.note !== 'string') {
    problems.push('its source has no note.');
  }
  if (!Array.isArray(index.snapshots) || !index.snapshots.length) {
    problems.push('it lists no snapshots.');
    return problems;
  }
  let before = '';
  for (const snapshot of index.snapshots) {
    if (!isRecord(snapshot) || typeof snapshot.date !== 'string' || !DATE.test(snapshot.date)) {
      problems.push('a snapshot has no date written YYYY-MM-DD.');
      continue;
    }
    if (snapshot.date <= before) {
      problems.push(`its snapshots are not listed oldest first, one to a date (${snapshot.date}).`);
    }
    before = snapshot.date;
    problems.push(...foldersProblems(snapshot.date, snapshot.folders));
  }
  return problems;
}

/** A study folder's address, ending in one slash. */
const folderAddress = (base) => (String(base).endsWith('/') ? String(base) : `${base}/`);

/** The hex sha256 of some bytes with Web Crypto, or null where the browser has none. */
async function sha256Of(bytes) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle || typeof subtle.digest !== 'function') return null;
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Megabytes, for a sentence. */
const mib = (bytes) => `${bytes / (1024 * 1024)} MiB`;

/**
 * What in one snapshot is more than the reader reads (`MAX_TABLES`,
 * `MAX_TABLE_BYTES`, `MAX_SNAPSHOT_BYTES`), as a sentence; null when it is
 * within them. Read from the index alone, before any table is asked for.
 * @param {{date: string, folders: Object[]}} snapshot A snapshot of an index with no problems.
 * @returns {?string} The first limit it is over.
 */
export function snapshotOverLimits(snapshot) {
  const tables = snapshot.folders.flatMap((folder) => folder.tables);
  if (tables.length > MAX_TABLES) {
    return `its snapshot ${snapshot.date} lists ${tables.length} tables, and this reader reads at most ${MAX_TABLES}.`;
  }
  const big = tables.find((table) => table.bytes > MAX_TABLE_BYTES);
  if (big) {
    return `its table ${big.id} is ${big.bytes} bytes, and this reader reads a table of at most ${mib(MAX_TABLE_BYTES)}.`;
  }
  const total = tables.reduce((sum, table) => sum + table.bytes, 0);
  if (total > MAX_SNAPSHOT_BYTES) {
    return `its snapshot ${snapshot.date} is ${total} bytes in all, and this reader reads at most ${mib(MAX_SNAPSHOT_BYTES)}.`;
  }
  return null;
}

/**
 * Run a task on every item, at most `limit` at a time, answering in the items' order.
 * The first task to fail fails the whole, and no further task is started.
 */
async function inTurn(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const at = next;
      next += 1;
      try {
        results[at] = await task(items[at]);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Read a study from a folder: its index, then every table of one snapshot,
 * each checked against the index's size and checksum. Every table of the
 * snapshot is downloaded when the study opens, a few at a time: the tables
 * viewer is handed a study whole, so a table cannot yet be fetched only when
 * it is clicked. The index's limits are checked before any table is asked for.
 * @param {string} base The study folder's address, as the page reaches it.
 * @param {Object} [options]
 * @param {Function} [options.fetch] The fetch to read with; the page's own by default.
 * @param {?string} [options.date] The snapshot to read, as YYYY-MM-DD; the latest by default.
 * @returns {Promise<Object>} The study: `{name, studyId, date, dates, note, checked, folders, tables}`, its tables in layout order, each `{id, sourceId, label, group, file, text, rows, columns, about}`; `group` is its folder's name, and `sourceId` is its `id` where the index gives no `source_id`. `dates` lists every snapshot's date, oldest first. `folders` lists the folders the snapshot lists, in layout order. `checked` says whether the checksums could be checked here.
 * @throws {Error} With a sentence a person can read, when the index cannot be read or has the wrong shape, the snapshot asked for is not listed, the snapshot is over the reader's limits, a table is missing or cannot be read, or a table does not match the index.
 */
export async function readFolderStudy(base, { fetch: read = globalThis.fetch, date = null } = {}) {
  if (typeof read !== 'function') throw new Error('This page cannot read files: it has no fetch.');
  const root = folderAddress(base);
  const indexUrl = `${root}${INDEX_FILE}`;
  const ask = async (url, what) => {
    let response;
    try {
      response = await read(url);
    } catch (error) {
      throw new Error(
        `${what} could not be read: ${error && error.message ? error.message : error}`
      );
    }
    if (!response || !response.ok) {
      throw new Error(
        `${what} is missing from the study folder (${url} was answered with HTTP ${response ? response.status : 'nothing'}).`
      );
    }
    return response;
  };
  // An answer with nothing to read in it stops the read, as a missing file does.
  const bodyOf = async (response, kind, url, what) => {
    try {
      if (typeof response[kind] !== 'function') throw new Error('no body');
      return await response[kind]();
    } catch {
      throw new Error(`${what} could not be read: ${url} was answered with nothing to read.`);
    }
  };
  const indexWhat = `The study folder's index (${INDEX_FILE})`;
  const indexResponse = await ask(indexUrl, indexWhat);
  const indexText = await bodyOf(indexResponse, 'text', indexUrl, indexWhat);
  let index;
  try {
    index = JSON.parse(indexText);
  } catch {
    throw new Error(`${indexUrl} is not a study folder's index: it is not JSON.`);
  }
  const problems = indexProblems(index);
  if (problems.length) {
    throw new Error(`${indexUrl} is not a study folder's index this reader knows: ${problems[0]}`);
  }
  const dates = index.snapshots.map((snapshot) => snapshot.date);
  const snapshot = date
    ? index.snapshots.find((one) => one.date === date)
    : index.snapshots[index.snapshots.length - 1];
  if (!snapshot) {
    throw new Error(
      `The study folder has no snapshot of ${date}; its index lists ${dates.join(', ')}.`
    );
  }
  const over = snapshotOverLimits(snapshot);
  if (over) throw new Error(`${indexUrl} lists more than this reader reads: ${over}`);
  let checked = true;
  const byPath = new Map(snapshot.folders.map((folder) => [folder.path, folder]));
  // In the layout's order, whatever order the index lists them in; a folder
  // the snapshot does not list is left out. Its id and name are the layout's.
  const ordered = FOLDERS.filter((folder) => byPath.has(folder.path)).map((folder) => ({
    ...folder,
    tables: byPath.get(folder.path).tables
  }));
  const wanted = ordered.flatMap((folder) => folder.tables.map((table) => ({ folder, table })));
  const tables = await inTurn(wanted, FETCH_AT_ONCE, async ({ folder, table }) => {
    const where = tablePath(snapshot.date, folder, table);
    const url = `${root}snapshots/${snapshot.date}/${folder.path}/${encodeURIComponent(table.file)}`;
    const what = `The table ${table.id} (${where})`;
    const response = await ask(url, what);
    const bytes = new Uint8Array(await bodyOf(response, 'arrayBuffer', url, what));
    if (bytes.byteLength !== table.bytes) {
      throw new Error(
        `The table ${table.id} (${where}) does not match the index: it is ${bytes.byteLength} bytes, and the index says ${table.bytes}.`
      );
    }
    const sha256 = await sha256Of(bytes);
    if (sha256 === null) checked = false;
    else if (sha256 !== table.sha256) {
      throw new Error(
        `The table ${table.id} (${where}) does not match its checksum in the index: the file has changed since the index was written.`
      );
    }
    return {
      id: table.id,
      sourceId: table.source_id === undefined ? table.id : table.source_id,
      label: table.label,
      group: folder.label,
      file: table.file,
      text: new TextDecoder().decode(bytes),
      rows: table.rows,
      columns: table.columns,
      about: where
    };
  });
  return {
    name: index.name,
    studyId: index.study_id,
    date: snapshot.date,
    dates,
    note: index.source.note,
    checked,
    folders: ordered.map((folder) => ({
      id: folder.id,
      path: folder.path,
      label: folder.label,
      count: folder.tables.length
    })),
    tables
  };
}
