// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import manifest from '../../../src/data/portfolio.json';
import { mountApp } from '../../../src/app/page.js';
import { STUDIES_VIEW_ID } from '../../../src/app/portfolio.js';
import { FOLDER_STUDIES } from '../../../src/app/studies.js';
import { makeIndex, readFolderStudy } from '../../../src/app/folder-study.js';
import { folderNamed } from '../../../src/app/folder-view.js';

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

  it('APP-STUDY-017: opened, it is shown in the tables viewer, its tables grouped by folder in the layout’s order, and its raw tables are what the charts read', async () => {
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
    expect(Object.keys(app.state.files)).toEqual([]);
    expect(current.files).toBe(12);
    expect(current.facts).toEqual([
      { label: 'Read from', value: `A study folder (${fixture.id})` },
      { label: 'Snapshot', value: '2012-03-31' },
      { label: 'Tables', value: '45 in 6 of 6 folders' },
      { label: 'Checksums', value: 'Every table matches its index' }
    ]);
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

  it('APP-STUDY-017: a study whose index lists only 3_adam still opens: it is the study in use, its facts show, and the tables viewer shows its folder group, with no files for the charts', async () => {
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
    expect(current.files).toBe(0);
    expect(current.facts).toEqual([
      { label: 'Read from', value: 'A study folder (ADAM-ONLY)' },
      { label: 'Snapshot', value: '2021-06-30' },
      { label: 'Tables', value: '1 in 1 of 1 folders' },
      { label: 'Checksums', value: 'Every table matches its index' }
    ]);
    expect(app.downloadName('ADaM_ADSL.csv')).toBe('simulated-ADaM_ADSL.csv');
  });

  it('APP-STUDY-017: where the browser has no Web Crypto, the study still opens and its Checksums fact says they were not checked', async () => {
    vi.stubGlobal('crypto', undefined);
    const read = await readFolderStudy(fixture.source, { fetch: repoFetch });
    expect(read.checked).toBe(false);
    const named = folderNamed(FOLDERS[0], read);
    expect(named.facts.at(-1)).toEqual({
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
