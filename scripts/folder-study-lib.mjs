// A built study as a study folder (docs/FOLDER_STUDY.md): which folder each of
// study.builder's tables goes in and the name it takes there, and the files a
// folder is made of. The index's shape is src/app/folder-study.js's, the one
// module that knows it; this file only decides where each table goes.
//
// The same built study always makes the same bytes: tables keep the order the
// built study lists them in within each folder, the index is written with two
// spaces and a closing newline, and nothing records when it was made.

import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  INDEX_FILE,
  FOLDERS,
  indexProblems,
  makeIndex,
  tableFile,
  tablePath
} from '../src/app/folder-study.js';
import { FOLDER_STUDIES } from '../src/app/studies.js';

/** The six operations tables the contract renames to `Operations_<TABLE>`. */
const OPERATIONS = ['QUERY', 'DATAENT', 'DATACHG', 'SITE', 'COUNTRY', 'STUDY'];

/** The analysis tables that are results data: an ARD in all but shape. */
const ARD = ['Analysis_AESummary', 'Analysis_AESummaryByArm', 'Analysis_EfficacySummary'];

/**
 * Where one of study.builder's tables goes in a study folder, and its name
 * there. The choices docs/FOLDER_STUDY.md lists as flagged are marked `flag`.
 * @param {{table: string, name?: string, layer?: string}} table A built table: its name (`Raw_AE`), its file (`adsl.csv`) and its layer.
 * @returns {{folder: string, id: string, flag?: string}} The folder's id and the table's name in it.
 * @throws {Error} Naming the table, when it has no place in the layout.
 */
export function placeTable(table) {
  const name = String(table.table || '');
  let match;
  if (/^Raw_/.test(name)) return { folder: 'raw', id: name };
  if (/^SDTM_/.test(name)) return { folder: 'sdtm', id: name };
  if ((match = /^Mapped_(.+)$/.exec(name))) {
    if (OPERATIONS.includes(match[1]))
      return { folder: 'operations', id: `Operations_${match[1]}` };
    return { folder: 'operations', id: name, flag: 'a mapped table with no clear home' };
  }
  // study.builder's own ADaM tables: `ADaM_<NAME>`, the name upper-cased from the file's.
  if (/^ADaM_/.test(name) || table.layer === 'adam') {
    const stem = String(table.name || name.replace(/^ADaM_/, '')).replace(/\.csv$/i, '');
    return { folder: 'adam', id: `ADaM_${stem.replace(/^ADaM_/, '').toUpperCase()}` };
  }
  if (/^Admiral_/.test(name)) {
    return { folder: 'adam', id: name, flag: 'an admiral table kept under its own name' };
  }
  if (ARD.includes(name)) {
    return name === 'Analysis_EfficacySummary'
      ? { folder: 'ard', id: name, flag: 'an efficacy summary filed as results data' }
      : { folder: 'ard', id: name };
  }
  if (/^Analysis_kri\d+_Summary$/.test(name)) return { folder: 'metrics', id: name };
  if (/^Analysis_kri\d+_Input$/.test(name)) {
    return { folder: 'metrics', id: name, flag: 'a metric’s input filed beside its metric' };
  }
  if (/^Reporting_/.test(name)) return { folder: 'results', id: name };
  throw new Error(
    `The table ${name || '(with no name)'} has no place in a study folder: no rule in scripts/folder-study-lib.mjs says where it goes.`
  );
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/**
 * A built study (`study.builder/study/1`) as the files of a study folder: one
 * CSV file per table of its latest snapshot, and the index. Earlier snapshots
 * (`history`) are left out.
 * @param {Object} built The built study, as parsed.
 * @param {{note: string}} options What the index says the tables came from.
 * @returns {{index: Object, files: Array<{path: string, bytes: Buffer}>}} The index and every file, the index last, each path relative to the study folder.
 * @throws {Error} When the built study is not one, has no snapshot date, has a
 *   table with no text or no place, or would make an index the reader refuses.
 */
export function convertStudy(built, { note }) {
  if (!built || built.format !== 'study.builder/study/1' || !built.study) {
    throw new Error(
      'This is not a study study.builder built: its format is not study.builder/study/1.'
    );
  }
  const study = built.study;
  const date = study.snapshot_date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('This built study has no snapshot_date written YYYY-MM-DD.');
  }
  const tables = {};
  const files = [];
  const seen = new Set();
  const folderOf = new Map(FOLDERS.map((folder) => [folder.id, folder]));
  const placed = (study.layers || []).flatMap((layer) =>
    (layer.tables || []).map((table) => ({ table, where: placeTable(table) }))
  );
  for (const folder of FOLDERS) {
    for (const { table, where } of placed.filter((one) => one.where.folder === folder.id)) {
      if (seen.has(where.id)) throw new Error(`Two tables would be named ${where.id}.`);
      seen.add(where.id);
      if (typeof table.text !== 'string' || !table.text.length) {
        throw new Error(`The table ${String(table.table)} has no text: there is nothing to write.`);
      }
      const bytes = Buffer.from(table.text, 'utf8');
      (tables[folder.id] = tables[folder.id] || []).push({
        id: where.id,
        sourceId: table.table,
        label: table.description || where.id,
        rows: table.rows,
        columns: (table.columns || []).map((column) => column.name),
        bytes: bytes.length,
        sha256: sha256(bytes)
      });
      files.push({
        path: tablePath(date, folderOf.get(folder.id), { file: tableFile(where.id) }),
        bytes
      });
    }
  }
  const index = makeIndex({
    studyId: study.study_id,
    name: built.name || study.study_id,
    note,
    snapshots: [{ date, tables }]
  });
  // What is written must be what the reader reads.
  const problems = indexProblems(index);
  if (problems.length) {
    throw new Error(`The study folder's index would not be one the reader reads: ${problems[0]}`);
  }
  files.push({
    path: INDEX_FILE,
    bytes: Buffer.from(`${JSON.stringify(index, null, 2)}\n`, 'utf8')
  });
  return { index, files };
}

/**
 * Read a `*.study.json.gz` file.
 * @param {string} file Its path.
 * @returns {Object} The built study.
 */
export const readBuilt = (file) => JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));

/**
 * Write a study folder's files, overwriting each it owns. Nothing else in the
 * folder is touched. Every path is checked before anything is written: one
 * that would land outside the folder stops the write, and nothing is written.
 * @param {string} dir The study folder.
 * @param {Array<{path: string, bytes: Buffer}>} files Its files.
 * @returns {void}
 * @throws {Error} Naming the path, when a file would be written outside the folder.
 */
export function writeFolder(dir, files) {
  const inside = `${path.resolve(dir)}${path.sep}`;
  const placed = files.map((file) => {
    const to = path.resolve(dir, file.path);
    if (!to.startsWith(inside)) {
      throw new Error(
        `${file.path} would be written outside the study folder, so nothing was written.`
      );
    }
    return { to, bytes: file.bytes };
  });
  for (const { to, bytes } of placed) {
    mkdirSync(path.dirname(to), { recursive: true });
    writeFileSync(to, bytes);
  }
}

/**
 * Every file under a folder, as paths relative to it, with forward slashes.
 * A symbolic link is not followed: it stops the listing, named.
 * @throws {Error} Naming a symbolic link under the folder.
 */
export function filesUnder(dir, prefix = '') {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.sort().flatMap((entry) => {
    const full = path.join(dir, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    const stat = lstatSync(full);
    if (stat.isSymbolicLink()) {
      throw new Error(`${rel} is a symbolic link; a study folder holds only plain files.`);
    }
    return stat.isDirectory() ? filesUnder(full, rel) : [rel];
  });
}

/**
 * The files a study folder's index lists: the index itself, then every table
 * of every snapshot, as paths relative to the folder. These are the files the
 * site serves; anything else in the folder is not published.
 * @param {string} dir The study folder.
 * @returns {string[]} The paths.
 * @throws {Error} When the index cannot be read or is not one the reader reads.
 */
export function listedFiles(dir) {
  const index = JSON.parse(readFileSync(path.join(dir, INDEX_FILE), 'utf8'));
  const problems = indexProblems(index);
  if (problems.length) {
    throw new Error(
      `${path.join(dir, INDEX_FILE)} is not an index the reader reads: ${problems[0]}`
    );
  }
  const known = new Map(FOLDERS.map((folder) => [folder.path, folder]));
  return [
    INDEX_FILE,
    ...index.snapshots.flatMap((snapshot) =>
      snapshot.folders.flatMap((folder) =>
        folder.tables.map((table) => tablePath(snapshot.date, known.get(folder.path), table))
      )
    )
  ];
}

/**
 * How a study folder on disk differs from the files it should hold: each
 * missing, different or extra file, in a sentence.
 * @param {string} dir The study folder.
 * @param {Array<{path: string, bytes: Buffer}>} files The files it should hold.
 * @returns {string[]} The differences; empty when it holds those files and no others.
 */
export function folderDrift(dir, files) {
  const drift = [];
  const expected = new Set(files.map((file) => file.path));
  for (const file of files) {
    let bytes;
    try {
      bytes = readFileSync(path.join(dir, file.path));
    } catch {
      drift.push(`${file.path} is missing.`);
      continue;
    }
    if (!bytes.equals(file.bytes))
      drift.push(`${file.path} differs from what the converter writes.`);
  }
  for (const rel of filesUnder(dir)) {
    if (!expected.has(rel)) drift.push(`${rel} is not a file the converter writes: remove it.`);
  }
  return drift;
}

/**
 * The page's `folders` option (folder-view.js): each study read from a folder,
 * and where the demo app serves it, beside the app.
 * @returns {Array<{id: string, name: string, about: string, origin: string, base: string}>} One entry per study folder.
 */
export function folderStudyOptions() {
  return FOLDER_STUDIES.map((study) => ({
    id: study.id,
    name: study.name,
    about: study.about,
    origin: study.origin,
    base: `./${study.dir}`
  }));
}
