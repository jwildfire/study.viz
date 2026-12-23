// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import manifest from '../../../src/data/portfolio.json';
import { mountApp } from '../../../src/app/page.js';
import { STUDIES_VIEW_ID } from '../../../src/app/portfolio.js';
import { STYLES } from '../../../src/app/styles.js';
import { FOLDER_STUDIES } from '../../../src/app/studies.js';
import { PORTFOLIO_ADDRESS } from '../../../src/app/portfolio-config.js';
import {
  PORTFOLIO_LOADING,
  PORTFOLIO_TIME_LIMIT_MS,
  portfolioTooSlow
} from '../../../src/app/folder-view.js';

// The Studies view lists the folder studies a portfolio index lists, after the
// other studies; while the index is read it says so, a study that is not
// published (or whose path is refused) is listed with a sentence saying why it
// cannot be opened, and when the index cannot be read the bundled studies are
// listed with one line saying why (folder-view.js's portfolioFolderStudies).

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [fixture] = FOLDER_STUDIES;
const DM = { name: 'dm.csv', text: 'USUBJID,ARM,SEX\nS1,A,F\nS2,B,M\n' };
const DEMO = [
  { id: 'one', label: 'Study one', description: 'The first.', files: ['dm.csv'], dir: '' }
];
const BUNDLED = [
  {
    id: fixture.id,
    name: fixture.name,
    about: fixture.about,
    origin: fixture.origin,
    base: fixture.dir
  }
];
const bundledIndex = JSON.parse(readFileSync(path.join(root, 'site', PORTFOLIO_ADDRESS), 'utf8'));

/** The site as it is served: every address is read from the repository's site/ folder. */
const siteResponse = (url) => {
  try {
    const bytes = readFileSync(path.join(root, 'site', decodeURIComponent(url)));
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => bytes.toString('utf8'),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
    };
  } catch {
    return { ok: false, status: 404, headers: { get: () => null } };
  }
};
/** The served site, with the portfolio index replaced by `index` (an object, or text). */
const siteWith = (index) =>
  vi.fn(async (url) => {
    if (url !== PORTFOLIO_ADDRESS) return siteResponse(url);
    const text = typeof index === 'string' ? index : JSON.stringify(index);
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => text };
  });

let app = null;
afterEach(() => {
  if (app) app.destroy();
  app = null;
  document.body.innerHTML = '';
  delete globalThis.StudyViewer;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mounted(
  fetch,
  { portfolioIndex = true, demo = { base: './', studies: DEMO }, libraries } = {}
) {
  vi.stubGlobal('fetch', fetch);
  document.body.innerHTML = '<div id="app"></div>';
  app = mountApp('#app', {
    charts: {},
    manifest,
    portfolio: true,
    ...(demo ? { demo } : {}),
    ...(libraries ? { libraries } : {}),
    viewer: { url: './study.viewer.js', global: 'StudyViewer' },
    fetchText: async () => DM.text,
    folders: BUNDLED,
    portfolioIndex
  });
  return app;
}
const q = (selector) => document.querySelector(selector);
const rows = () =>
  [...document.querySelectorAll('.sva-studies-row:not(.sva-studies-top)')].map(
    (row) => row.dataset.study
  );
const until = async (test) => {
  for (let tries = 0; tries < 400 && !test(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};
const listedBy = async (fetch) => {
  mounted(fetch);
  app.select(STUDIES_VIEW_ID);
  await until(() => !app.portfolio().loading);
};
const study = (over = {}) => ({
  id: 'SIM-TWO',
  title: 'Second study',
  origin: 'simulated',
  phase: 'Phase 3',
  path: 'SIM-TWO',
  run: { published: true, snapshots: ['2020-01-31', '2020-02-29'] },
  ...over
});

describe('the Studies view, listed from the portfolio index', () => {
  it('APP-STUDY-020: says the list is being read while the index is on its way, and lists the demo studies meanwhile', async () => {
    let answer;
    const waiting = new Promise((resolve) => {
      answer = resolve;
    });
    mounted(
      vi.fn((url) => (url === PORTFOLIO_ADDRESS ? waiting : Promise.resolve(siteResponse(url))))
    );
    app.select(STUDIES_VIEW_ID);
    expect(app.portfolio().loading).toBe(PORTFOLIO_LOADING);
    // Its own line, never another source's busy sentence.
    expect(app.portfolio().busy).toBe('');
    expect(rows()).toEqual(['demo:one']);
    const busy = [...document.querySelectorAll('.sva-studies-lede')].find(
      (line) => line.textContent === PORTFOLIO_LOADING
    );
    expect(busy.getAttribute('role')).toBe('status');
    // Read once, however often the list is asked for.
    app.portfolio();
    app.portfolio();
    expect(fetch.mock.calls.filter(([url]) => url === PORTFOLIO_ADDRESS)).toHaveLength(1);
    answer(siteResponse(PORTFOLIO_ADDRESS));
    await until(() => !app.portfolio().loading);
    expect(rows()).toEqual(['demo:one', `folder:${fixture.id}`]);
  });

  it('APP-STUDY-020: the line saying the list is being read never takes another source’s busy sentence, and is never said under the chip', async () => {
    const said = { busy: 'Opening READY-A…' };
    const library = {
      name: 'sim',
      source: {
        id: 'sim',
        label: 'Simulate',
        render() {},
        studies: {
          list: () => ({
            studies: [{ id: 'preset:a', name: 'READY-A', kind: 'Simulated', open: () => {} }],
            ...said
          })
        }
      }
    };
    let answer;
    const waiting = new Promise((resolve) => {
      answer = resolve;
    });
    mounted(
      vi.fn((url) => (url === PORTFOLIO_ADDRESS ? waiting : Promise.resolve(siteResponse(url)))),
      { libraries: [library] }
    );
    await app.ready;
    expect(app.portfolio().busy).toBe('Opening READY-A…');
    expect(app.portfolio().loading).toBe(PORTFOLIO_LOADING);
    said.busy = '';
    // The reader chooses the other source's study from the chip: nothing about
    // the folder studies' list is said under the chip while it opens.
    q('[data-action="study-chip"]').click();
    expect(q('.sva-chip-menu .sva-chip-busy').textContent).toBe(PORTFOLIO_LOADING);
    said.busy = 'Opening READY-A…';
    q('.sva-chip-item[data-study="preset:a"]').click();
    app.retag();
    expect(q('.sva-chip-slot .sva-chip-said').textContent).toBe('Opening READY-A…');
    said.busy = '';
    app.retag();
    expect(q('.sva-chip-slot .sva-chip-said')).toBeNull();
    answer(siteResponse(PORTFOLIO_ADDRESS));
    await until(() => !app.portfolio().loading);
  });

  it(`APP-STUDY-020: gives the index ${PORTFOLIO_TIME_LIMIT_MS / 1000} seconds to arrive, then lists the bundled studies with a plain sentence why, and a late answer changes nothing`, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let answer;
    const never = new Promise((resolve) => {
      answer = resolve;
    });
    mounted(
      vi.fn((url) => (url === PORTFOLIO_ADDRESS ? never : Promise.resolve(siteResponse(url))))
    );
    app.select(STUDIES_VIEW_ID);
    expect(app.portfolio().loading).toBe(PORTFOLIO_LOADING);
    await vi.advanceTimersByTimeAsync(PORTFOLIO_TIME_LIMIT_MS - 1);
    expect(app.portfolio().loading).toBe(PORTFOLIO_LOADING);
    expect(app.portfolio().note).toBe('');
    await vi.advanceTimersByTimeAsync(1);
    const note = `The folder studies listed are the ones bundled with this page. ${portfolioTooSlow(PORTFOLIO_ADDRESS)}`;
    expect(note).toBe(
      `The folder studies listed are the ones bundled with this page. The portfolio index (${PORTFOLIO_ADDRESS}) took too long: it did not arrive within 10 seconds.`
    );
    expect(app.portfolio().loading).toBe('');
    expect(app.portfolio().note).toBe(note);
    expect(rows()).toEqual(['demo:one', `folder:${fixture.id}`]);
    expect(document.querySelectorAll('[data-note="portfolio-fallback"]')).toHaveLength(1);
    // The index arrives late, listing another study: nothing changes.
    answer(siteWith({ ...bundledIndex, studies: [study({ id: 'SIM-LATE' })] })(PORTFOLIO_ADDRESS));
    await vi.advanceTimersByTimeAsync(PORTFOLIO_TIME_LIMIT_MS);
    expect(app.portfolio().note).toBe(note);
    expect(rows()).toEqual(['demo:one', `folder:${fixture.id}`]);
    expect(q(`[aria-label="Open ${fixture.name}"]`)).not.toBeNull();
  });

  it('APP-STUDY-020: lists the bundled index’s study after the other studies, with the Folder pill, its phase, the simulated marking and its snapshot dates, and opens it', async () => {
    const mount = vi.fn((target) => target.append('the viewer'));
    globalThis.StudyViewer = { mount };
    await listedBy(vi.fn(async (url) => siteResponse(url)));
    const list = app.portfolio().studies;
    expect(list.map((one) => [one.id, one.kind])).toEqual([
      ['demo:one', 'Demo'],
      [`folder:${fixture.id}`, 'Folder']
    ]);
    const [, listed] = list;
    expect(listed.name).toBe(bundledIndex.studies[0].title);
    expect(listed.about).toBe('Phase 2. Simulated: every row is synthetic. Snapshot 2012-03-31.');
    expect(listed.unavailable).toBeUndefined();
    expect(app.portfolio().note).toBe('');
    expect(q('[data-note="portfolio-fallback"]')).toBeNull();
    const row = q(`.sva-studies-row[data-study="folder:${fixture.id}"]`);
    expect(row.querySelector('.sva-kind-folder').textContent).toBe('Folder');
    expect(row.textContent).toContain('Snapshot 2012-03-31.');
    row.querySelector(`[aria-label="Open ${listed.name}"]`).click();
    await until(() => mount.mock.calls.length > 0);
    expect(mount.mock.calls.at(-1)[1].study.tables).toHaveLength(45);
    expect(app.state.named).toMatchObject({
      id: `folder:${fixture.id}`,
      kind: 'Folder',
      origin: 'simulated'
    });
    expect(app.downloadName('Raw_AE.csv')).toBe('simulated-Raw_AE.csv');
  });

  it('APP-STUDY-020: lists a study whose data is not published, or that has no run, with a plain sentence why it cannot be opened, and no Open button', async () => {
    const { run, ...noRun } = study({ id: 'SIM-NO-RUN', title: 'Not run yet' });
    expect(run).toBeDefined();
    await listedBy(
      siteWith({
        ...bundledIndex,
        studies: [
          ...bundledIndex.studies,
          study({ run: { published: false, snapshots: ['2020-01-31'] } }),
          noRun
        ]
      })
    );
    expect(rows()).toEqual([
      'demo:one',
      `folder:${fixture.id}`,
      'folder:SIM-TWO',
      'folder:SIM-NO-RUN'
    ]);
    const said =
      'Listed in the portfolio, but its data is not published yet, so it cannot be opened.';
    for (const [id, dates] of [
      ['SIM-TWO', 'Snapshot 2020-01-31.'],
      ['SIM-NO-RUN', 'No snapshot dates listed.']
    ]) {
      const row = q(`.sva-studies-row[data-study="folder:${id}"]`);
      expect(row.querySelector('[data-action="open"]')).toBeNull();
      expect(row.querySelector('[data-action="unavailable"]').textContent).toBe(said);
      expect(row.textContent).toContain(dates);
    }
    const entry = app.portfolio().studies.find((one) => one.id === 'folder:SIM-TWO');
    expect(entry.open).toBeUndefined();
    expect(entry.unavailable).toBe(said);
    // In the chip's list too: shown, and not chosen.
    q('[data-action="study-chip"]').click();
    const item = q('.sva-chip-item[data-study="folder:SIM-TWO"]');
    expect(item.disabled).toBe(true);
    expect(item.title).toBe(said);
    // The reason is in small visible words too, not only on hover.
    expect(item.querySelector('.sva-chip-why').textContent).toBe(said);
    expect(q(`.sva-chip-item[data-study="folder:${fixture.id}"]`).disabled).toBe(false);
    expect(
      q(`.sva-chip-item[data-study="folder:${fixture.id}"]`).querySelector('.sva-chip-why')
    ).toBeNull();
  });

  it('APP-STUDY-020: lists a study with no phase with no stray stop or space, and one marked published with no snapshot dates as one that cannot be opened, dimmed in the chip', async () => {
    // In the bundled study's folder, so that it can be opened.
    const { phase, ...noPhase } = study({
      id: 'SIM-NO-PHASE',
      title: 'No phase',
      path: bundledIndex.studies[0].path
    });
    expect(phase).toBeDefined();
    await listedBy(
      siteWith({
        ...bundledIndex,
        studies: [
          ...bundledIndex.studies,
          noPhase,
          study({ id: 'SIM-EMPTY', title: 'Empty', run: { published: true, snapshots: [] } })
        ]
      })
    );
    const list = app.portfolio().studies;
    const bare = list.find((one) => one.id === 'folder:SIM-NO-PHASE');
    expect(bare.about).toBe('Simulated: every row is synthetic. Snapshots 2020-01-31, 2020-02-29.');
    expect(bare.open).toBeDefined();
    const said =
      'Listed in the portfolio, but it cannot be opened: it is marked published but lists no snapshot dates.';
    const empty = list.find((one) => one.id === 'folder:SIM-EMPTY');
    expect(empty.open).toBeUndefined();
    expect(empty.unavailable).toBe(said);
    const row = q('.sva-studies-row[data-study="folder:SIM-EMPTY"]');
    expect(row.querySelector('[data-action="open"]')).toBeNull();
    expect(row.querySelector('[data-action="unavailable"]').textContent).toBe(said);
    expect(row.textContent).toContain('No snapshot dates listed.');
    const noPhaseRow = q('.sva-studies-row[data-study="folder:SIM-NO-PHASE"]');
    expect(noPhaseRow.querySelector('[aria-label="Open No phase"]')).not.toBeNull();
    q('[data-action="study-chip"]').click();
    const item = q('.sva-chip-item[data-study="folder:SIM-EMPTY"]');
    expect(item.disabled).toBe(true);
    expect(item.querySelector('.sva-chip-why').textContent).toBe(said);
    expect(q('.sva-chip-item[data-study="folder:SIM-NO-PHASE"]').disabled).toBe(false);
    // Opened, the chip's own line about it has no stray stop or space either.
    globalThis.StudyViewer = { mount: vi.fn() };
    noPhaseRow.querySelector('[aria-label="Open No phase"]').click();
    await until(() => app.state.named && app.state.named.id === 'folder:SIM-NO-PHASE');
    expect(app.portfolio().studies.find((one) => one.current).about).toBe(
      'Simulated: every row is synthetic. Snapshots 2020-01-31, 2020-02-29.'
    );
    q('.sva-chip-info').click();
    const about = q('.sva-chip-about').textContent;
    expect(about).toBe('Simulated: every row is synthetic. Snapshots 2020-01-31, 2020-02-29.');
  });

  it('APP-STUDY-020: styles a study that cannot be opened as one: no pointer, no hover highlight, dimmed; its long reason wraps', () => {
    expect(STYLES).toContain('.sva-chip-item:disabled{cursor:default;opacity:.6}');
    expect(STYLES).toContain('.sva-chip-item:disabled:hover{background:none}');
    expect(STYLES).toMatch(/\.sva-chip-why\{[^}]*overflow-wrap:anywhere/);
    expect(STYLES).toMatch(/\.sva-studies-why\{[^}]*overflow-wrap:anywhere/);
  });

  it('APP-STUDY-020: when the chip’s list opens, puts focus on the first study that can be opened', async () => {
    // No demo study, so the list starts with the two that cannot be opened.
    mounted(
      siteWith({
        ...bundledIndex,
        studies: [
          study({ id: 'SIM-A', run: { published: false, snapshots: [] } }),
          study({ id: 'SIM-B', path: '../away' }),
          study({ id: 'SIM-C' })
        ]
      }),
      { demo: null }
    );
    app.portfolio();
    await until(() => !app.portfolio().loading);
    q('[data-action="study-chip"]').click();
    const items = [...document.querySelectorAll('.sva-chip-item')];
    expect(items.map((item) => [item.dataset.study, item.disabled])).toEqual([
      ['folder:SIM-A', true],
      ['folder:SIM-B', true],
      ['folder:SIM-C', false]
    ]);
    expect(document.activeElement).toBe(items[2]);
  });

  it('APP-STUDY-020: lists a study whose path is refused as a problem, with the reason, and never fetches from it', async () => {
    const fetch = siteWith({
      ...bundledIndex,
      studies: [...bundledIndex.studies, study({ id: 'SIM-BAD', path: '../elsewhere' })]
    });
    await listedBy(fetch);
    const row = q('.sva-studies-row[data-study="folder:SIM-BAD"]');
    expect(row.querySelector('[data-action="open"]')).toBeNull();
    expect(row.querySelector('[data-action="unavailable"]').textContent).toBe(
      `Listed in the portfolio, but it cannot be opened: its folder's path (../elsewhere) is refused: it holds "..".`
    );
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([PORTFOLIO_ADDRESS]);
  });

  it('APP-STUDY-020: says where a study’s rows come from when it is not simulated', async () => {
    await listedBy(
      siteWith({
        ...bundledIndex,
        studies: [
          study({
            id: 'SIM-PUB',
            origin: 'public',
            run: { published: true, snapshots: ['2020-01-31'] }
          })
        ]
      })
    );
    const entry = app.portfolio().studies.find((one) => one.id === 'folder:SIM-PUB');
    expect(entry.about).toBe('Phase 3. Origin: public. Snapshot 2020-01-31.');
    expect(q('.sva-studies-row[data-study="folder:SIM-PUB"]').textContent).toContain(
      'Origin: public.'
    );
  });

  it('APP-STUDY-020: reads the index with the fetch handed in as portfolioIndex: {fetch}, and not the page’s own', async () => {
    const own = vi.fn(async (url) => siteResponse(url));
    const handed = siteWith({ ...bundledIndex, studies: [study({ id: 'SIM-HANDED' })] });
    mounted(own, { portfolioIndex: { fetch: handed } });
    app.select(STUDIES_VIEW_ID);
    await until(() => !app.portfolio().loading);
    expect(handed.mock.calls.map(([url]) => url)).toEqual([PORTFOLIO_ADDRESS]);
    expect(own.mock.calls.map(([url]) => url)).not.toContain(PORTFOLIO_ADDRESS);
    expect(rows()).toEqual(['demo:one', 'folder:SIM-HANDED']);
  });

  it('APP-STUDY-020: shows every text from the index as text, never as markup', async () => {
    await listedBy(
      siteWith({
        ...bundledIndex,
        studies: [
          study({ id: 'SIM-X', title: '<img src=x onerror="alert(1)">', phase: '<b>P</b>' })
        ]
      })
    );
    const row = q('.sva-studies-row[data-study="folder:SIM-X"]');
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('b')).toBeNull();
    expect(row.querySelector('strong').textContent).toBe('<img src=x onerror="alert(1)">');
  });

  it('APP-STUDY-020: when the index cannot be read, lists the bundled studies in its place, with one line saying so and why', async () => {
    for (const [fetch, reason] of [
      [
        vi.fn(async (url) =>
          url === PORTFOLIO_ADDRESS
            ? { ok: false, status: 404, headers: { get: () => null } }
            : siteResponse(url)
        ),
        `The portfolio index is missing (${PORTFOLIO_ADDRESS} was answered with HTTP 404).`
      ],
      [siteWith('{ not json'), `${PORTFOLIO_ADDRESS} is not a portfolio index: it is not JSON.`],
      [
        siteWith({ ...bundledIndex, studies: 'none' }),
        `${PORTFOLIO_ADDRESS} is not a portfolio index this reader knows: it lists no studies.`
      ],
      [
        vi.fn(async (url) => {
          if (url === PORTFOLIO_ADDRESS) throw new TypeError('Failed to fetch');
          return siteResponse(url);
        }),
        `The portfolio index (${PORTFOLIO_ADDRESS}) could not be read: the network did not answer.`
      ]
    ]) {
      await listedBy(fetch);
      // Said once, in plain words: never the browser's own.
      const note = `The folder studies listed are the ones bundled with this page. ${reason}`;
      expect(note).not.toContain('Failed to fetch');
      expect(note.match(/could not be read/g) || []).toHaveLength(
        reason.includes('could not be read') ? 1 : 0
      );
      expect(app.portfolio().note).toBe(note);
      expect(app.portfolio().problem).toBe('');
      expect(rows()).toEqual(['demo:one', `folder:${fixture.id}`]);
      const lines = document.querySelectorAll('[data-note="portfolio-fallback"]');
      expect(lines).toHaveLength(1);
      expect(lines[0].textContent).toBe(note);
      // The bundled study still opens.
      expect(q(`[aria-label="Open ${fixture.name}"]`)).not.toBeNull();
      app.destroy();
      app = null;
    }
  });
});
