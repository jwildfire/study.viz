// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import manifest from '../../../src/data/portfolio.json';
import { mountApp } from '../../../src/app/page.js';
import { STUDIES_VIEW_ID } from '../../../src/app/portfolio.js';
import { FOLDER_STUDIES, chartsNoteOf } from '../../../src/app/studies.js';
import { parseCsv } from '../../../src/app/parse.js';
import { makeIndex, readFolderStudy } from '../../../src/app/folder-study.js';
import { folderNamed } from '../../../src/app/folder-view.js';
import { chartData } from '../../../src/app/charts.js';
import { rawStudy, standardStudy, supportOf } from '../../../src/app/rbqm-files.js';
import { APP_LIBRARIES, libraryManifest } from '../../../scripts/app-libraries.mjs';

// The Studies view lists a study read from a folder beside the demo studies,
// marked "Folder"; opened, it is shown in the tables viewer, its tables
// grouped by folder in the layout's order (folder-view.js).

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [fixture] = FOLDER_STUDIES;
const DM = { name: 'dm.csv', text: 'USUBJID,ARM,SEX\nS1,A,F\nS2,B,M\n' };
const DEMO = [
  { id: 'one', label: 'Study one', description: 'The first.', files: ['dm.csv'], dir: '' }
];
const FOLDERS = [
  {
    id: fixture.id,
    name: fixture.name,
    about: fixture.about,
    origin: fixture.origin,
    base: fixture.source
  }
];
const fixtureIndex = JSON.parse(readFileSync(path.join(fixture.source, 'index.json'), 'utf8'));
const { needs } = JSON.parse(readFileSync(path.join(root, 'site/rbqm/needs.json'), 'utf8'));
// What the page says of the bundled study's charts, one sentence a line (studies.js).
const CAVEAT = [
  'The labs table (ADaM_ADLB) names panels of tests, not single tests, has no units and one ' +
    'reference range for every row: the lab charts show the layout, not lab results.',
  'It has no single tests such as ALT, Total bilirubin or Creatinine, so the three charts that ' +
    'need them cannot be drawn from it.',
  "The vital signs (ADaM_ADVS) change from visit to visit more than a person can (one participant's " +
    "height runs from 153.3 to 190.2 cm, another's weight from 81.5 to 101.1 kg) and have no " +
    'reference range: the labs-and-vitals charts show their layout too, not results.',
  'The participant profile leaves every vital sign out, as it keeps only measures with an upper ' +
    'limit of normal.',
  '16 of the 42 adverse events start before day 1 (the earliest on day -28) and the table has no ' +
    'treatment-emergent flag: the adverse event explorer and timelines count them all.'
];
const FOUR_FACTS = [
  { label: 'Read from', value: `A study folder (${fixture.id})` },
  { label: 'Snapshot', value: '2012-03-31' },
  { label: 'Tables', value: '45 in 6 of 6 folders' },
  { label: 'Checksums', value: 'Every table matches its index' }
];

/** Stand-ins for every chart a manifest lists: each draws nothing, and throws nothing. */
const standIns = (source) =>
  Object.fromEntries(
    Object.values(source.modules).map((entry) => [
      entry.export,
      () => ({ init() {}, destroy() {} })
    ])
  );
// The charts the hosted page has: safety.viz's 13, and bio.viz's 5.
const [bio] = APP_LIBRARIES;
const bioManifest = libraryManifest(bio);
const ALL_CHARTS = {
  charts: { ...standIns(manifest), portfolio: manifest },
  libraries: [{ name: bio.name, charts: standIns(bioManifest), manifest: bioManifest }]
};
const notReady = (app) =>
  Object.fromEntries(
    Object.entries(app.status())
      .filter(([, said]) => said.state !== 'ready')
      .map(([module, said]) => [module, [said.state, said.missing.map((one) => one.label)]])
  );

/** A fetch over made-up files, by address. */
const filesFetch = (files) => async (url) => {
  if (!(url in files)) return { ok: false, status: 404 };
  const bytes = new TextEncoder().encode(files[url]);
  return {
    ok: true,
    status: 200,
    text: async () => files[url],
    arrayBuffer: async () => bytes.buffer
  };
};
/** A made-up study folder: its index and its tables, each `{folder, id, label, text}`. */
const madeUpFolder = (base, studyId, tables) => {
  const byFolder = {};
  for (const table of tables) {
    const lines = table.text.split('\n').filter(Boolean);
    (byFolder[table.folder] ||= []).push({
      id: table.id,
      label: table.label,
      rows: lines.length - 1,
      columns: lines[0].split(','),
      bytes: new TextEncoder().encode(table.text).length,
      sha256: createHash('sha256').update(table.text).digest('hex')
    });
  }
  const index = makeIndex({
    studyId,
    name: studyId,
    note: 'Made up for the test.',
    snapshots: [{ date: '2021-06-30', tables: byFolder }]
  });
  const files = { [`${base}/index.json`]: JSON.stringify(index) };
  for (const folder of index.snapshots[0].folders) {
    for (const table of folder.tables) {
      files[`${base}/snapshots/2021-06-30/${folder.path}/${table.file}`] = tables.find(
        (one) => one.id === table.id
      ).text;
    }
  }
  return { index, files };
};

const fixtureRaw = fixtureIndex.snapshots
  .at(-1)
  .folders.find((folder) => folder.path === '1_raw')
  .tables.map((table) => table.file);

/** A fetch over the repository's own files; anything else is a 404. */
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

let app = null;
afterEach(() => {
  if (app) app.destroy();
  app = null;
  document.body.innerHTML = '';
  delete globalThis.StudyViewer;
  vi.unstubAllGlobals();
});

function mounted(options = {}) {
  document.body.innerHTML = '<div id="app"></div>';
  app = mountApp('#app', {
    charts: {},
    manifest,
    portfolio: true,
    demo: { base: './', studies: DEMO },
    viewer: { url: './study.viewer.js', global: 'StudyViewer' },
    fetchText: async () => DM.text,
    ...options
  });
  return app;
}
const q = (selector) => document.querySelector(selector);
const until = async (test) => {
  for (let tries = 0; tries < 200 && !test(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

describe('a study read from a folder', () => {
  it('APP-STUDY-017: is listed on the Studies view after the other studies, marked as read from a folder, and only on a page that asks for it', () => {
    mounted({ folders: FOLDERS });
    const list = app.portfolio().studies;
    expect(list.map((study) => [study.id, study.kind])).toEqual([
      ['demo:one', 'Demo'],
      [`folder:${fixture.id}`, 'Folder']
    ]);
    expect(list[1].about).toContain('Read from a folder');
    app.select(STUDIES_VIEW_ID);
    const pills = [...document.querySelectorAll('.sva-kind')].map((pill) => pill.textContent);
    expect(pills).toContain('Folder');
    expect(q('.sva-kind-folder')).not.toBeNull();
    app.destroy();
    mounted();
    expect(app.portfolio().studies.map((study) => study.id)).toEqual(['demo:one']);
  });

  it('APP-STUDY-017: opened, it is shown in the tables viewer, its tables grouped by folder in the layout’s order, and its raw tables are kept as gsm’s raw files are', async () => {
    vi.stubGlobal('fetch', repoFetch);
    const mount = vi.fn((target) => target.append('the viewer'));
    globalThis.StudyViewer = { mount };
    mounted({ folders: FOLDERS });
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => mount.mock.calls.length > 0);
    const { study } = mount.mock.calls.at(-1)[1];
    expect(study.name).toBe(fixture.name);
    const groups = [...new Set(study.tables.map((table) => table.group))];
    expect(groups).toEqual([
      '1 Raw',
      '2.2 Operations',
      '3 ADaM',
      '4.1 ARD',
      '4.2 Metrics',
      '4.3 Results'
    ]);
    expect(app.state.named).toMatchObject({ id: `folder:${fixture.id}`, kind: 'Folder' });
    const current = app.portfolio().studies.find((one) => one.current);
    expect(current.id).toBe(`folder:${fixture.id}`);
    // Its raw tables, and only they, are kept as gsm's raw files are.
    expect(fixtureRaw).toHaveLength(12);
    expect(app.state.raw.map((file) => file.name)).toEqual(fixtureRaw);
    // And its analysis tables are what the charts read (APP-STUDY-021).
    expect(Object.keys(app.state.files)).toEqual(['subject', 'ae', 'bds', 'eg']);
    expect(current.files).toBe(16);
    expect(current.facts.slice(0, 4)).toEqual(FOUR_FACTS);
  });

  it('APP-STUDY-021: opened on the hosted page’s charts, its 3 ADaM tables are placed by the rule, labs and vitals joined, and 15 of 18 charts are ready: the three that are not name the tests they lack', async () => {
    vi.stubGlobal('fetch', repoFetch);
    globalThis.StudyViewer = { mount: vi.fn() };
    mounted({ folders: FOLDERS, ...ALL_CHARTS });
    expect(Object.keys(app.manifest.modules)).toHaveLength(18);
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => Object.keys(app.state.files).length > 0);
    expect(
      Object.entries(app.state.files).map(([domain, file]) => [domain, file.name, file.rows.length])
    ).toEqual([
      ['subject', 'ADaM_ADSL.csv', 12],
      ['ae', 'ADaM_ADAE.csv', 42],
      ['bds', 'ADaM_ADLB-ADaM_ADVS.csv', 385 + 544],
      ['eg', 'ADaM_ADEG.csv', 1221]
    ]);
    for (const domain of ['subject', 'ae', 'bds', 'eg']) {
      expect(app.state.placements[domain]).toMatchObject({ domain, by: 'folder' });
    }
    expect(app.state.placements.bds.tables).toEqual(['ADaM_ADLB', 'ADaM_ADVS']);
    // Every column is read under its own name: no alias, nothing renamed.
    for (const mapping of Object.values(app.state.mappings)) {
      for (const row of Object.values(mapping.columns)) {
        if (row.value) expect(row.source).toBe('same name');
      }
    }
    const current = app.portfolio().studies.find((one) => one.current);
    expect(current.support).toMatchObject({ ready: 15, total: 18 });
    expect(notReady(app)).toEqual({
      'hep-explorer': ['missing', ['ALT', 'Total bilirubin']],
      'hep-waterfall': ['missing', ['ALT']],
      'nep-explorer': ['missing', ['Creatinine']]
    });
    expect(app.state.notes).toEqual([]);
  });

  it('APP-STUDY-021: its facts, and the data view above the tables viewer, say what the charts read and, for the bundled study, that the lab charts show the layout, not lab results; each placed file says the folder placed it', async () => {
    vi.stubGlobal('fetch', repoFetch);
    const mount = vi.fn((target) => target.append('the viewer'));
    globalThis.StudyViewer = { mount };
    mounted({ folders: FOLDERS, ...ALL_CHARTS });
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => mount.mock.calls.length > 0);
    const current = app.portfolio().studies.find((one) => one.current);
    expect(current.facts).toEqual([
      ...FOUR_FACTS,
      { label: 'Charts read', value: 'ADaM_ADSL, ADaM_ADAE, ADaM_ADLB with ADaM_ADVS, ADaM_ADEG' },
      ...CAVEAT.map((value) => ({ label: 'About the charts', value }))
    ]);
    expect(app.state.named.charts).toEqual({
      read: 'ADaM_ADSL, ADaM_ADAE, ADaM_ADLB with ADaM_ADVS, ADaM_ADEG',
      left: [],
      notes: CAVEAT
    });
    expect(app.state.selected).toBe('data');
    const said = [...document.querySelectorAll('.sva-folder-charts')];
    expect(said.map((one) => [one.dataset.kind, one.textContent])).toEqual([
      ['info', 'Charts read: ADaM_ADSL, ADaM_ADAE, ADaM_ADLB with ADaM_ADVS, ADaM_ADEG.'],
      ['warning', CAVEAT.join('')]
    ]);
    // One warning note, each sentence a line of its own.
    expect(
      [...said[1].querySelectorAll('.sva-callout-line')].map((one) => one.textContent)
    ).toEqual(CAVEAT);
    expect(document.querySelector('.sva-explore-support summary').textContent).toBe(
      '15 of 18 charts ready. What each tab says'
    );
    // The files one by one: each placed by the folder's rule, and said to be.
    q('[data-action="files"]').click();
    const tags = [...document.querySelectorAll('.sva-file .sva-by-folder')];
    expect(tags.map((one) => one.textContent)).toEqual(Array(4).fill('Placed by the folder'));
  });

  it('APP-STUDY-022: a file the folder placed and the visitor then moves by hand to another domain no longer says the folder placed it', async () => {
    vi.stubGlobal('fetch', repoFetch);
    const mount = vi.fn((target) => target.append('the viewer'));
    globalThis.StudyViewer = { mount };
    mounted({ folders: FOLDERS, ...ALL_CHARTS });
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => mount.mock.calls.length > 0);
    // The participants table, moved by hand to adverse events; the events table is set aside.
    app.placeFileIn({ domain: 'subject' }, 'ae');
    expect(app.state.files.ae.name).toBe('ADaM_ADSL.csv');
    app.select('data');
    q('[data-action="files"]').click();
    const tagged = (domain) => q(`.sva-file[data-domain="${domain}"] .sva-by-folder`);
    expect(q('.sva-file[data-domain="ae"]')).not.toBeNull();
    expect(tagged('ae')).toBeNull();
    // The files left where the rule put them still say so.
    expect(tagged('bds')).not.toBeNull();
    expect(tagged('eg')).not.toBeNull();
    expect(document.querySelectorAll('.sva-file .sva-by-folder')).toHaveLength(2);
  });

  it('APP-STUDY-021: a table of the 3_adam folder with no rule is named, with why, in the facts and the data view; a study with no note says none', async () => {
    const { files } = madeUpFolder('odd', 'ODD-1', [
      { folder: 'adam', id: 'ADaM_ADSL', label: 'Participants', text: 'USUBJID,ARM\nS1,A\n' },
      { folder: 'adam', id: 'ADaM_ADQS', label: 'Questionnaires', text: 'USUBJID,PARAM\nS1,Q\n' }
    ]);
    vi.stubGlobal('fetch', filesFetch(files));
    const mount = vi.fn((target) => target.append('the viewer'));
    globalThis.StudyViewer = { mount };
    mounted({ folders: [{ id: 'ODD-1', name: 'Odd', base: 'odd' }], ...ALL_CHARTS });
    app.select(STUDIES_VIEW_ID);
    q('[aria-label="Open Odd"]').click();
    await until(() => mount.mock.calls.length > 0);
    const why = 'no chart reads it; it is shown in the tables viewer only.';
    expect(
      app
        .portfolio()
        .studies.find((one) => one.current)
        .facts.slice(4)
    ).toEqual([
      { label: 'Charts read', value: 'ADaM_ADSL' },
      { label: 'Not charted', value: `ADaM_ADQS: ${why}` }
    ]);
    expect(
      [...document.querySelectorAll('.sva-folder-charts')].map((one) => one.textContent)
    ).toEqual(['Charts read: ADaM_ADSL.', `Not charted: ADaM_ADQS: ${why}`]);
  });

  it('APP-STUDY-021: a 3_adam table with column names and no rows is not said to be read: the facts and the data view name it under Not charted, with why, and the page loads the rest with no note', async () => {
    const { files } = madeUpFolder('bare', 'BARE-1', [
      { folder: 'adam', id: 'ADaM_ADSL', label: 'Participants', text: 'USUBJID,ARM\nS1,A\n' },
      { folder: 'adam', id: 'ADaM_ADAE', label: 'Adverse events', text: 'USUBJID,AEDECOD\n' }
    ]);
    vi.stubGlobal('fetch', filesFetch(files));
    const mount = vi.fn((target) => target.append('the viewer'));
    globalThis.StudyViewer = { mount };
    mounted({ folders: [{ id: 'BARE-1', name: 'Bare', base: 'bare' }], ...ALL_CHARTS });
    app.select(STUDIES_VIEW_ID);
    q('[aria-label="Open Bare"]').click();
    await until(() => mount.mock.calls.length > 0);
    const why =
      'it has column names but no rows, so no chart reads it; it is shown in the tables viewer only.';
    expect(
      app
        .portfolio()
        .studies.find((one) => one.current)
        .facts.slice(4)
    ).toEqual([
      { label: 'Charts read', value: 'ADaM_ADSL' },
      { label: 'Not charted', value: `ADaM_ADAE: ${why}` }
    ]);
    expect(
      [...document.querySelectorAll('.sva-folder-charts')].map((one) => one.textContent)
    ).toEqual(['Charts read: ADaM_ADSL.', `Not charted: ADaM_ADAE: ${why}`]);
    expect(Object.keys(app.state.files)).toEqual(['subject']);
    expect(app.state.notes).toEqual([]);
  });

  it('APP-STUDY-021: what RBQM reads is still the raw tables alone: the analysis tables handed to the charts add no standard table to it', async () => {
    vi.stubGlobal('fetch', repoFetch);
    globalThis.StudyViewer = { mount: vi.fn() };
    mounted({ folders: FOLDERS, ...ALL_CHARTS });
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => Object.keys(app.state.files).length > 0);
    const raw = rawStudy(app.state.raw, needs);
    // The nine raw domains gsm's metrics read; the vital signs, visits and ECG raw files are kept and not read.
    expect([...raw.tables.keys()]).toHaveLength(9);
    const standard = standardStudy(app.state.files, app.state.mappings, needs);
    // The analysis tables could stand in for some raw tables, were those missing.
    expect(standard.size).toBeGreaterThan(0);
    const support = supportOf(raw.tables, needs, standard);
    // Every table a standard file could stand in for is there as a raw table.
    expect([...standard.values()].filter((entry) => support.reads.has(entry.table))).toEqual([]);
    expect(support).toEqual(supportOf(raw.tables, needs));
  });

  it('APP-STUDY-022: the bundled study’s charts are drawn as its tables say: one arm, every event row handed on with no treatment-emergent flag, the ECG baseline flag on one Day 1 record per participant and test, and vitals with no reference range', async () => {
    vi.stubGlobal('fetch', repoFetch);
    globalThis.StudyViewer = { mount: vi.fn() };
    mounted({ folders: FOLDERS, ...ALL_CHARTS });
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => Object.keys(app.state.files).length > 0);
    const { files, mappings } = app.state;
    const status = app.status();
    // One arm only.
    expect(new Set(files.subject.rows.map((row) => row.ARM))).toEqual(new Set(['Treatment']));
    // Time to event: every event row is handed on, those before day 1 too; no
    // treatment-emergent flag is there to filter on, and none is made. The
    // chart itself leaves out those before day 1, and says so (the browser test).
    expect(status['time-to-event'].state).toBe('ready');
    expect(files.ae.columns).not.toContain('TRTEMFL');
    const tte = chartData('time-to-event', files, mappings, app.manifest);
    expect(tte.events).toHaveLength(files.ae.rows.length);
    expect(tte.events.some((row) => Number(row.ASTDY) < 1)).toBe(true);
    expect(tte.population).toBe(files.subject.rows);
    // QT explorer: ready on the ECG rows as they are. The baseline flag marks
    // one Day 1 record per participant and test, as ADaM does: BASE is the
    // result there, and the change is the result less BASE on every row.
    expect(status['qt-explorer'].state).toBe('ready');
    const flagged = files.eg.rows.filter((row) => row.ABLFL === 'Y');
    expect(flagged).toHaveLength(36);
    expect(new Set(flagged.map((row) => `${row.USUBJID} ${row.TEST}`)).size).toBe(36);
    expect(new Set(flagged.map((row) => row.USUBJID)).size).toBe(12);
    expect(new Set(flagged.map((row) => row.TEST)).size).toBe(3);
    expect(new Set(flagged.map((row) => row.VISIT))).toEqual(new Set(['Day 1']));
    for (const row of flagged) expect(row.BASE).toBe(row.STRESN);
    for (const row of files.eg.rows) {
      expect(Number(row.CHG)).toBeCloseTo(Number(row.STRESN) - Number(row.BASE), 6);
    }
    expect(chartData('qt-explorer', files, mappings, app.manifest)).toBe(files.eg.rows);
    // Participant profile: ready, the vitals rows with no reference range handed on as they are.
    expect(status['participant-profile'].state).toBe('ready');
    const vitals = files.bds.rows.filter((row) => row.STNRHI === '');
    expect(vitals).toHaveLength(544);
  });

  it('APP-STUDY-021: each number the page says of the bundled study’s charts is what its 3_adam tables hold', () => {
    const dir = path.join(
      root,
      fixture.source,
      'snapshots',
      fixtureIndex.snapshots.at(-1).date,
      '3_adam'
    );
    const table = (id) => parseCsv(readFileSync(path.join(dir, `${id}.csv`), 'utf8')).rows;
    const [labs, vitals, events] = ['ADaM_ADLB', 'ADaM_ADVS', 'ADaM_ADAE'].map(table);
    // Labs: panels, no units, one range for every row, and none of the single tests the three charts need.
    expect(new Set(labs.map((row) => row.STRESU))).toEqual(new Set(['']));
    expect(new Set(labs.map((row) => `${row.STNRLO} to ${row.STNRHI}`))).toEqual(
      new Set(['10 to 50'])
    );
    const tests = new Set(labs.map((row) => row.TEST));
    expect(tests.size).toBe(5);
    for (const one of ['ALT', 'Total bilirubin', 'Creatinine']) expect(tests.has(one)).toBe(false);
    expect(CAVEAT[1]).toContain('ALT, Total bilirubin or Creatinine');
    // Vital signs: no range in any row, and the two participants the sentence names.
    expect(vitals).toHaveLength(544);
    expect(vitals.every((row) => row.STNRLO === '' && row.STNRHI === '')).toBe(true);
    const spans = (test) => {
      const by = new Map();
      for (const row of vitals.filter((one) => one.TEST === test)) {
        by.set(row.USUBJID, [...(by.get(row.USUBJID) || []), Number(row.STRESN)]);
      }
      return [...by.values()].map((values) => [Math.min(...values), Math.max(...values)]);
    };
    expect(spans('Height')).toContainEqual([153.3, 190.2]);
    expect(spans('Weight')).toContainEqual([81.5, 101.1]);
    expect(new Set(vitals.filter((row) => row.TEST === 'Height').map((row) => row.STRESU))).toEqual(
      new Set(['cm'])
    );
    expect(new Set(vitals.filter((row) => row.TEST === 'Weight').map((row) => row.STRESU))).toEqual(
      new Set(['kg'])
    );
    expect(CAVEAT[2]).toContain('153.3 to 190.2 cm');
    expect(CAVEAT[2]).toContain('81.5 to 101.1 kg');
    // Adverse events: 16 of 42 before day 1, the earliest on day -28, and no flag to tell them apart.
    expect(events).toHaveLength(42);
    const before = events.filter((row) => Number(row.ASTDY) < 1);
    expect(before).toHaveLength(16);
    expect(Math.min(...events.map((row) => Number(row.ASTDY)))).toBe(-28);
    expect(Object.keys(events[0])).not.toContain('TRTEMFL');
    expect(CAVEAT[4]).toMatch(
      /^16 of the 42 adverse events start before day 1 \(the earliest on day -28\)/
    );
    // The page says what studies.js says.
    expect(chartsNoteOf(fixture.id)).toEqual(CAVEAT);
  });

  it('APP-STUDY-014: the files the app offers for download from a simulated folder study say so in their names, and from one of no stated origin keep theirs', async () => {
    vi.stubGlobal('fetch', repoFetch);
    globalThis.StudyViewer = { mount: vi.fn() };
    mounted({ folders: FOLDERS });
    expect(fixture.origin).toBe('simulated');
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => app.state.raw.length > 0);
    expect(app.downloadName('Raw_AE.csv')).toBe('simulated-Raw_AE.csv');
    expect(app.downloadName('study-viz-mapping.json')).toBe('simulated-study-viz-mapping.json');
    app.destroy();
    mounted({ folders: [{ ...FOLDERS[0], origin: undefined }] });
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => app.state.raw.length > 0);
    expect(app.downloadName('Raw_AE.csv')).toBe('Raw_AE.csv');
  });

  it('APP-STUDY-017: a study whose index lists only 3_adam still opens: it is the study in use, its facts show, the tables viewer shows its folder group, and its participants table is what the charts read', async () => {
    const text = 'USUBJID,ARM\nS1,A\nS2,B\n';
    const index = makeIndex({
      studyId: 'ADAM-ONLY',
      name: 'ADaM only',
      note: 'Made up for the test.',
      snapshots: [
        {
          date: '2021-06-30',
          tables: {
            adam: [
              {
                id: 'ADaM_ADSL',
                label: 'Participants',
                rows: 2,
                columns: ['USUBJID', 'ARM'],
                bytes: new TextEncoder().encode(text).length,
                sha256: createHash('sha256').update(text).digest('hex')
              }
            ]
          }
        }
      ]
    });
    const files = {
      'adam-only/index.json': JSON.stringify(index),
      'adam-only/snapshots/2021-06-30/3_adam/ADaM_ADSL.csv': text
    };
    vi.stubGlobal('fetch', async (url) => {
      if (!(url in files)) return { ok: false, status: 404 };
      const bytes = new TextEncoder().encode(files[url]);
      return {
        ok: true,
        status: 200,
        text: async () => files[url],
        arrayBuffer: async () => bytes.buffer
      };
    });
    const mount = vi.fn((target) => target.append('the viewer'));
    globalThis.StudyViewer = { mount };
    mounted({
      folders: [{ id: 'ADAM-ONLY', name: 'ADaM only', base: 'adam-only', origin: 'simulated' }]
    });
    app.select(STUDIES_VIEW_ID);
    q('[aria-label="Open ADaM only"]').click();
    await until(() => mount.mock.calls.length > 0);
    const { study } = mount.mock.calls.at(-1)[1];
    expect(study.tables.map((table) => [table.id, table.group])).toEqual([['ADaM_ADSL', '3 ADaM']]);
    expect(app.state.raw).toEqual([]);
    expect(app.state.selected).toBe('data');
    const current = app.portfolio().studies.find((one) => one.current);
    expect(current.id).toBe('folder:ADAM-ONLY');
    expect(current.files).toBe(1);
    expect(Object.keys(app.state.files)).toEqual(['subject']);
    expect(current.facts).toEqual([
      { label: 'Read from', value: 'A study folder (ADAM-ONLY)' },
      { label: 'Snapshot', value: '2021-06-30' },
      { label: 'Tables', value: '1 in 1 of 1 folders' },
      { label: 'Checksums', value: 'Every table matches its index' },
      { label: 'Charts read', value: 'ADaM_ADSL' }
    ]);
    expect(app.downloadName('ADaM_ADSL.csv')).toBe('simulated-ADaM_ADSL.csv');
  });

  it('APP-STUDY-021: a study with no 3_adam folder opens as before: no file for the charts, 0 charts ready, and only the four facts', async () => {
    const { files } = madeUpFolder('raw-only', 'RAW-ONLY', [
      { folder: 'raw', id: 'Raw_AE', label: 'Adverse events', text: 'subjid,aeterm\nS1,Nausea\n' }
    ]);
    vi.stubGlobal('fetch', filesFetch(files));
    globalThis.StudyViewer = { mount: vi.fn() };
    mounted({ folders: [{ id: 'RAW-ONLY', name: 'Raw only', base: 'raw-only' }], ...ALL_CHARTS });
    app.select(STUDIES_VIEW_ID);
    q('[aria-label="Open Raw only"]').click();
    await until(() => app.state.raw.length > 0);
    expect(app.state.raw.map((file) => file.name)).toEqual(['Raw_AE.csv']);
    expect(app.state.files).toEqual({});
    expect(app.state.named.charts).toBeNull();
    const current = app.portfolio().studies.find((one) => one.current);
    expect(current.support).toMatchObject({ ready: 0, total: 18 });
    expect(current.facts.map((fact) => fact.label)).toEqual([
      'Read from',
      'Snapshot',
      'Tables',
      'Checksums'
    ]);
  });

  it('APP-STUDY-023: a study shaped as study.portfolio’s (its participants and adverse events only) is read with no alias and no derived column: 1 of 18 charts ready, and each adverse events chart that is not says what it lacks', async () => {
    const fixtureDir = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      'fixtures/portfolio-adam'
    );
    const text = (id) => readFileSync(path.join(fixtureDir, `${id}.csv`), 'utf8');
    const { files } = madeUpFolder('demo-301', 'DEMO-301', [
      { folder: 'adam', id: 'ADaM_ADSL', label: 'Participants', text: text('ADaM_ADSL') },
      { folder: 'adam', id: 'ADaM_ADAE', label: 'Adverse events', text: text('ADaM_ADAE') }
    ]);
    vi.stubGlobal('fetch', filesFetch(files));
    globalThis.StudyViewer = { mount: vi.fn() };
    mounted({ folders: [{ id: 'DEMO-301', name: 'Demo 301', base: 'demo-301' }], ...ALL_CHARTS });
    app.select(STUDIES_VIEW_ID);
    q('[aria-label="Open Demo 301"]').click();
    await until(() => Object.keys(app.state.files).length > 0);
    expect(Object.keys(app.state.files)).toEqual(['subject', 'ae']);
    // No column is read under another name: every one found is found as it is named.
    for (const mapping of Object.values(app.state.mappings)) {
      for (const row of Object.values(mapping.columns)) {
        if (row.value) expect(row.source).toBe('same name');
      }
    }
    const current = app.portfolio().studies.find((one) => one.current);
    expect(current.support).toMatchObject({ ready: 1, total: 18 });
    expect(app.status()['ae-explorer'].state).toBe('ready');
    const lacking = notReady(app);
    expect(lacking['ae-timelines']).toEqual(['missing', ['Severity']]);
    expect(lacking['time-to-event']).toEqual(['missing', ['End-of-study day']]);
    // The rest read files the study does not have.
    for (const [module, [state]] of Object.entries(lacking)) {
      if (module === 'ae-timelines' || module === 'time-to-event') continue;
      expect([module, state]).toEqual([module, 'no file']);
    }
    expect(Object.keys(lacking)).toHaveLength(17);
    expect(current.facts.slice(4)).toEqual([
      { label: 'Charts read', value: 'ADaM_ADSL, ADaM_ADAE' }
    ]);
  });

  it('APP-STUDY-017: where the browser has no Web Crypto, the study still opens and its Checksums fact says they were not checked', async () => {
    vi.stubGlobal('crypto', undefined);
    const read = await readFolderStudy(fixture.source, { fetch: repoFetch });
    expect(read.checked).toBe(false);
    const named = folderNamed(FOLDERS[0], read);
    expect(named.facts[3]).toEqual({
      label: 'Checksums',
      value: 'Not checked in this browser'
    });
    expect(named.folder.tables).toHaveLength(45);
  });

  it('APP-STUDY-017: an open overtaken by another study being chosen says nothing more, and the other study is in use', async () => {
    let answer;
    vi.stubGlobal(
      'fetch',
      (url) =>
        new Promise((resolve) => {
          answer = () => resolve(repoFetch(url));
        })
    );
    mounted({ folders: FOLDERS });
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    expect(app.portfolio().busy).toBe(`Opening ${fixture.name}…`);
    await app.loadDemo('one');
    expect(app.portfolio().busy).toBe('');
    answer();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(app.portfolio().busy).toBe('');
    expect(app.portfolio().problem).toBe('');
    expect(app.portfolio().studies.find((one) => one.current).id).toBe('demo:one');
    expect(app.state.named).toBeNull();
    // Nothing of the folder study is left behind: not its raw tables, not its charts’ files.
    expect(app.state.raw).toEqual([]);
    expect(Object.values(app.state.files).map((file) => file.name)).toEqual(['dm.csv']);
  });

  it('APP-STUDY-017: a folder that did not open is no longer said once another study opens, of any kind', async () => {
    let good = false;
    vi.stubGlobal('fetch', async (url) => (good ? repoFetch(url) : { ok: false, status: 404 }));
    mounted({ folders: FOLDERS });
    app.select(STUDIES_VIEW_ID);
    const openFolder = () => q(`[aria-label="Open ${fixture.name}"]`).click();
    openFolder();
    await until(() => Boolean(app.portfolio().problem));
    expect(app.portfolio().problem).toContain(`${fixture.name} did not open.`);
    // A demo study opened after it.
    await app.loadDemo('one');
    expect(app.portfolio().problem).toBe('');
    // The folder failing again, then opening.
    app.select(STUDIES_VIEW_ID);
    openFolder();
    await until(() => Boolean(app.portfolio().problem));
    good = true;
    app.select(STUDIES_VIEW_ID);
    openFolder();
    await until(() => app.state.raw.length > 0);
    expect(app.portfolio().problem).toBe('');
    expect(app.portfolio().studies.find((one) => one.current).id).toBe(`folder:${fixture.id}`);
  });

  it('APP-STUDY-017: says so on the Studies view when the folder cannot be read, and leaves the study in use as it was', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }));
    mounted({ folders: FOLDERS });
    await app.loadDemo('one');
    app.select(STUDIES_VIEW_ID);
    q(`[aria-label="Open ${fixture.name}"]`).click();
    await until(() => Boolean(app.portfolio().problem));
    expect(app.portfolio().problem).toContain(`${fixture.name} did not open.`);
    expect(app.portfolio().problem).toContain('index.json');
    expect(app.portfolio().studies.find((one) => one.current).id).toBe('demo:one');
  });
});
