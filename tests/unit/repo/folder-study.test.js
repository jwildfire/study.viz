import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  convertStudy,
  folderDrift,
  folderStudyOptions,
  placeTable,
  readBuilt
} from '../../../scripts/folder-study-lib.mjs';
import { FOLDERS, indexProblems } from '../../../src/app/folder-study.js';
import { FOLDER_STUDIES } from '../../../src/app/studies.js';

// The converter (scripts/folder-study.mjs) turns one study study.builder
// built into a study folder (docs/FOLDER_STUDY.md), and the folder the site
// serves is what it writes.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [fixture] = FOLDER_STUDIES;
const built = readBuilt(path.join(root, fixture.from));
const builtTables = built.study.layers.flatMap((layer) => layer.tables);

describe('the converter', () => {
  it('APP-STUDY-016: makes the same bytes from the same built study, every time', () => {
    const one = convertStudy(built, { note: fixture.note });
    const two = convertStudy(readBuilt(path.join(root, fixture.from)), { note: fixture.note });
    expect(two.files.map((file) => file.path)).toEqual(one.files.map((file) => file.path));
    two.files.forEach((file, at) => expect(file.bytes.equals(one.files[at].bytes)).toBe(true));
    expect(one.files.at(-1).path).toBe('index.json');
  });

  it('APP-STUDY-016: puts every table of the latest snapshot somewhere, once, under the name the layout gives it, keeping its own as source_id', () => {
    const { index, files } = convertStudy(built, { note: fixture.note });
    expect(indexProblems(index)).toEqual([]);
    expect(index.snapshots).toHaveLength(1);
    const listed = index.snapshots[0].folders.flatMap((folder) =>
      folder.tables.map((table) => ({ ...table, folder: folder.path }))
    );
    expect(listed.map((table) => table.source_id).sort()).toEqual(
      builtTables.map((table) => table.table).sort()
    );
    expect(files).toHaveLength(builtTables.length + 1);
    const byId = Object.fromEntries(listed.map((table) => [table.id, table]));
    expect(byId.ADaM_ADSL).toMatchObject({ source_id: 'ADaM_ADSL', folder: '3_adam' });
    expect(byId.Operations_SITE).toMatchObject({
      source_id: 'Mapped_SITE',
      folder: '2_standard/2_2_operations'
    });
    expect(byId.Raw_AE).toMatchObject({ source_id: 'Raw_AE', folder: '1_raw' });
    expect(byId.Analysis_AESummary.folder).toBe('4_reporting/4_1_ard');
    expect(Object.keys(byId).some((id) => id.startsWith('ARD_'))).toBe(false);
  });

  it('APP-STUDY-016: places each kind of table where the layout says, and flags the choices docs/FOLDER_STUDY.md lists', () => {
    const where = (table, extra = {}) => placeTable({ table, ...extra });
    expect(where('Raw_AE')).toEqual({ folder: 'raw', id: 'Raw_AE' });
    expect(where('SDTM_DM')).toEqual({ folder: 'sdtm', id: 'SDTM_DM' });
    for (const name of ['QUERY', 'DATAENT', 'DATACHG', 'SITE', 'COUNTRY', 'STUDY']) {
      expect(where(`Mapped_${name}`)).toEqual({ folder: 'operations', id: `Operations_${name}` });
    }
    expect(where('Mapped_SUBJ')).toMatchObject({ folder: 'operations', id: 'Mapped_SUBJ' });
    expect(where('Mapped_SUBJ').flag).toBeTruthy();
    expect(where('ADaM_ADSL', { name: 'adsl.csv', layer: 'adam' })).toEqual({
      folder: 'adam',
      id: 'ADaM_ADSL'
    });
    expect(where('adae', { name: 'adae.csv', layer: 'adam' })).toEqual({
      folder: 'adam',
      id: 'ADaM_ADAE'
    });
    expect(where('Admiral_ADSL').flag).toBeTruthy();
    expect(where('Analysis_AESummaryByArm')).toEqual({
      folder: 'ard',
      id: 'Analysis_AESummaryByArm'
    });
    expect(where('Analysis_EfficacySummary')).toMatchObject({ folder: 'ard' });
    expect(where('Analysis_EfficacySummary').flag).toBeTruthy();
    expect(where('Analysis_kri0001_Summary')).toEqual({
      folder: 'metrics',
      id: 'Analysis_kri0001_Summary'
    });
    expect(where('Analysis_kri0001_Input').flag).toBeTruthy();
    expect(where('Reporting_Results')).toEqual({ folder: 'results', id: 'Reporting_Results' });
  });

  it('APP-STUDY-016: stops at a table it has no rule for, and names it', () => {
    expect(() => placeTable({ table: 'Mystery_TABLE' })).toThrow(
      'The table Mystery_TABLE has no place in a study folder: no rule in scripts/folder-study-lib.mjs says where it goes.'
    );
    const odd = structuredClone(built);
    odd.study.layers[0].tables.push({ ...odd.study.layers[0].tables[0], table: 'Mystery_TABLE' });
    expect(() => convertStudy(odd, { note: '' })).toThrow('The table Mystery_TABLE');
  });

  it('APP-STUDY-016: refuses a file that is not a built study', () => {
    expect(() => convertStudy({ format: 'other' }, { note: '' })).toThrow(
      'This is not a study study.builder built'
    );
  });

  it('APP-STUDY-016: the folder the site serves is what the converter writes, and the page is told where it is served', () => {
    const { files } = convertStudy(built, { note: fixture.note });
    expect(folderDrift(path.join(root, fixture.source), files)).toEqual([]);
    expect(folderStudyOptions()).toEqual([
      { id: fixture.id, name: fixture.name, about: fixture.about, base: `./${fixture.dir}` }
    ]);
    // Small enough to serve with the site.
    const bytes = files.reduce((sum, file) => sum + file.bytes.length, 0);
    expect(bytes).toBeLessThan(2 * 1024 * 1024);
    expect(JSON.parse(readFileSync(path.join(root, fixture.source, 'index.json'), 'utf8'))).toEqual(
      JSON.parse(files.at(-1).bytes.toString('utf8'))
    );
    expect(FOLDERS).toHaveLength(8);
  });
});
