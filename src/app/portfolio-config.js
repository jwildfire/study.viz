// Demo app: where the hosted page reads its portfolio index from
// (docs/FOLDER_STUDY.md, "The portfolio index"). This module is the one place
// that holds the address. The page reads nothing else to learn it: there is no
// query-string or hash override and no box to type one in, so a link cannot make
// the hosted app list someone else's studies.

/**
 * The portfolio index the Studies view lists folder studies from: the one the
 * site build bundles beside the app, on the app's own site. An absolute
 * `https://` address may take its place when a public portfolio exists;
 * `http://` is allowed only for this machine (`portfolioAddressProblem`).
 */
export const PORTFOLIO_ADDRESS = 'studies/portfolio.json';

/** The hosts an `http://` address may name: this machine only. */
const LOOPBACK = new Set(['127.0.0.1', 'localhost']);

/** Whether an address names no scheme: a path read on the app's own site. */
export const isRelativeAddress = (address) =>
  typeof address === 'string' && !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(address);

/** One segment of a relative path: a plain name, never `.`, `..` or hidden. */
const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/**
 * What is wrong with a relative path of plain segments, as a few words; null
 * when it is one. Letters, digits, dot, dash and underscore only; no `..`, no
 * leading slash, no backslash, no scheme, no `?` or `#`, no empty segment.
 * @param {*} value The path.
 * @returns {?string} Why it is not a plain relative path, or null.
 */
export function plainPathProblem(value) {
  if (typeof value !== 'string' || !value.length) return 'it is not a path';
  if (value.includes('..')) return 'it holds ".."';
  const segments = value.split('/');
  if (!segments.every((segment) => SEGMENT.test(segment))) {
    return 'it is not a relative path of plain names';
  }
  return null;
}

/**
 * What is wrong with a portfolio index's address, as a sentence; null when the
 * app may read from it. A relative path of plain segments, read on the app's
 * own site; an absolute `https://` address with no query, hash or sign-in in
 * it; or an `http://` address on this machine.
 * @param {*} address The address.
 * @returns {?string} The problem, or null.
 */
export function portfolioAddressProblem(address) {
  if (typeof address !== 'string' || !address.length) {
    return 'The portfolio index has no address.';
  }
  if (isRelativeAddress(address)) {
    const why = plainPathProblem(address);
    return why ? `The portfolio index's address (${address}) is refused: ${why}.` : null;
  }
  if (/[?#\\]/.test(address)) {
    return `The portfolio index's address (${address}) is refused: it holds a query, a hash or a backslash.`;
  }
  let url;
  try {
    url = new URL(address);
  } catch {
    return `The portfolio index's address (${address}) is refused: it is not an address.`;
  }
  if (url.username || url.password) {
    return `The portfolio index's address (${address}) is refused: it holds a sign-in.`;
  }
  if (url.protocol === 'https:') return null;
  if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) return null;
  return `The portfolio index's address (${address}) is refused: only https, or http on this machine, is read.`;
}
