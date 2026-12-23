import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FOLDERS,
  FOLDER_STUDY_FORMAT,
  indexProblems,
  makeIndex,
  readFolderStudy,
  tablePath
} from '../../../src/app/folder-study.js';
import { FOLDER_STUDIES } from '../../../src/app/studies.js';

// A study laid out as numbered folders of CSV files (docs/FOLDER_STUDY.md):
// the reader reads its index, then every table of one snapshot, and says in a
// sentence what is wrong when it cannot.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** A fetch over files held in memory, keyed by address; anything else is a 404. */
const memoryFetch = (files) => async (url) => {
  if (!(url in files)) return { ok: false, status: 404 };
  const bytes = new TextEncoder().encode(files[url]);
  return {
    ok: true,
    status: 200,
    text: async () => files[url],
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
  };
};

/** A fetch over the repository's own files, as the built site serves them. */
const repoFetch = async (url) => {
  try {
    const bytes = readFileSync(path.join(root, decodeURIComponent(url)));
    return {
      ok: true,
      status: 200,
      text: async () => bytes.toString('utf8'),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
    };
  } catch {
    return { ok: false, status: 404 };
  }
};

const table = (id, text, extra = {}) => ({
  id,
  sourceId: id,
  label: id,
  rows: text.trim().split('\n').length - 1,
  columns: [{ name: 'USUBJID', type: 'string' }],
  bytes: new TextEncoder().encode(text).length,
  sha256: sha256(text),
  ...extra
});

/** A small study in memory: two snapshots, a raw table and an ADaM table in the latest. */
function smallStudy({ edit } = {}) {
  const raw = 'USUBJID\nS1\nS2\n';
  const adsl = 'USUBJID\nS1\n';
  const old = 'USUBJID\nS0\n';
  const index = makeIndex({
    studyId: 'TEST-1',
    name: 'Test study',
    note: 'Made up for the test.',
    snapshots: [
      { date: '2020-01-01', tables: { raw: [table('Raw_DM', old)] } },
      {
        date: '2020-02-01',
        // Listed out of layout order on purpose: the reader keeps the layout's.
        tables: { adam: [table('ADaM_ADSL', adsl)], raw: [table('Raw_DM', raw)] }
      }
    ]
  });
  if (edit) edit(index);
  const base = 'https://example.test/studies/TEST-1/';
  const files = {
    [`${base}index.json`]: JSON.stringify(index),
    [`${base}snapshots/2020-01-01/1_raw/Raw_DM.csv`]: old,
    [`${base}snapshots/2020-02-01/1_raw/Raw_DM.csv`]: raw,
    [`${base}snapshots/2020-02-01/3_adam/ADaM_ADSL.csv`]: adsl
  };
  return { base, files, index };
}

describe('reading a study from a folder', () => {
  it('APP-STUDY-015: reads a good index and every table of the latest snapshot, grouped by folder in the layout’s order, each checked against its checksum', async () => {
    const { base, files } = smallStudy();
    const study = await readFolderStudy(base, { fetch: memoryFetch(files) });
    expect(study).toMatchObject({
      name: 'Test study',
      studyId: 'TEST-1',
      date: '2020-02-01',
      dates: ['2020-01-01', '2020-02-01'],
      note: 'Made up for the test.',
      checked: true
    });
    expect(study.tables.map((one) => [one.id, one.group])).toEqual([
      ['Raw_DM', '1 Raw'],
      ['ADaM_ADSL', '3 ADaM']
    ]);
    expect(study.tables[0]).toMatchObject({
      sourceId: 'Raw_DM',
      file: 'Raw_DM.csv',
      text: 'USUBJID\nS1\nS2\n',
      about: 'snapshots/2020-02-01/1_raw/Raw_DM.csv'
    });
    expect(study.folders.map((folder) => folder.label)).toEqual(
      FOLDERS.map((folder) => folder.label)
    );
  });

  it('APP-STUDY-015: reads an earlier snapshot when asked for its date, and says which dates there are when the one asked for is not listed', async () => {
    const { base, files } = smallStudy();
    const fetch = memoryFetch(files);
    const older = await readFolderStudy(base, { fetch, date: '2020-01-01' });
    expect(older.date).toBe('2020-01-01');
    expect(older.tables.map((one) => [one.id, one.text])).toEqual([['Raw_DM', 'USUBJID\nS0\n']]);
    await expect(readFolderStudy(base, { fetch, date: '2019-12-31' })).rejects.toThrow(
      'The study folder has no snapshot of 2019-12-31; its index lists 2020-01-01, 2020-02-01.'
    );
  });

  it('APP-STUDY-015: keeps every one of the eight folders in the layout’s order, an empty folder with no tables, and lists none of its tables', async () => {
    const { base, files } = smallStudy();
    const study = await readFolderStudy(base, { fetch: memoryFetch(files) });
    expect(study.folders.map((folder) => [folder.path, folder.count])).toEqual([
      ['1_raw', 1],
      ['2_standard/2_1_sdtm', 0],
      ['2_standard/2_2_operations', 0],
      ['3_adam', 1],
      ['4_reporting/4_1_ard', 0],
      ['4_reporting/4_2_metrics', 0],
      ['4_reporting/4_3_results', 0],
      ['5_displays', 0]
    ]);
    expect(study.tables.some((one) => one.group === '2.1 SDTM')).toBe(false);
  });

  it('APP-STUDY-015: reads an index that lists only some of the eight folders: a folder it does not list is absent, not an error', async () => {
    const { base, files } = smallStudy({
      edit: (index) => {
        for (const snapshot of index.snapshots) {
          // Only 1_raw and 3_adam, and 3_adam listed first.
          snapshot.folders = snapshot.folders
            .filter((folder) => ['1_raw', '3_adam'].includes(folder.path))
            .reverse();
        }
        index.snapshots[0].folders = index.snapshots[0].folders.filter(
          (folder) => folder.path === '1_raw'
        );
      }
    });
    const study = await readFolderStudy(base, { fetch: memoryFetch(files) });
    expect(study.folders.map((folder) => [folder.path, folder.count])).toEqual([
      ['1_raw', 1],
      ['3_adam', 1]
    ]);
    expect(study.tables.map((one) => one.group)).toEqual(['1 Raw', '3 ADaM']);
    const older = await readFolderStudy(base, { fetch: memoryFetch(files), date: '2020-01-01' });
    expect(older.folders.map((folder) => folder.path)).toEqual(['1_raw']);
    expect(older.tables.map((one) => one.id)).toEqual(['Raw_DM']);
  });

  it('APP-STUDY-015: says so when the index names the wrong format or none', async () => {
    const wrong = smallStudy({ edit: (index) => (index.format = 'something/else/1') });
    await expect(readFolderStudy(wrong.base, { fetch: memoryFetch(wrong.files) })).rejects.toThrow(
      `https://example.test/studies/TEST-1/index.json is not a study folder's index this reader knows: it names the format "something/else/1"; this reader knows "${FOLDER_STUDY_FORMAT}".`
    );
    const none = smallStudy({ edit: (index) => delete index.format });
    await expect(readFolderStudy(none.base, { fetch: memoryFetch(none.files) })).rejects.toThrow(
      `it names no format; this reader knows "${FOLDER_STUDY_FORMAT}".`
    );
  });

  it('APP-STUDY-015: says so when the index is missing, is not JSON, or has the wrong shape', async () => {
    const { base, files } = smallStudy();
    await expect(readFolderStudy(base, { fetch: memoryFetch({}) })).rejects.toThrow(
      "The study folder's index (index.json) is missing from the study folder (https://example.test/studies/TEST-1/index.json was answered with HTTP 404)."
    );
    const broken = { ...files, [`${base}index.json`]: '{ not json' };
    await expect(readFolderStudy(base, { fetch: memoryFetch(broken) })).rejects.toThrow(
      "is not a study folder's index: it is not JSON."
    );
    const { index } = smallStudy();
    expect(indexProblems({ ...index, snapshots: [] })).toEqual(['it lists no snapshots.']);
    expect(indexProblems({ ...index, snapshots: [...index.snapshots].reverse() })).toContain(
      'its snapshots are not listed oldest first, one to a date (2020-01-01).'
    );
    const extra = structuredClone(index);
    extra.snapshots[1].folders.push({ id: 'x', path: '6_more', label: '6', tables: [] });
    expect(indexProblems(extra)).toContain(
      'its snapshot 2020-02-01 lists a folder that is not one of the eight (6_more).'
    );
    expect(indexProblems(index)).toEqual([]);
  });

  it('APP-STUDY-015: says which table is missing from the folder', async () => {
    const { base, files } = smallStudy();
    delete files[`${base}snapshots/2020-02-01/3_adam/ADaM_ADSL.csv`];
    await expect(readFolderStudy(base, { fetch: memoryFetch(files) })).rejects.toThrow(
      'The table ADaM_ADSL (snapshots/2020-02-01/3_adam/ADaM_ADSL.csv) is missing from the study folder (https://example.test/studies/TEST-1/snapshots/2020-02-01/3_adam/ADaM_ADSL.csv was answered with HTTP 404).'
    );
  });

  it('APP-STUDY-015: says which table does not match its checksum, and which does not match its size', async () => {
    const { base, files } = smallStudy();
    // Same size, one letter changed: only the checksum can tell.
    files[`${base}snapshots/2020-02-01/1_raw/Raw_DM.csv`] = 'USUBJID\nS1\nS3\n';
    await expect(readFolderStudy(base, { fetch: memoryFetch(files) })).rejects.toThrow(
      'The table Raw_DM (snapshots/2020-02-01/1_raw/Raw_DM.csv) does not match its checksum in the index: the file has changed since the index was written.'
    );
    files[`${base}snapshots/2020-02-01/1_raw/Raw_DM.csv`] = 'USUBJID\nS1\n';
    await expect(readFolderStudy(base, { fetch: memoryFetch(files) })).rejects.toThrow(
      'does not match the index: it is 11 bytes, and the index says 14.'
    );
  });

  it('APP-STUDY-016: reads the fixture study the site serves: one snapshot, every table where its index puts it', async () => {
    const [fixture] = FOLDER_STUDIES;
    const study = await readFolderStudy(fixture.source, { fetch: repoFetch });
    expect(study.studyId).toBe(fixture.id);
    expect(study.dates).toHaveLength(1);
    expect(study.checked).toBe(true);
    expect(study.tables.length).toBeGreaterThan(0);
    const groups = [...new Set(study.tables.map((one) => one.group))];
    const order = FOLDERS.map((folder) => folder.label);
    expect(groups).toEqual(order.filter((label) => groups.includes(label)));
    expect(groups).toEqual(
      expect.arrayContaining(['1 Raw', '2.2 Operations', '3 ADaM', '4.2 Metrics'])
    );
    for (const one of study.tables) {
      const folder = FOLDERS.find((each) => each.label === one.group);
      expect(one.about).toBe(tablePath(study.date, folder, one));
    }
  });
});
