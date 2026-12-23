import { describe, it, expect } from 'vitest';
import {
  MAX_PORTFOLIO_BYTES,
  MAX_PORTFOLIO_STUDIES,
  PORTFOLIO_FORMAT,
  makePortfolio,
  portfolioOverLimits,
  portfolioProblems,
  readPortfolio,
  studyPathProblem
} from '../../../src/app/portfolio-index.js';
import {
  PORTFOLIO_ADDRESS,
  plainPathProblem,
  portfolioAddressProblem
} from '../../../src/app/portfolio-config.js';

// A portfolio index (docs/FOLDER_STUDY.md, "The portfolio index"): the list of
// study folders a portfolio holds. The reader reads the index alone, and says
// in a sentence what is wrong when it cannot.

/** The example study.portfolio's step 2 writes, as its contract gives it. */
const REAL = `{
  "format": "study.portfolio/portfolio/1",
  "id": "sim-study",
  "title": "Sim Study",
  "description": "The simulated studies people can play in Sim Study.",
  "built_from": { "commit": "0123456789abcdef0123456789abcdef01234567", "dirty": true },
  "studies": [
    {
      "id": "demo-301",
      "title": "DEMO-301 — Safety Review",
      "origin": "simulated",
      "phase": "Phase 2",
      "path": "studies/demo-301",
      "run": { "published": true, "snapshots": ["2024-06-30", "2024-12-31"] }
    }
  ]
}`;

/** A fetch over texts held in memory, keyed by address; anything else is a 404. */
const memoryFetch =
  (files, asked = []) =>
  async (url) => {
    asked.push(url);
    if (!(url in files)) return { ok: false, status: 404 };
    return { ok: true, status: 200, text: async () => files[url] };
  };

const good = () => JSON.parse(REAL);
const withIndex = (index, address = 'p/portfolio.json') =>
  readPortfolio(address, {
    fetch: memoryFetch({ [address]: typeof index === 'string' ? index : JSON.stringify(index) })
  });
const refusal = async (index, address) => {
  try {
    await withIndex(index, address);
  } catch (error) {
    return error.message;
  }
  return null;
};

describe('the portfolio index reader', () => {
  it('APP-STUDY-018: accepts the real example unchanged, and resolves each study folder against the index’s own address', async () => {
    expect(portfolioProblems(good())).toEqual([]);
    const read = await withIndex(REAL, 'https://example.org/sim/portfolio.json');
    expect(read).toEqual({
      id: 'sim-study',
      title: 'Sim Study',
      description: 'The simulated studies people can play in Sim Study.',
      builtFrom: { commit: '0123456789abcdef0123456789abcdef01234567', dirty: true },
      studies: [
        {
          id: 'demo-301',
          title: 'DEMO-301 — Safety Review',
          origin: 'simulated',
          phase: 'Phase 2',
          base: 'https://example.org/sim/studies/demo-301/',
          published: true,
          dates: ['2024-06-30', '2024-12-31'],
          problem: ''
        }
      ]
    });
    // A relative address: the folder is relative to the index's own folder.
    expect((await withIndex(REAL, 'studies/portfolio.json')).studies[0].base).toBe(
      'studies/studies/demo-301/'
    );
    expect((await withIndex(REAL, 'portfolio.json')).studies[0].base).toBe('studies/demo-301/');
  });

  it('APP-STUDY-018: reads only the index, and asks no other address', async () => {
    const asked = [];
    await readPortfolio('p/portfolio.json', {
      fetch: memoryFetch({ 'p/portfolio.json': REAL }, asked)
    });
    expect(asked).toEqual(['p/portfolio.json']);
  });

  it('APP-STUDY-018: takes a study with no run as not published, with no dates', async () => {
    const index = good();
    delete index.studies[0].run;
    expect(portfolioProblems(index)).toEqual([]);
    const [study] = (await withIndex(index)).studies;
    expect(study.published).toBe(false);
    expect(study.dates).toEqual([]);
    expect(study.base).toBe('p/studies/demo-301/');
  });

  it('APP-STUDY-018: passes over fields it does not know, at every level', async () => {
    const index = good();
    index.extra = { anything: [1, 2] };
    index.built_from.branch = 'main';
    index.studies[0].sponsor = 'Nobody';
    index.studies[0].run.seconds = 12;
    expect(portfolioProblems(index)).toEqual([]);
    const read = await withIndex(index);
    expect(read).not.toHaveProperty('extra');
    expect(read.studies[0]).not.toHaveProperty('sponsor');
    expect(read.studies[0].published).toBe(true);
  });

  it('APP-STUDY-018: says so when the index names the wrong format or none', async () => {
    expect(portfolioProblems({ ...good(), format: 'study.portfolio/index/1' })).toEqual([
      `it names the format "study.portfolio/index/1"; this reader knows "${PORTFOLIO_FORMAT}".`
    ]);
    const none = good();
    delete none.format;
    expect(await refusal(none)).toBe(
      `p/portfolio.json is not a portfolio index this reader knows: it names no format; this reader knows "${PORTFOLIO_FORMAT}".`
    );
  });

  it('APP-STUDY-018: says so when the index is missing, cannot be fetched, has nothing to read or is not JSON', async () => {
    await expect(readPortfolio('p/portfolio.json', { fetch: memoryFetch({}) })).rejects.toThrow(
      'The portfolio index is missing (p/portfolio.json was answered with HTTP 404).'
    );
    await expect(
      readPortfolio('p/portfolio.json', {
        fetch: async () => {
          throw new Error('Failed to fetch');
        }
      })
    ).rejects.toThrow('The portfolio index (p/portfolio.json) could not be read: Failed to fetch');
    await expect(
      readPortfolio('p/portfolio.json', { fetch: async () => ({ ok: true, status: 200 }) })
    ).rejects.toThrow(
      'The portfolio index could not be read: p/portfolio.json was answered with nothing to read.'
    );
    expect(await refusal('<html>Not found</html>')).toBe(
      'p/portfolio.json is not a portfolio index: it is not JSON.'
    );
    expect(await refusal('[]')).toBe(
      'p/portfolio.json is not a portfolio index this reader knows: it is not a JSON object.'
    );
    await expect(readPortfolio('p/portfolio.json', { fetch: null })).rejects.toThrow(
      'This page cannot read files: it has no fetch.'
    );
  });

  it('APP-STUDY-018: refuses an index of the wrong shape, naming the first problem', () => {
    const shaped = (change) => {
      const index = good();
      change(index);
      return portfolioProblems(index);
    };
    expect(shaped((index) => delete index.id)).toEqual(['it gives no id.']);
    expect(shaped((index) => (index.title = ''))).toEqual(['it gives no title.']);
    expect(shaped((index) => (index.description = 3))).toEqual(['its description is not text.']);
    expect(shaped((index) => (index.built_from.commit = 'abc'))).toEqual([
      'its built_from gives no commit of 40 hex digits.'
    ]);
    expect(shaped((index) => (index.built_from = '/a/path'))).toEqual([
      'its built_from gives no commit of 40 hex digits.'
    ]);
    expect(shaped((index) => (index.built_from.dirty = 'no'))).toEqual([
      'its built_from does not say whether the build was dirty.'
    ]);
    expect(shaped((index) => (index.studies = []))).toEqual(['it lists no studies.']);
    expect(shaped((index) => delete index.studies)).toEqual(['it lists no studies.']);
    expect(shaped((index) => (index.studies = ['demo-301']))).toEqual([
      'a study it lists is not an object.'
    ]);
    expect(shaped((index) => delete index.studies[0].id)).toEqual(['a study it lists has no id.']);
    expect(shaped((index) => index.studies.push({ ...index.studies[0] }))).toEqual([
      'the study id demo-301 is listed twice.'
    ]);
    expect(shaped((index) => delete index.studies[0].title)).toEqual([
      'the study demo-301 has no title.'
    ]);
    expect(shaped((index) => (index.studies[0].origin = 7))).toEqual([
      'the study demo-301 gives no origin.'
    ]);
    expect(shaped((index) => delete index.studies[0].phase)).toEqual([
      'the study demo-301 gives no phase.'
    ]);
    expect(shaped((index) => delete index.studies[0].path)).toEqual([
      'the study demo-301 gives no path.'
    ]);
    expect(shaped((index) => (index.studies[0].run = true))).toEqual([
      'the study demo-301 gives a run that is not an object.'
    ]);
    expect(shaped((index) => (index.studies[0].run.published = 'yes'))).toEqual([
      'the study demo-301 does not say whether its run is published.'
    ]);
    expect(shaped((index) => delete index.studies[0].run.snapshots)).toEqual([
      'the study demo-301 gives no list of snapshot dates.'
    ]);
    expect(shaped((index) => (index.studies[0].run.snapshots = ['30 June 2024']))).toEqual([
      'the study demo-301 lists a snapshot with no date written YYYY-MM-DD.'
    ]);
    expect(
      shaped((index) => (index.studies[0].run.snapshots = ['2024-12-31', '2024-06-30']))
    ).toEqual([
      'the study demo-301 does not list its snapshots oldest first, one to a date (2024-06-30).'
    ]);
  });

  it('APP-STUDY-018: lists a study whose path is not a plain relative path as a problem, and makes no address from it', async () => {
    const bad = [
      '../other',
      'studies/../../x',
      '/studies/demo-301',
      'studies\\demo-301',
      'https://elsewhere.example/x',
      '//elsewhere.example/x',
      'studies/demo-301?x=1',
      'studies/demo-301#top',
      'studies//demo-301',
      'studies/demo-301/',
      'studies/.hidden',
      '.',
      '',
      'studies/demo 301',
      'javascript:alert(1)'
    ];
    for (const path of bad) {
      expect(studyPathProblem(path), path).toMatch(/^its folder's path \(.*\) is refused: /);
      const index = good();
      index.studies[0].path = path;
      expect(portfolioProblems(index), path).toEqual([]);
      const [study] = (await withIndex(index)).studies;
      expect(study.base, path).toBeNull();
      expect(study.published, path).toBe(false);
      expect(study.problem, path).toBe(studyPathProblem(path));
    }
    expect(studyPathProblem('../other')).toBe(
      'its folder\'s path (../other) is refused: it holds "..".'
    );
    for (const path of ['studies/demo-301', 'demo_301', 'a/b.c/D-1']) {
      expect(studyPathProblem(path), path).toBeNull();
    }
  });

  it(`APP-STUDY-018: refuses an index listing more than ${MAX_PORTFOLIO_STUDIES} studies, before it looks at any study`, async () => {
    const index = good();
    index.studies = Array.from({ length: MAX_PORTFOLIO_STUDIES + 1 }, () => 'not even a study');
    expect(portfolioOverLimits(index)).toBe(
      `it lists ${MAX_PORTFOLIO_STUDIES + 1} studies, and this reader lists at most ${MAX_PORTFOLIO_STUDIES}.`
    );
    expect(await refusal(index)).toBe(
      `p/portfolio.json lists more than this reader reads: it lists 201 studies, and this reader lists at most 200.`
    );
    index.studies = Array.from({ length: MAX_PORTFOLIO_STUDIES }, (_, at) => ({
      ...good().studies[0],
      id: `s-${at}`
    }));
    expect(portfolioOverLimits(index)).toBeNull();
    expect((await withIndex(index)).studies).toHaveLength(MAX_PORTFOLIO_STUDIES);
  });

  it(`APP-STUDY-018: refuses an index of more than ${MAX_PORTFOLIO_BYTES} bytes, before reading it when its answer says its length`, async () => {
    expect(MAX_PORTFOLIO_BYTES).toBe(1024 * 1024);
    const big = `${REAL}${' '.repeat(MAX_PORTFOLIO_BYTES)}`;
    expect(await refusal(big)).toBe(
      `The portfolio index (p/portfolio.json) is ${new TextEncoder().encode(big).byteLength} bytes, and this reader reads one of at most 1 MiB.`
    );
    let read = false;
    await expect(
      readPortfolio('p/portfolio.json', {
        fetch: async () => ({
          ok: true,
          status: 200,
          headers: { get: (name) => (name === 'content-length' ? '2000000' : null) },
          text: async () => {
            read = true;
            return REAL;
          }
        })
      })
    ).rejects.toThrow(
      'The portfolio index (p/portfolio.json) is 2000000 bytes, and this reader reads one of at most 1 MiB.'
    );
    expect(read).toBe(false);
    // Just under the limit is read.
    const under = `${REAL}${' '.repeat(MAX_PORTFOLIO_BYTES - REAL.length - 10)}`;
    expect((await withIndex(under)).id).toBe('sim-study');
  });

  it('APP-STUDY-018: makes an index in the exact shape and field order of the contract', () => {
    const made = makePortfolio({
      id: 'sim-study',
      title: 'Sim Study',
      description: 'The simulated studies people can play in Sim Study.',
      builtFrom: { commit: '0123456789abcdef0123456789abcdef01234567', dirty: true },
      studies: [
        {
          id: 'demo-301',
          title: 'DEMO-301 — Safety Review',
          origin: 'simulated',
          phase: 'Phase 2',
          path: 'studies/demo-301',
          published: true,
          snapshots: ['2024-06-30', '2024-12-31']
        }
      ]
    });
    expect(JSON.stringify(made, null, 2)).toBe(JSON.stringify(good(), null, 2));
  });
});

describe('the portfolio index’s address', () => {
  it('APP-STUDY-018: is the bundled index on the app’s own site, by default', () => {
    expect(PORTFOLIO_ADDRESS).toBe('studies/portfolio.json');
    expect(portfolioAddressProblem(PORTFOLIO_ADDRESS)).toBeNull();
  });

  it('APP-STUDY-018: allows an https address, and http only on this machine', () => {
    for (const ok of [
      'https://example.org/portfolio.json',
      'https://example.org/sim/portfolio.json',
      'http://127.0.0.1:8141/studies/portfolio.json',
      'http://localhost:8099/portfolio.json'
    ]) {
      expect(portfolioAddressProblem(ok), ok).toBeNull();
    }
    for (const bad of [
      'http://example.org/portfolio.json',
      'ftp://example.org/portfolio.json',
      'file:///etc/portfolio.json',
      'javascript:alert(1)',
      'data:application/json,{}',
      'https://example.org/portfolio.json?list=theirs',
      'https://example.org/portfolio.json#x',
      'https://user:pw@example.org/portfolio.json',
      '../portfolio.json',
      '/portfolio.json',
      '//example.org/portfolio.json',
      'studies\\portfolio.json',
      '',
      null
    ]) {
      expect(portfolioAddressProblem(bad), String(bad)).toMatch(/^The portfolio index/);
    }
  });

  it('APP-STUDY-018: reads nothing from an address it refuses', async () => {
    const asked = [];
    await expect(
      readPortfolio('http://example.org/portfolio.json', { fetch: memoryFetch({}, asked) })
    ).rejects.toThrow(
      "The portfolio index's address (http://example.org/portfolio.json) is refused: only https, or http on this machine, is read."
    );
    expect(asked).toEqual([]);
  });

  it('APP-STUDY-018: holds a plain relative path to plain names, with no way out', () => {
    expect(plainPathProblem('a/b')).toBeNull();
    expect(plainPathProblem('a/../b')).toBe('it holds ".."');
    expect(plainPathProblem(3)).toBe('it is not a path');
    expect(plainPathProblem('a/%2e%2e')).toBe('it is not a relative path of plain names');
  });
});
