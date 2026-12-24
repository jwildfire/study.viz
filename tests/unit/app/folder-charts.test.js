import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FOLDER_STUDIES } from '../../../src/app/studies.js';
import {
  CHART_FOLDER,
  EMPTY_TABLE,
  FOLDER_DOMAINS,
  NO_ROWS,
  NO_RULE,
  chartFilesOf,
  chartsReadSaid,
  headerDiffers
} from '../../../src/app/folder-charts.js';

// Which tables of a study read from a folder the charts read: its 3_adam
// tables, placed by a fixed rule on each table's id (folder-charts.js).

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const [fixture] = FOLDER_STUDIES;
const index = JSON.parse(readFileSync(path.join(root, fixture.source, 'index.json'), 'utf8'));
const snapshot = index.snapshots.at(-1);
const bundled = snapshot.folders.flatMap((folder) =>
  folder.tables.map((table) => ({
    id: table.id,
    group: folder.path === '3_adam' ? '3 ADaM' : folder.path === '1_raw' ? '1 Raw' : folder.path,
    file: table.file,
    text: readFileSync(
      path.join(root, fixture.source, 'snapshots', snapshot.date, folder.path, table.file),
      'utf8'
    )
  }))
);
const textOf = (id) => bundled.find((table) => table.id === id).text;
const adam = (id, text) => ({ id, group: '3 ADaM', file: `${id}.csv`, text });

describe('the tables of a folder study the charts read', () => {
  it('APP-STUDY-021: the rule names five ADaM table ids and four domains, and reads only the 3 ADaM folder', () => {
    expect(CHART_FOLDER).toMatchObject({ path: '3_adam', label: '3 ADaM' });
    expect(FOLDER_DOMAINS).toEqual({
      ADaM_ADSL: 'subject',
      ADaM_ADAE: 'ae',
      ADaM_ADLB: 'bds',
      ADaM_ADVS: 'bds',
      ADaM_ADEG: 'eg'
    });
  });

  it('APP-STUDY-021: the bundled study’s five ADaM tables become four files, labs then vitals joined in one, and nothing is left out', () => {
    const { files, left } = chartFilesOf(bundled);
    expect(files.map((file) => [file.domain, file.name, file.tables])).toEqual([
      ['subject', 'ADaM_ADSL.csv', ['ADaM_ADSL']],
      ['ae', 'ADaM_ADAE.csv', ['ADaM_ADAE']],
      ['bds', 'ADaM_ADLB-ADaM_ADVS.csv', ['ADaM_ADLB', 'ADaM_ADVS']],
      ['eg', 'ADaM_ADEG.csv', ['ADaM_ADEG']]
    ]);
    expect(left).toEqual([]);
    expect(chartsReadSaid(files)).toBe('ADaM_ADSL, ADaM_ADAE, ADaM_ADLB with ADaM_ADVS, ADaM_ADEG');
  });

  it('APP-STUDY-021: byte for byte, a single table is handed on as it is, and the joined file is the labs text then the vitals’ data lines, no column renamed and no value changed', () => {
    const { files } = chartFilesOf(bundled);
    const byDomain = Object.fromEntries(files.map((file) => [file.domain, file.text]));
    expect(byDomain.subject).toBe(textOf('ADaM_ADSL'));
    expect(byDomain.ae).toBe(textOf('ADaM_ADAE'));
    expect(byDomain.eg).toBe(textOf('ADaM_ADEG'));
    const labs = textOf('ADaM_ADLB');
    const vitals = textOf('ADaM_ADVS');
    expect(byDomain.bds).toBe(labs + vitals.slice(vitals.indexOf('\n') + 1));
    // One header line, and every data line of both.
    const lines = (text) => text.split('\n').filter(Boolean);
    expect(lines(byDomain.bds)).toHaveLength(lines(labs).length + lines(vitals).length - 1);
    expect(lines(byDomain.bds)[0]).toBe(lines(labs)[0]);
  });

  it('APP-STUDY-021: two tables for one domain whose header lines differ are not joined: the first is kept and the second left out, with why', () => {
    const { files, left } = chartFilesOf([
      adam('ADaM_ADLB', 'USUBJID,TEST,STRESN\nS1,A,1\n'),
      adam('ADaM_ADVS', 'USUBJID,TEST,STRESN,STRESU\nS1,B,2,kg\n')
    ]);
    expect(files).toEqual([
      {
        domain: 'bds',
        name: 'ADaM_ADLB.csv',
        text: 'USUBJID,TEST,STRESN\nS1,A,1\n',
        tables: ['ADaM_ADLB']
      }
    ]);
    expect(left).toEqual([{ id: 'ADaM_ADVS', why: headerDiffers('ADaM_ADLB') }]);
    expect(left[0].why).toContain('not joined');
  });

  it('APP-STUDY-021: a first table with no final line break still joins line by line', () => {
    const { files } = chartFilesOf([
      adam('ADaM_ADLB', 'USUBJID,TEST\nS1,A'),
      adam('ADaM_ADVS', 'USUBJID,TEST\nS2,B\n')
    ]);
    expect(files[0].text).toBe('USUBJID,TEST\nS1,A\nS2,B\n');
  });

  it('APP-STUDY-021: an ADaM table with no rule is left out, with why, and a table of another folder is not looked at', () => {
    const { files, left } = chartFilesOf([
      adam('ADaM_ADSL', 'USUBJID,ARM\nS1,A\n'),
      adam('ADaM_ADQS', 'USUBJID,PARAM,AVAL\nS1,Score,3\n'),
      { id: 'ADaM_ADAE', group: '1 Raw', file: 'ADaM_ADAE.csv', text: 'USUBJID\nS1\n' }
    ]);
    expect(files.map((file) => file.domain)).toEqual(['subject']);
    expect(left).toEqual([{ id: 'ADaM_ADQS', why: NO_RULE }]);
  });

  it('APP-STUDY-021: a table with column names and no rows is left out and named, with why, and is not said to be read', () => {
    const { files, left } = chartFilesOf([
      adam('ADaM_ADSL', 'USUBJID,ARM\nS1,A\n'),
      adam('ADaM_ADAE', 'USUBJID,AEDECOD,ASTDY\n\n')
    ]);
    expect(files.map((file) => file.tables)).toEqual([['ADaM_ADSL']]);
    expect(left).toEqual([{ id: 'ADaM_ADAE', why: NO_ROWS }]);
    expect(NO_ROWS).toMatch(/^it has column names but no rows/);
    expect(chartsReadSaid(files)).toBe('ADaM_ADSL');
  });

  it('APP-STUDY-021: an empty labs table beside full vitals leaves the vitals placed alone, and either order, or a header-only one, does the same', () => {
    const vitals = adam('ADaM_ADVS', 'USUBJID,TEST,STRESN\nS1,Weight,70\n');
    for (const [labs, why] of [
      [adam('ADaM_ADLB', ''), EMPTY_TABLE],
      [adam('ADaM_ADLB', '  \r\n\n'), EMPTY_TABLE],
      [adam('ADaM_ADLB', 'USUBJID,TEST,STRESN'), NO_ROWS]
    ]) {
      for (const order of [
        [labs, vitals],
        [vitals, labs]
      ]) {
        const { files, left } = chartFilesOf(order);
        expect(files).toEqual([
          { domain: 'bds', name: 'ADaM_ADVS.csv', text: vitals.text, tables: ['ADaM_ADVS'] }
        ]);
        expect(left).toEqual([{ id: 'ADaM_ADLB', why }]);
      }
    }
    // Two empty tables give no file at all, and both are named.
    expect(chartFilesOf([adam('ADaM_ADLB', ''), adam('ADaM_ADVS', 'A,B\n')])).toEqual({
      files: [],
      left: [
        { id: 'ADaM_ADLB', why: EMPTY_TABLE },
        { id: 'ADaM_ADVS', why: NO_ROWS }
      ]
    });
  });

  it('APP-STUDY-021: a study with no 3 ADaM tables, or none at all, gives no file', () => {
    expect(chartFilesOf(bundled.filter((table) => table.group !== '3 ADaM'))).toEqual({
      files: [],
      left: []
    });
    expect(chartFilesOf([])).toEqual({ files: [], left: [] });
    expect(chartFilesOf(undefined)).toEqual({ files: [], left: [] });
    expect(chartsReadSaid([])).toBe('');
  });
});
