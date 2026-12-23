// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import manifest from '../../../src/data/portfolio.json';
import { mountApp } from '../../../src/app/page.js';
import { STUDIES_VIEW_ID } from '../../../src/app/portfolio.js';
import { FOLDER_STUDIES } from '../../../src/app/studies.js';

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
  { id: fixture.id, name: fixture.name, about: fixture.about, base: fixture.source }
];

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
  it('APP-STUDY-017: is listed on the Studies view after the demo studies, marked as read from a folder, and only on a page that asks for it', () => {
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

  it('APP-STUDY-017: opened, it is shown in the tables viewer, its tables grouped by folder in the layout’s order, and its raw tables are the files in use', async () => {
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
    expect(current.facts.map((fact) => fact.label)).toEqual([
      'Read from',
      'Snapshot',
      'Tables',
      'Checksums'
    ]);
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
