// A study from a folder's fixture (docs/FOLDER_STUDY.md): converts a study
// built by study.builder (`*.study.json.gz`) into a study folder, with its
// index, the same bytes every time. With no argument it writes the fixture study the
// demo app serves, from the copy of study.builder under site/vendor/, and the
// portfolio index that lists it (site/studies/portfolio.json).
//
//   node scripts/folder-study.mjs                      write the fixture and the
//                                                      bundled portfolio index
//   node scripts/folder-study.mjs --check              fail if the fixture or the
//                                                      bundled portfolio index is not
//                                                      what the converter writes (no network)
//   node scripts/folder-study.mjs --in <file> --out <dir>
//                                                      convert another built study
//
// Exit status: 0 when written or when the check passes; 1 on a difference,
// naming each file; 2 when the study could not be converted at all.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  convertPortfolio,
  convertStudy,
  folderDrift,
  phaseOf,
  portfolioDrift,
  readBuilt,
  recordedCommit,
  writeFolder,
  writePortfolio
} from './folder-study-lib.mjs';
import { FOLDER_PORTFOLIO, FOLDER_STUDIES } from '../src/app/studies.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at === -1 ? null : args[at + 1];
};
const checking = args.includes('--check');

const jobs = option('--in')
  ? [
      {
        from: option('--in'),
        dir: option('--out'),
        // The input's file name only: a path on this machine is no one else's business.
        note: `Converted from ${path.basename(option('--in'))}.`
      }
    ]
  : FOLDER_STUDIES.map((study) => ({
      study,
      from: path.join(rootDir, study.from),
      dir: path.join(rootDir, study.source),
      note: study.note
    }));
// Each bundled study as the portfolio index lists it.
const listed = [];

let drifted = false;
for (const job of jobs) {
  if (!job.dir) {
    console.error('✗ --in needs --out: the folder to write the study into.');
    process.exit(2);
  }
  let converted;
  try {
    const built = readBuilt(job.from);
    converted = convertStudy(built, { note: job.note });
    if (job.study) listed.push({ study: job.study, index: converted.index, phase: phaseOf(built) });
  } catch (error) {
    console.error(`✗ ${path.relative(rootDir, job.from)}: ${error.message}`);
    process.exit(2);
  }
  const shown = path.relative(rootDir, job.dir) || job.dir;
  const count = converted.files.length - 1;
  if (checking) {
    let drift;
    try {
      drift = folderDrift(job.dir, converted.files);
    } catch (error) {
      console.error(`✗ ${shown}: ${error.message}`);
      process.exit(2);
    }
    if (drift.length) {
      drifted = true;
      console.error(`✗ ${shown} is not what scripts/folder-study.mjs writes:`);
      for (const line of drift) console.error(`  ${line}`);
      // A file the converter does not write is removed by hand; the converter
      // only writes its own, so running it again would not clear that.
      if (drift.some((line) => !line.endsWith('remove it.'))) {
        console.error('  Run `node scripts/folder-study.mjs` and commit the result.');
      }
    } else {
      console.log(
        `✓ ${shown}: index.json and ${count} tables match what scripts/folder-study.mjs writes from ${path.relative(rootDir, job.from)}.`
      );
    }
  } else {
    try {
      writeFolder(job.dir, converted.files);
    } catch (error) {
      console.error(`✗ ${shown}: ${error.message}`);
      process.exit(2);
    }
    console.log(`Wrote ${shown}: index.json and ${count} tables.`);
  }
}

// The bundled portfolio index, beside the study folders: written, or checked
// byte for byte, as the studies are. Not for a study converted with --in.
if (!option('--in')) {
  const shown = FOLDER_PORTFOLIO.source;
  const file = path.join(rootDir, shown);
  let portfolio;
  try {
    portfolio = convertPortfolio(listed, {
      commit: recordedCommit(path.join(rootDir, FOLDER_PORTFOLIO.record)),
      portfolioDir: path.posix.dirname(FOLDER_PORTFOLIO.source)
    });
  } catch (error) {
    console.error(`✗ ${shown}: ${error.message}`);
    process.exit(2);
  }
  const count = portfolio.index.studies.length;
  if (checking) {
    let drift;
    try {
      drift = portfolioDrift(file, portfolio.bytes);
    } catch (error) {
      console.error(`✗ ${shown}: ${error.message}`);
      process.exit(2);
    }
    if (drift) {
      drifted = true;
      console.error(`✗ ${shown} ${drift}`);
      console.error('  Run `node scripts/folder-study.mjs` and commit the result.');
    } else {
      console.log(
        `✓ ${shown}: the portfolio index of ${count} ${count === 1 ? 'study' : 'studies'} matches what scripts/folder-study.mjs writes.`
      );
    }
  } else {
    try {
      writePortfolio(file, portfolio.bytes);
    } catch (error) {
      console.error(`✗ ${shown}: ${error.message}`);
      process.exit(2);
    }
    console.log(
      `Wrote ${shown}: the portfolio index of ${count} ${count === 1 ? 'study' : 'studies'}.`
    );
  }
}
process.exit(drifted ? 1 : 0);
