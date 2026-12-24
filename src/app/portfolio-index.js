// A portfolio index: the list of study folders a portfolio holds, written by
// study.portfolio's build as `<portfolio>/portfolio.json` (docs/FOLDER_STUDY.md,
// "The portfolio index"). Each study it lists is a study folder at
// `<portfolio>/<path>/`, read by folder-study.js.
//
// This module is the one place that knows the index's shape: the format
// string, what an index must hold, and how a study's folder is found from it.
// The app reads with it, and scripts/folder-study-lib.mjs writes the bundled
// index with it. The shape belongs to study.portfolio; this reader follows it
// and changes nothing in it.
//
// Every text in an index is untrusted: it is shown only as text, and a study's
// `path` is held to a plain relative path before any address is made from it,
// so nothing is ever read from a host other than the index's own.

import { plainPathProblem, portfolioAddressProblem } from './portfolio-config.js';

/** The portfolio index's format string: the one shape this reader knows. */
export const PORTFOLIO_FORMAT = 'study.portfolio/portfolio/1';

/** The portfolio index's file name, at the portfolio's root. */
export const PORTFOLIO_FILE = 'portfolio.json';

/**
 * How many studies a portfolio index may list for the reader to read it.
 * Provisional, like the index. Checked once the index is parsed (its count is
 * not known before), and before any study in it is looked at.
 */
export const MAX_PORTFOLIO_STUDIES = 200;
/** The most bytes the index itself may be: checked before it is parsed. */
export const MAX_PORTFOLIO_BYTES = 1024 * 1024;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// Text of only spaces is no text.
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COMMIT = /^[0-9a-f]{40}$/;

/** The most characters of the index's own text an error sentence quotes. */
export const MAX_QUOTED = 80;

/**
 * Text from the index, as an error sentence quotes it: cut to `MAX_QUOTED`
 * characters, ending in an ellipsis, so a huge id or format cannot fill the view.
 * @param {*} value The text.
 * @returns {string} The text, clipped.
 */
export function clip(value) {
  const text = String(value);
  return text.length > MAX_QUOTED ? `${text.slice(0, MAX_QUOTED - 1)}…` : text;
}

/**
 * Whether a date written YYYY-MM-DD is a real day: 2024-02-29 is, 2024-02-31 is not.
 * @param {*} value The date.
 * @returns {boolean} Whether it is one.
 */
export function isRealDay(value) {
  if (typeof value !== 'string' || !DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Make a portfolio index, in the shape this module knows, with its fields in
 * the order study.portfolio writes them.
 * @param {Object} portfolio The portfolio.
 * @param {string} portfolio.id Its id.
 * @param {string} portfolio.title Its title.
 * @param {string} portfolio.description One sentence on what it holds.
 * @param {{commit: string, dirty: boolean}} portfolio.builtFrom What it was built from.
 * @param {Array<{id: string, title: string, origin: string, phase: string, path: string, published: boolean, snapshots: string[]}>} portfolio.studies Each study and its folder's path under the portfolio.
 * @returns {Object} The index.
 */
export function makePortfolio({ id, title, description, builtFrom, studies }) {
  return {
    format: PORTFOLIO_FORMAT,
    id,
    title,
    description,
    built_from: { commit: builtFrom.commit, dirty: builtFrom.dirty },
    studies: studies.map((study) => ({
      id: study.id,
      title: study.title,
      origin: study.origin,
      phase: study.phase,
      path: study.path,
      run: { published: study.published, snapshots: study.snapshots }
    }))
  };
}

/**
 * Whether a `built_from` says nothing the reader checks: an object with neither
 * a `commit` nor a `dirty` (only a note, say). It is passed over, and the
 * portfolio's `builtFrom` is null.
 */
function builtFromSaysNothing(from) {
  return isRecord(from) && from.commit === undefined && from.dirty === undefined;
}

/** Why a study marked published cannot be opened when it lists no snapshot. */
export const NO_SNAPSHOT_LISTED = 'it is marked published but lists no snapshot dates.';

/** What is wrong with one study's `run`, as sentences. A missing one is no problem. */
function runProblems(id, run) {
  const name = clip(id);
  if (run === undefined) return [];
  if (!isRecord(run)) return [`the study ${name} gives a run that is not an object.`];
  const problems = [];
  if (typeof run.published !== 'boolean') {
    problems.push(`the study ${name} does not say whether its run is published.`);
  }
  if (!Array.isArray(run.snapshots)) {
    problems.push(`the study ${name} gives no list of snapshot dates.`);
    return problems;
  }
  let before = '';
  for (const date of run.snapshots) {
    if (!isRealDay(date)) {
      problems.push(
        `the study ${name} lists a snapshot that is not a real day written YYYY-MM-DD.`
      );
      return problems;
    }
    if (date <= before) {
      problems.push(
        `the study ${name} does not list its snapshots oldest first, one to a date (${clip(date)}).`
      );
      return problems;
    }
    before = date;
  }
  return problems;
}

/**
 * What is wrong with a portfolio index, as sentences a person can read; an
 * empty list means it has the shape this module knows. A study whose `path` is
 * not a plain relative path is not a problem here: it is listed, and not
 * opened (`studyPathProblem`).
 * @param {*} index The index, as parsed.
 * @returns {string[]} The problems.
 */
export function portfolioProblems(index) {
  if (!isRecord(index)) return ['it is not a JSON object.'];
  if (index.format === undefined) {
    return [`it names no format; this reader knows "${PORTFOLIO_FORMAT}".`];
  }
  if (index.format !== PORTFOLIO_FORMAT) {
    return [
      `it names the format "${clip(index.format)}"; this reader knows "${PORTFOLIO_FORMAT}".`
    ];
  }
  const problems = [];
  if (!isText(index.id)) problems.push('it gives no id.');
  if (!isText(index.title)) problems.push('it gives no title.');
  if (index.description !== undefined && typeof index.description !== 'string') {
    problems.push('its description is not text.');
  }
  if (index.built_from !== undefined && !builtFromSaysNothing(index.built_from)) {
    const from = index.built_from;
    if (!isRecord(from) || typeof from.commit !== 'string' || !COMMIT.test(from.commit)) {
      problems.push('its built_from gives no commit of 40 hex digits.');
    } else if (typeof from.dirty !== 'boolean') {
      problems.push('its built_from does not say whether the build was dirty.');
    }
  }
  if (!Array.isArray(index.studies) || !index.studies.length) {
    problems.push('it lists no studies.');
    return problems;
  }
  const seen = new Set();
  for (const study of index.studies) {
    if (!isRecord(study)) {
      problems.push('a study it lists is not an object.');
      continue;
    }
    if (!isText(study.id)) {
      problems.push('a study it lists has no id.');
      continue;
    }
    const name = clip(study.id);
    if (seen.has(study.id)) problems.push(`the study id ${name} is listed twice.`);
    seen.add(study.id);
    if (!isText(study.title)) problems.push(`the study ${name} has no title.`);
    if (!isText(study.origin)) problems.push(`the study ${name} gives no origin.`);
    // A phase may be left out; one that is given must be text.
    if (study.phase !== undefined && !isText(study.phase)) {
      problems.push(`the study ${name} gives no phase.`);
    }
    if (typeof study.path !== 'string') problems.push(`the study ${name} gives no path.`);
    problems.push(...runProblems(study.id, study.run));
  }
  return problems;
}

/**
 * What is wrong with a study's path, as a sentence; null when its folder may
 * be read. Held as strictly as a table's file in folder-study.js.
 * @param {*} path The study's `path`, as the index gives it.
 * @returns {?string} The problem, or null.
 */
export function studyPathProblem(path) {
  const why = plainPathProblem(path);
  return why ? `its folder's path (${clip(path)}) is refused: ${why}.` : null;
}

/**
 * What in an index is more than the reader reads (`MAX_PORTFOLIO_STUDIES`), as
 * a sentence; null when it is within it. Checked before the studies are.
 * @param {*} index The index, as parsed.
 * @returns {?string} The limit it is over.
 */
export function portfolioOverLimits(index) {
  if (isRecord(index) && Array.isArray(index.studies)) {
    if (index.studies.length > MAX_PORTFOLIO_STUDIES) {
      return `it lists ${index.studies.length} studies, and this reader lists at most ${MAX_PORTFOLIO_STUDIES}.`;
    }
  }
  return null;
}

/** The folder an address is in, ending in a slash; '' for a bare file name. */
function folderOf(address) {
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(address)) return new URL('./', address).href;
  const at = address.lastIndexOf('/');
  return at === -1 ? '' : address.slice(0, at + 1);
}

/** Megabytes, for a sentence. */
const mib = (bytes) => `${bytes / (1024 * 1024)} MiB`;

/**
 * Read a portfolio index: the list of study folders it holds, each with the
 * address of its folder resolved against the index's own. Only the index is
 * read; no study folder is.
 * @param {string} address The index's address (portfolio-config.js).
 * @param {Object} [options]
 * @param {Function} [options.fetch] The fetch to read with; the page's own by default.
 * @returns {Promise<Object>} The portfolio: `{id, title, description, builtFrom, studies}`, `builtFrom` being `{commit, dirty}`, or null where the index gives none or one with neither key, and each study `{id, title, origin, phase, base, published, dates, problem}`. `phase` is null where the index gives none. `base` is the study folder's address, ending in a slash, or null where its path is refused; `published` is false where the index gives no run, the path is refused, or the run is marked published but lists no snapshot; `dates` lists its snapshots' dates, oldest first; `problem` says why a study whose path is refused, or that is marked published with no snapshot, cannot be opened, and is '' otherwise.
 * @throws {Error} With a sentence a person can read, when the address is refused, the index cannot be read, is too big, is not JSON, is over the reader's limits or has the wrong shape.
 */
export async function readPortfolio(address, { fetch: read = globalThis.fetch } = {}) {
  const refused = portfolioAddressProblem(address);
  if (refused) throw new Error(refused);
  if (typeof read !== 'function') throw new Error('This page cannot read files: it has no fetch.');
  let response;
  try {
    response = await read(address);
  } catch {
    // The browser's own words for a failed fetch ("Failed to fetch") say
    // nothing to a reader; a fetch that throws is the network not answering.
    throw new Error(
      `The portfolio index (${address}) could not be read: the network did not answer.`
    );
  }
  if (!response || !response.ok) {
    throw new Error(
      `The portfolio index is missing (${address} was answered with HTTP ${response ? response.status : 'nothing'}).`
    );
  }
  const tooBig = (bytes) =>
    new Error(
      `The portfolio index (${address}) is ${bytes} bytes, and this reader reads one of at most ${mib(MAX_PORTFOLIO_BYTES)}.`
    );
  // Said before the body is read, where the answer says how long it is.
  const length = Number(
    response.headers && typeof response.headers.get === 'function'
      ? response.headers.get('content-length')
      : NaN
  );
  if (Number.isFinite(length) && length > MAX_PORTFOLIO_BYTES) throw tooBig(length);
  let text;
  try {
    if (typeof response.text !== 'function') throw new Error('no body');
    text = await response.text();
  } catch {
    throw new Error(
      `The portfolio index could not be read: ${address} was answered with nothing to read.`
    );
  }
  const bytes = new TextEncoder().encode(String(text)).byteLength;
  if (bytes > MAX_PORTFOLIO_BYTES) throw tooBig(bytes);
  let index;
  try {
    index = JSON.parse(text);
  } catch {
    throw new Error(`${address} is not a portfolio index: it is not JSON.`);
  }
  const over = portfolioOverLimits(index);
  if (over) throw new Error(`${address} lists more than this reader reads: ${over}`);
  const problems = portfolioProblems(index);
  if (problems.length) {
    throw new Error(`${address} is not a portfolio index this reader knows: ${problems[0]}`);
  }
  const root = folderOf(address);
  return {
    id: index.id,
    title: index.title,
    description: typeof index.description === 'string' ? index.description : '',
    builtFrom:
      isRecord(index.built_from) && !builtFromSaysNothing(index.built_from)
        ? { commit: index.built_from.commit, dirty: index.built_from.dirty }
        : null,
    studies: index.studies.map((study) => {
      const pathProblem = studyPathProblem(study.path);
      const run = isRecord(study.run) ? study.run : null;
      // Marked published with no snapshot to open: listed, not openable.
      const problem =
        pathProblem || (run && run.published && !run.snapshots.length ? NO_SNAPSHOT_LISTED : null);
      return {
        id: study.id,
        title: study.title,
        origin: study.origin,
        phase: study.phase === undefined ? null : study.phase,
        base: pathProblem ? null : `${root}${study.path}/`,
        published: !problem && Boolean(run && run.published),
        dates: run ? [...run.snapshots] : [],
        problem: problem || ''
      };
    })
  };
}
