// A study from a folder's fixture (docs/FOLDER_STUDY.md): turns a study
// study.builder built (`*.study.json.gz`) into a study folder, with its index,
// the same bytes every time. With no argument it writes the fixture study the
// demo app serves, from the copy of study.builder under site/vendor/.
//
//   node scripts/folder-study.mjs                      write the fixture
//   node scripts/folder-study.mjs --check              fail if the fixture is not
//                                                      what the converter writes (no network)
//   node scripts/folder-study.mjs --in <file> --out <dir>
//                                                      convert another built study
//
// Exit status: 0 when written or when the check passes; 1 on a difference,
// naming each file; 2 when the study could not be converted at all.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertStudy, folderDrift, readBuilt, writeFolder } from './folder-study-lib.mjs';
import { FOLDER_STUDIES } from '../src/app/studies.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at === -1 ? null : args[at + 1];
};
const checking = args.includes('--check');

const jobs = option('--in')
  ? [{ from: option('--in'), dir: option('--out'), note: `Converted from ${option('--in')}.` }]
  : FOLDER_STUDIES.map((study) => ({
      from: path.join(rootDir, study.from),
      dir: path.join(rootDir, study.source),
      note: study.note
    }));

let drifted = false;
for (const job of jobs) {
  if (!job.dir) {
    console.error('✗ --in needs --out: the folder to write the study into.');
    process.exit(2);
  }
  let converted;
  try {
    converted = convertStudy(readBuilt(job.from), { note: job.note });
  } catch (error) {
    console.error(`✗ ${path.relative(rootDir, job.from)}: ${error.message}`);
    process.exit(2);
  }
  const shown = path.relative(rootDir, job.dir) || job.dir;
  const count = converted.files.length - 1;
  if (checking) {
    const drift = folderDrift(job.dir, converted.files);
    if (drift.length) {
      drifted = true;
      console.error(`✗ ${shown} is not what scripts/folder-study.mjs writes:`);
      for (const line of drift) console.error(`  ${line}`);
      console.error('  Run `node scripts/folder-study.mjs` and commit the result.');
    } else {
      console.log(
        `✓ ${shown}: index.json and ${count} tables match what scripts/folder-study.mjs writes from ${path.relative(rootDir, job.from)}.`
      );
    }
  } else {
    writeFolder(job.dir, converted.files);
    console.log(`Wrote ${shown}: index.json and ${count} tables.`);
  }
}
process.exit(drifted ? 1 : 0);
