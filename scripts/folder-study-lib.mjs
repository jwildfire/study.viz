// A built study as a study folder (docs/FOLDER_STUDY.md): which folder each of
// study.builder's tables goes in and the name it takes there, and the files a
// folder is made of. The index's shape is src/app/folder-study.js's, the one
// module that knows it; this file only decides where each table goes.
//
// The same built study always makes the same bytes: tables keep the order the
// built study lists them in within each folder, the index is written with two
// spaces and a closing newline, and nothing records when it was made.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { INDEX_FILE, FOLDERS, makeIndex, tableFile } from '../src/app/folder-study.js';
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
 * @throws {Error} When the built study is not one, or a table has no place.
 */
export function convertStudy(built, { note }) {
  if (!built || built.format !== 'study.builder/study/1' || !built.study) {
    throw new Error(
      'This is not a study study.builder built: its format is not study.builder/study/1.'
    );
  }
  const study = built.study;
  const date = study.snapshot_date;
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
      const bytes = Buffer.from(String(table.text), 'utf8');
      (tables[folder.id] = tables[folder.id] || []).push({
        id: where.id,
        sourceId: table.table,
        label: table.description || where.id,
        rows: table.rows,
        columns: (table.columns || []).map((column) => ({ name: column.name, type: column.type })),
        bytes: bytes.length,
        sha256: sha256(bytes)
      });
      files.push({
        path: `snapshots/${date}/${folderOf.get(folder.id).path}/${tableFile(where.id)}`,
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
 * folder is touched.
 * @param {string} dir The study folder.
 * @param {Array<{path: string, bytes: Buffer}>} files Its files.
 * @returns {void}
 */
export function writeFolder(dir, files) {
  for (const file of files) {
    const to = path.join(dir, file.path);
    mkdirSync(path.dirname(to), { recursive: true });
    writeFileSync(to, file.bytes);
  }
}

/** Every file under a folder, as paths relative to it, with forward slashes. */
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
    return statSync(full).isDirectory() ? filesUnder(full, rel) : [rel];
  });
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
    if (!expected.has(rel)) drift.push(`${rel} is not a file the converter writes.`);
  }
  return drift;
}

/**
 * The page's `folders` option (folder-view.js): each study read from a folder,
 * and where the demo app serves it, beside the app.
 * @returns {Array<{id: string, name: string, about: string, base: string}>} One entry per study folder.
 */
export function folderStudyOptions() {
  return FOLDER_STUDIES.map((study) => ({
    id: study.id,
    name: study.name,
    about: study.about,
    base: `./${study.dir}`
  }));
}
