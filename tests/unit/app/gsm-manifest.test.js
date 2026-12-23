import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GSM_WORKFLOWS, STUDY_BUILDER, readRecord, sha256 } from '../../../scripts/vendor-lib.mjs';

// study.builder's index of gsm workflows (study.builder v0.8.0), copied with
// the rest of study.builder: `vendor/gsm/index.json`, a row for every gsm
// workflow file at the package versions study.builder uses, and
// `vendor/gsm/manifest.csv`, each package with the commit it was read at.
// These tests hold this app's own copies of gsm's workflows, made from the
// packages' release tags by scripts/vendor-gsm-workflows.mjs, to that index:
// the same commit for each package, and the same bytes for each workflow file
// as its package has it. Nothing here asks the network for anything.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const COPY = path.join(root, STUDY_BUILDER.directory);
const INDEX = 'vendor/gsm/index.json';
const MANIFEST = 'vendor/gsm/manifest.csv';

// One line of the manifest: fields split at commas, each in double quotes,
// with a doubled quote inside a field read as one.
const csvLine = (line) =>
  [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(([, quoted, plain]) =>
    quoted === undefined ? plain : quoted.replace(/""/g, '"')
  );

// The manifest as one record per package.
const readManifest = () => {
  const [header, ...lines] = readFileSync(path.join(COPY, MANIFEST), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
  const names = csvLine(header);
  return lines.map((line) => Object.fromEntries(csvLine(line).map((v, i) => [names[i], v])));
};

const packageOf = (source) => source.repository.split('/').pop();

describe('the copied gsm workflows, against study.builder’s index of them', () => {
  it('APP-WF-009: each of the three folders was copied at the commit study.builder’s gsm manifest names for its package, and every copied workflow file has a row of that package in the index whose checksum of the file as the package has it is the record’s: the source checksum the record keeps beside a file with a recorded one-line change, and otherwise the file’s own; the index and the manifest match their record in the copy of study.builder', () => {
    // The two files are the ones study.builder released, as the copy's record says.
    const record = readRecord(COPY);
    for (const file of [INDEX, MANIFEST]) {
      const entry = record.files.find((recorded) => recorded.file === file);
      expect(entry, file).toBeTruthy();
      const bytes = readFileSync(path.join(COPY, file));
      expect(sha256(bytes), file).toBe(entry.sha256);
      expect(bytes.length, file).toBe(entry.bytes);
    }

    const manifest = readManifest();
    expect(Object.keys(manifest[0])).toEqual([
      'org',
      'package',
      'version',
      'repository',
      'url',
      'sha'
    ]);
    const index = JSON.parse(readFileSync(path.join(COPY, INDEX), 'utf8'));
    expect(Array.isArray(index.workflows)).toBe(true);

    expect(GSM_WORKFLOWS.map(packageOf)).toEqual(['gsm.mapping', 'gsm.kri', 'gsm.reporting']);
    let held = 0;
    for (const source of GSM_WORKFLOWS) {
      const name = packageOf(source);
      const copied = readRecord(path.join(root, source.directory));
      const listed = manifest.filter((row) => row.package === name);
      expect(listed, name).toHaveLength(1);
      expect(listed[0].repository, name).toBe(source.repository);
      expect(copied.commit, name).toBe(listed[0].sha);
      expect(copied.version, name).toBe(listed[0].version);

      const workflows = copied.files.filter((entry) =>
        /^workflow\/\d_\w+\/[^/]+\.yaml$/.test(entry.file)
      );
      expect(workflows.length, name).toBeGreaterThan(0);
      for (const entry of workflows) {
        const file = entry.file.replace(/^workflow\//, '');
        const rows = index.workflows.filter((row) => row.file === file && row.package === name);
        expect(rows, `${name} ${file}`).toHaveLength(1);
        expect(rows[0].version, `${name} ${file}`).toBe(copied.version);
        expect(rows[0].source_sha256, `${name} ${file}`).toBe(entry.source_sha256 ?? entry.sha256);
        held += 1;
      }
    }
    // Ten mapping workflows, the metric workflows and four reporting tables.
    expect(held).toBe(
      GSM_WORKFLOWS.flatMap((source) =>
        source.files.filter((entry) => entry.file.endsWith('.yaml'))
      ).length
    );
  });
});
