import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  convertPortfolio,
  convertStudy,
  filesUnder,
  folderDrift,
  folderStudyOptions,
  listedFiles,
  phaseOf,
  placeTable,
  portfolioDrift,
  readBuilt,
  recordedCommit,
  writeFolder,
  writePortfolio
} from '../../../scripts/folder-study-lib.mjs';
import { FOLDERS, indexProblems } from '../../../src/app/folder-study.js';
import { FOLDER_PORTFOLIO, FOLDER_STUDIES } from '../../../src/app/studies.js';
import {
  PORTFOLIO_FORMAT,
  portfolioProblems,
  readPortfolio
} from '../../../src/app/portfolio-index.js';
import { PORTFOLIO_ADDRESS } from '../../../src/app/portfolio-config.js';

// The converter (scripts/folder-study.mjs) converts a study built by
// study.builder into a study folder (docs/FOLDER_STUDY.md), and the folder the
// site serves is what it writes.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [fixture] = FOLDER_STUDIES;
const built = readBuilt(path.join(root, fixture.from));
const builtTables = built.study.layers.flatMap((layer) => layer.tables);

// Folders made for a test, under the system's own temporary folder, removed after it.
const made = [];
const scratch = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'folder-study-'));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('the converter', () => {
  it('APP-STUDY-016: makes the same bytes from the same built study, every time', () => {
    const one = convertStudy(built, { note: fixture.note });
    const two = convertStudy(readBuilt(path.join(root, fixture.from)), { note: fixture.note });
    expect(two.files.map((file) => file.path)).toEqual(one.files.map((file) => file.path));
    two.files.forEach((file, at) => expect(file.bytes.equals(one.files[at].bytes)).toBe(true));
    expect(one.files.at(-1).path).toBe('index.json');
  });

  it('APP-STUDY-016: puts every table of the latest snapshot somewhere, once, under the name the layout gives it, keeping its own as source_id where the name changed', () => {
    const { index, files } = convertStudy(built, { note: fixture.note });
    expect(indexProblems(index)).toEqual([]);
    expect(index.snapshots).toHaveLength(1);
    const listed = index.snapshots[0].folders.flatMap((folder) =>
      folder.tables.map((table) => ({ ...table, folder: folder.path }))
    );
    // source_id is written only where the name changed; a missing one is the id.
    expect(listed.map((table) => table.source_id ?? table.id).sort()).toEqual(
      builtTables.map((table) => table.table).sort()
    );
    for (const table of listed.filter((one) => 'source_id' in one)) {
      expect(table.source_id).not.toBe(table.id);
    }
    // A folder with no tables is left out; columns are names, in file order.
    expect(index.snapshots[0].folders.every((folder) => folder.tables.length > 0)).toBe(true);
    for (const table of listed) {
      expect(table.columns.every((column) => typeof column === 'string')).toBe(true);
    }
    expect(files).toHaveLength(builtTables.length + 1);
    const byId = Object.fromEntries(listed.map((table) => [table.id, table]));
    expect(byId.ADaM_ADSL).toMatchObject({ folder: '3_adam' });
    expect(byId.ADaM_ADSL).not.toHaveProperty('source_id');
    expect(byId.Operations_SITE).toMatchObject({
      source_id: 'Mapped_SITE',
      folder: '2_standard/2_2_operations'
    });
    expect(byId.Raw_AE).toMatchObject({ folder: '1_raw' });
    expect(byId.Raw_AE).not.toHaveProperty('source_id');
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

  it('APP-STUDY-016: refuses a built study with no snapshot date, a table with no text, or a name that would leave its folder, and writes nothing', () => {
    const out = scratch();
    const tries = [
      [(odd) => (odd.study.snapshot_date = '../../tmp'), 'has no snapshot_date written YYYY-MM-DD'],
      [(odd) => delete odd.study.snapshot_date, 'has no snapshot_date written YYYY-MM-DD'],
      [(odd) => delete odd.study.layers[0].tables[0].text, 'has no text'],
      [
        (odd) =>
          odd.study.layers[0].tables.push({
            ...odd.study.layers[0].tables[0],
            table: 'Raw_/../../x'
          }),
        'has no id that can name a file'
      ]
    ];
    for (const [edit, says] of tries) {
      const odd = structuredClone(built);
      edit(odd);
      expect(() => writeFolder(out, convertStudy(odd, { note: '' }).files)).toThrow(says);
    }
    expect(filesUnder(out)).toEqual([]);
  });

  it('APP-STUDY-016: writes nothing when any file would land outside the study folder', () => {
    const out = scratch();
    const inside = path.join(out, 'study');
    const rooted = path.join(path.parse(out).root, 'x.csv');
    for (const escape of ['../x.csv', 'snapshots/../../x.csv', rooted]) {
      expect(() =>
        writeFolder(inside, [
          { path: 'index.json', bytes: Buffer.from('{}') },
          { path: escape, bytes: Buffer.from('x') }
        ])
      ).toThrow(`${escape} would be written outside the study folder, so nothing was written.`);
    }
    // A sibling whose name begins with the folder's is outside it too.
    expect(() =>
      writeFolder(inside, [{ path: '../study-other/x.csv', bytes: Buffer.from('x') }])
    ).toThrow('outside the study folder');
    expect(filesUnder(out)).toEqual([]);
  });

  it('APP-STUDY-016: lists a study folder without following a symbolic link, and names it', () => {
    const out = scratch();
    mkdirSync(path.join(out, 'snapshots'));
    writeFileSync(path.join(out, 'index.json'), '{}');
    symlinkSync(os.tmpdir(), path.join(out, 'snapshots', 'elsewhere'));
    expect(() => filesUnder(out)).toThrow(
      'snapshots/elsewhere is a symbolic link; a study folder holds only plain files.'
    );
  });

  it('APP-STUDY-016: says to remove a file the converter does not write, and the site copies only the files the index lists', () => {
    const out = scratch();
    const { files } = convertStudy(built, { note: fixture.note });
    writeFolder(out, files);
    writeFileSync(path.join(out, '.DS_Store'), 'stray');
    expect(folderDrift(out, files)).toEqual([
      '.DS_Store is not a file the converter writes: remove it.'
    ]);
    // The index first, then its tables in the order it lists them.
    expect(listedFiles(out)).toEqual([
      'index.json',
      ...files.slice(0, -1).map((file) => file.path)
    ]);
    expect(listedFiles(out)).not.toContain('.DS_Store');
  });

  it('APP-STUDY-016: writes the input’s file name only, never its path, into the index it converts', () => {
    const out = path.join(scratch(), 'study');
    execFileSync(process.execPath, [
      path.join(root, 'scripts/folder-study.mjs'),
      '--in',
      path.join(root, fixture.from),
      '--out',
      out
    ]);
    const index = JSON.parse(readFileSync(path.join(out, 'index.json'), 'utf8'));
    expect(index.source.note).toBe(`Converted from ${path.basename(fixture.from)}.`);
  });

  it('APP-STUDY-016: the folder the site serves is what the converter writes, and the page is told where it is served', () => {
    const { files } = convertStudy(built, { note: fixture.note });
    expect(folderDrift(path.join(root, fixture.source), files)).toEqual([]);
    expect(folderStudyOptions()).toEqual([
      {
        id: fixture.id,
        name: fixture.name,
        about: fixture.about,
        origin: 'simulated',
        base: `./${fixture.dir}`
      }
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

describe('the bundled portfolio index', () => {
  const portfolioDir = path.posix.dirname(FOLDER_PORTFOLIO.source);
  const commit = recordedCommit(path.join(root, FOLDER_PORTFOLIO.record));
  const listed = () => [
    {
      study: fixture,
      index: convertStudy(built, { note: fixture.note }).index,
      phase: phaseOf(built)
    }
  ];

  it('APP-STUDY-019: the portfolio index the site serves is what the converter writes, byte for byte, in study.portfolio’s format', () => {
    const { index, bytes } = convertPortfolio(listed(), { commit, portfolioDir });
    expect(portfolioDrift(path.join(root, FOLDER_PORTFOLIO.source), bytes)).toBeNull();
    expect(portfolioProblems(index)).toEqual([]);
    expect(index).toEqual({
      format: PORTFOLIO_FORMAT,
      id: FOLDER_PORTFOLIO.id,
      title: FOLDER_PORTFOLIO.title,
      description: FOLDER_PORTFOLIO.description,
      built_from: { commit, dirty: false },
      studies: [
        {
          id: fixture.id,
          title: fixture.name,
          origin: 'simulated',
          phase: 'Phase 2',
          path: fixture.id,
          run: { published: true, snapshots: [built.study.snapshot_date] }
        }
      ]
    });
    // The fields in the contract's order, written as the study's index is.
    expect(Object.keys(index)).toEqual([
      'format',
      'id',
      'title',
      'description',
      'built_from',
      'studies'
    ]);
    expect(Object.keys(index.studies[0])).toEqual([
      'id',
      'title',
      'origin',
      'phase',
      'path',
      'run'
    ]);
    expect(bytes.toString('utf8')).toBe(`${JSON.stringify(index, null, 2)}\n`);
  });

  it('APP-STUDY-019: names the commit the copy of study.builder records, never a path on this machine, and is never dirty', () => {
    const record = JSON.parse(readFileSync(path.join(root, FOLDER_PORTFOLIO.record), 'utf8'));
    expect(commit).toBe(record.commit);
    expect(commit).toMatch(/^[0-9a-f]{40}$/);
    const text = readFileSync(path.join(root, FOLDER_PORTFOLIO.source), 'utf8');
    expect(text).not.toMatch(/\/(Users|home|private|tmp)\/|localhost|127\.0\.0\.1|ts\.net/);
    expect(JSON.parse(text).built_from).toEqual({ commit, dirty: false });
  });

  it('APP-STUDY-019: says the index on disk is missing or differs, and nothing when it matches', () => {
    const out = scratch();
    const { bytes } = convertPortfolio(listed(), { commit, portfolioDir });
    const file = path.join(out, 'portfolio.json');
    expect(portfolioDrift(file, bytes)).toBe('is missing.');
    writeFileSync(file, bytes.toString('utf8').replace('Phase 2', 'Phase 3'));
    expect(portfolioDrift(file, bytes)).toBe('differs from what the converter writes.');
    // One byte more is a difference: the check is byte for byte.
    writeFileSync(file, Buffer.concat([bytes, Buffer.from('\n')]));
    expect(portfolioDrift(file, bytes)).toBe('differs from what the converter writes.');
    writeFileSync(file, bytes);
    expect(portfolioDrift(file, bytes)).toBeNull();
  });

  it('APP-STUDY-019: writes study.builder’s phase as a phase, and refuses a study with none or a study outside the portfolio’s folder', () => {
    expect(phaseOf(built)).toBe('Phase 2');
    expect(phaseOf({ settings: { phase: 'Phase 1b' } })).toBe('Phase 1b');
    expect(() => phaseOf({ settings: {} })).toThrow(
      'This built study names no phase in its settings.'
    );
    const [one] = listed();
    expect(() =>
      convertPortfolio([{ ...one, study: { ...fixture, source: 'site/elsewhere/X' } }], {
        commit,
        portfolioDir
      })
    ).toThrow(
      `The study ${fixture.id} is not under the portfolio's folder: its folder's path (../elsewhere/X) is refused: it holds "..".`
    );
    expect(() => convertPortfolio(listed(), { commit: 'not a commit', portfolioDir })).toThrow(
      'The portfolio index would not be one the reader reads: its built_from gives no commit of 40 hex digits.'
    );
  });

  it('APP-STUDY-019: the reader reads the bundled index as the site serves it, beside the study folder it lists', async () => {
    expect(path.posix.join('site', PORTFOLIO_ADDRESS)).toBe(FOLDER_PORTFOLIO.source);
    const read = await readPortfolio(FOLDER_PORTFOLIO.source, {
      fetch: async (url) => ({
        ok: true,
        status: 200,
        text: async () => readFileSync(path.join(root, url), 'utf8')
      })
    });
    expect(read.studies.map((study) => [study.id, study.base, study.published])).toEqual([
      [fixture.id, `${fixture.source}/`, true]
    ]);
    expect(existsSync(path.join(root, read.studies[0].base, 'index.json'))).toBe(true);
  });

  it('APP-STUDY-019: refuses a symbolic link at the portfolio index’s path, when it writes and when it checks', () => {
    const out = scratch();
    const { bytes } = convertPortfolio(listed(), { commit, portfolioDir });
    const target = path.join(out, 'target.json');
    writeFileSync(target, bytes);
    const file = path.join(out, 'portfolio.json');
    symlinkSync(target, file);
    const said = 'portfolio.json is a symbolic link; the portfolio index is a plain file.';
    expect(() => portfolioDrift(file, bytes)).toThrow(said);
    expect(() => writePortfolio(file, Buffer.from('changed'))).toThrow(said);
    // The file the link points at is left as it was.
    expect(readFileSync(target).equals(bytes)).toBe(true);
    // A plain file, or none yet, is written.
    const plain = path.join(out, 'plain.json');
    writePortfolio(plain, bytes);
    expect(portfolioDrift(plain, bytes)).toBeNull();
  });
});
