// Demo app: which tables of a study read from a folder the charts read
// (docs/FOLDER_STUDY.md, "What the charts read"). A folder study's analysis
// tables, in its 3_adam folder, are placed in the charts' domains by a fixed
// rule on each table's id, not by the column-count guess a reader's own files
// get (detect.js). A table with no rule is left out of the charts, and said
// to be, with its reason; so is a table with no data line (empty, or column
// names only), which the page could not read (parse.js), so that what the
// page says the charts read is what they are handed.
//
// Nothing here reads a value: a table's text is handed on as it is, and two
// tables for one domain are joined only when their header lines are the same,
// as study.builder joins its labs and vitals. No column is renamed.

import { FOLDERS } from './folder-study.js';

/** The folder whose tables the charts read: 3 ADaM. */
export const CHART_FOLDER = FOLDERS.find((folder) => folder.id === 'adam');

/**
 * The rule: each analysis table's id in the 3_adam folder, and the domain the
 * charts read it as. Labs and vitals share one domain, in long format, so
 * ADaM_ADLB and ADaM_ADVS are joined into one file when their headers agree.
 */
export const FOLDER_DOMAINS = Object.freeze({
  ADaM_ADSL: 'subject',
  ADaM_ADAE: 'ae',
  ADaM_ADLB: 'bds',
  ADaM_ADVS: 'bds',
  ADaM_ADEG: 'eg'
});

/** The domains in the order the files are handed over. */
const DOMAIN_ORDER = ['subject', 'ae', 'bds', 'eg'];

/** Why a table with no rule is left out of the charts. */
export const NO_RULE = 'no chart reads it; it is shown in the tables viewer only.';

/** Why a second table for a domain is left out when its header is not the first's. */
export const headerDiffers = (first) =>
  `its header line is not the same as ${first}'s, so the two are not joined; it is shown in the tables viewer only.`;

/** Why a table with no text, or only blank lines, is left out of the charts. */
export const EMPTY_TABLE =
  'it is empty, so no chart reads it; it is shown in the tables viewer only.';

/** Why a table with column names and no rows is left out of the charts. */
export const NO_ROWS =
  'it has column names but no rows, so no chart reads it; it is shown in the tables viewer only.';

/**
 * Why a table cannot be read for the charts, by its lines alone, or null when
 * it has a data line: a line that is not blank after the first that is not
 * (the header), as parse.js counts them. Nothing is parsed.
 * @param {string} text The table's text.
 * @returns {?string} EMPTY_TABLE, NO_ROWS or null.
 */
const unreadable = (text) => {
  const filled = String(text ?? '')
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim() !== '');
  if (!filled.length) return EMPTY_TABLE;
  return filled.length < 2 ? NO_ROWS : null;
};

/** A text's first line, without its line ending. */
const headerOf = (text) => {
  const end = text.indexOf('\n');
  return (end === -1 ? text : text.slice(0, end)).replace(/\r$/, '');
};

/** A text's lines after its first, as they are. */
const bodyOf = (text) => {
  const end = text.indexOf('\n');
  return end === -1 ? '' : text.slice(end + 1);
};

/**
 * The files the charts read from a folder study's tables.
 * @param {Array<{id: string, group: string, file: string, text: string}>} tables The study's tables, as folder-study.js read them, in layout order.
 * @returns {{files: Array<{domain: string, name: string, text: string, tables: string[]}>, left: Array<{id: string, why: string}>}} One file per domain the rule fills, in the order subject, events, labs, ECG, each with the ids of the tables it is made of; and each table of the 3_adam folder left out, with why: one with no rule, one with no data line, or one whose header is not the first's.
 */
export function chartFilesOf(tables) {
  const adam = (Array.isArray(tables) ? tables : []).filter(
    (table) => table && table.group === CHART_FOLDER.label
  );
  const byDomain = new Map();
  const left = [];
  for (const table of adam) {
    const domain = Object.prototype.hasOwnProperty.call(FOLDER_DOMAINS, table.id)
      ? FOLDER_DOMAINS[table.id]
      : null;
    if (!domain) {
      left.push({ id: table.id, why: NO_RULE });
      continue;
    }
    // Before the domain is taken: a table with no rows leaves it to the other.
    const why = unreadable(table.text);
    if (why) {
      left.push({ id: table.id, why });
      continue;
    }
    const kept = byDomain.get(domain);
    if (!kept) {
      byDomain.set(domain, { tables: [table] });
      continue;
    }
    const [first] = kept.tables;
    if (headerOf(table.text) !== headerOf(first.text)) {
      left.push({ id: table.id, why: headerDiffers(first.id) });
      continue;
    }
    kept.tables.push(table);
  }
  const files = DOMAIN_ORDER.filter((domain) => byDomain.has(domain)).map((domain) => {
    const parts = byDomain.get(domain).tables;
    const [first, ...rest] = parts;
    // The first table's text whole, then the data lines of each of the rest:
    // joined as lines, so no table is parsed here.
    let text = first.text;
    for (const table of rest) {
      if (text && !text.endsWith('\n')) text += '\n';
      text += bodyOf(table.text);
    }
    return {
      domain,
      name: parts.length === 1 ? first.file : `${parts.map((table) => table.id).join('-')}.csv`,
      text,
      tables: parts.map((table) => table.id)
    };
  });
  return { files, left };
}

/**
 * What the facts say the charts read: each file's tables, joined ones with
 * "with", in the order the files are handed over.
 * @param {Array<{tables: string[]}>} files chartFilesOf's files.
 * @returns {string} The list, or '' when there is none.
 */
export const chartsReadSaid = (files) => files.map((file) => file.tables.join(' with ')).join(', ');
