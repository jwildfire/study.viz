// Demo app: the demo studies the hosted page offers (#159, obot.roadmap#352).
// A study is a name, one sentence saying what is in it, and a list of files.
// Only the list is bundled: the files are kept in the repository and copied
// beside the app by the site build, so the single file carries no demo data
// and offers no menu.

/**
 * The demo studies, the first being the one a hosted page opens on.
 *
 *   id           what the menu's option is keyed by
 *   label        its name in the menu
 *   description  one sentence shown under the menu while the study is loaded
 *   files        the file names, in the order they are loaded
 *   dir          the study's directory under the demo base, '' for the base itself
 *   source       where the repository keeps the files, for the site build
 *                and the test harness
 *   raw          true when the files are gsm's raw domains (#233): the app
 *                keeps them as they are and places none in a standard domain
 */
export const DEMO_STUDIES = [
  {
    id: 'pilot',
    label: 'Pilot study',
    description:
      '254 participants from the CDISC pilot study, with standard column names. The labs file ' +
      'also carries 110 synthetic liver and kidney participants who are in no other file.',
    files: ['adsl.csv', 'adae.csv', 'adbds.csv', 'adeg.csv'],
    dir: '',
    source: 'site/data'
  },
  {
    id: 'renamed',
    label: 'Renamed columns',
    description:
      '24 pilot participants with non-standard column and measure names: six rows of the ' +
      'mapping need setting by hand.',
    files: ['dm.csv', 'ae.csv', 'labs_final.csv', 'ecg.json'],
    dir: 'renamed/',
    source: 'tests/e2e/fixtures/app'
  },
  {
    id: 'liver',
    label: 'Liver cohort, labs only',
    description:
      '80 synthetic participants with abnormal liver tests at baseline. One labs file of liver ' +
      'tests: the charts of the other domains have no file.',
    files: ['adbds-abnbl.csv'],
    dir: '',
    source: 'site/data'
  },
  {
    id: 'rbqm',
    label: 'RBQM study',
    description:
      '765 enrolled participants at 150 sites, of 1,005 screened, as gsm’s raw domains. The ' +
      'nine files are kept as they are: none is placed in a standard domain or mapped.',
    files: [
      'Raw_SUBJ.csv',
      'Raw_AE.csv',
      'Raw_PD.csv',
      'Raw_LB.csv',
      'Raw_STUDCOMP.csv',
      'Raw_SDRGCOMP.csv',
      'Raw_SITE.csv',
      'Raw_STUDY.csv',
      'Raw_ENROLL.csv'
    ],
    dir: 'rbqm/',
    source: 'site/data/rbqm',
    raw: true
  }
];

/**
 * Where a study's files are fetched from: its own directory under the demo
 * base, or a base of its own when the host page gives it one.
 * @param {{files: string[], dir?: string, base?: string}} study The study.
 * @param {string} base Where the demo studies are served from.
 * @returns {string[]} One URL per file, in the study's order.
 */
export function studyUrls(study, base) {
  const from = study.base || `${base}${study.dir || ''}`;
  return study.files.map((file) => `${from}${file}`);
}

/**
 * The study folders the site build bundles (docs/FOLDER_STUDY.md): each a
 * study folder in the layout src/app/folder-study.js knows, made by
 * scripts/folder-study.mjs, which converts a study built by study.builder into
 * a study folder. The Studies view lists folder studies from the portfolio
 * index (src/app/portfolio-config.js); this list is only the bundled fallback,
 * shown when that index cannot be read, and what the converter writes the
 * bundled index from (`FOLDER_PORTFOLIO`).
 *
 *   id      the study's id: its folder's name under studies/
 *   name    its name on the Studies view
 *   about   one sentence shown under its name
 *   origin  where its rows come from: 'simulated' when every row is synthetic,
 *           so the files the app offers for download say so in their names
 *   dir     the study folder under the demo base
 *   source  where the repository keeps the folder, for the site build and the tests
 *   from    the built study it is converted from
 *   note    what its index says it came from
 */
export const FOLDER_STUDIES = [
  {
    id: 'SIM-ALXN1840-WD-204',
    name: 'SIM-ALXN1840-WD-204',
    about:
      'Read from a folder of CSV files, one folder per layer, from raw data to results. ' +
      'Simulated: every row is synthetic.',
    origin: 'simulated',
    dir: 'studies/SIM-ALXN1840-WD-204/',
    source: 'site/studies/SIM-ALXN1840-WD-204',
    from: 'site/vendor/study.builder/protocols/alexion-wilsons.study.json.gz',
    note:
      'Converted by scripts/folder-study.mjs from the copy of study.builder under ' +
      'site/vendor/study.builder (protocols/alexion-wilsons.study.json.gz): its latest ' +
      'snapshot only. Simulated on the schedule of the example protocol ALXN1840-WD-204; ' +
      'every row is synthetic.',
    // Said beside what the charts read when the study is open (folder-view.js),
    // one line each: the labs, the vital signs, the adverse events. Fixed
    // sentences about this bundled study; folder-view.test.js holds each number
    // to its 3_adam tables.
    chartsNote: [
      'The labs table (ADaM_ADLB) names panels of tests, not single tests, has no units and ' +
        'one reference range for every row: the lab charts show the layout, not lab results.',
      'It has no single tests such as ALT, Total bilirubin or Creatinine, so the three charts ' +
        'that need them cannot be drawn from it.',
      "The vital signs (ADaM_ADVS) change from visit to visit more than a person can (one participant's " +
        "height runs from 153.3 to 190.2 cm, another's weight from 81.5 to 101.1 kg) and have no " +
        'reference range: the labs-and-vitals charts show their layout too, not results.',
      'The participant profile leaves every vital sign out, as it keeps only measures with an ' +
        'upper limit of normal.',
      '16 of the 42 adverse events start before day 1 (the earliest on day -28) and the table has ' +
        'no treatment-emergent flag: the adverse event explorer and timelines count them all.'
    ]
  }
];

/**
 * What the page says about the charts of a study read from a folder, by the
 * study id its folder's index gives: its sentences, one per line, or none.
 * @param {string} studyId The study's id, as its index gives it.
 * @returns {string[]} The sentences, a copy; empty when it says nothing.
 */
export const chartsNoteOf = (studyId) => {
  const study = FOLDER_STUDIES.find((one) => one.id === studyId);
  return study && Array.isArray(study.chartsNote) ? [...study.chartsNote] : [];
};

/**
 * The portfolio index the site build bundles beside the study folders, written
 * by scripts/folder-study.mjs in study.portfolio's format (portfolio-index.js)
 * and listing every study of `FOLDER_STUDIES`. The page reads it at
 * `studies/portfolio.json` (portfolio-config.js).
 *
 *   id, title, description  the portfolio's own, as the index gives them
 *   source                  where the repository keeps the index
 *   record                  the copy of study.builder whose recorded commit
 *                           the index's built_from names
 */
export const FOLDER_PORTFOLIO = {
  id: 'study-viz-bundled',
  title: 'study.viz bundled studies',
  description: 'The study folders the study.viz demo app serves beside itself.',
  source: 'site/studies/portfolio.json',
  record: 'site/vendor/study.builder/SOURCE.json'
};
