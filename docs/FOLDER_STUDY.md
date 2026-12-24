# A study from a folder

study.viz can read a study laid out as numbered folders of CSV files, one folder
per layer of the data, from raw data to results. The Studies view lists such a
study with the kind "Folder", and opening it shows every table in the tables
viewer, grouped by folder in the order below.

The layout and its index are provisional. They are the first draft of a contract
between study.viz and the tools that write studies, and may change before
study.viz v1.0.0. A portfolio index, `studies/portfolio.json`, lists the
studies there; see [The portfolio index](#the-portfolio-index).

## The layout

A study is a folder named by its study id, under `studies/`:

```text
studies/<study id>/
  index.json
  snapshots/<YYYY-MM-DD>/
    1_raw/<Table>.csv
    2_standard/2_1_sdtm/<Table>.csv
    2_standard/2_2_operations/<Table>.csv
    3_adam/<Table>.csv
    4_reporting/4_1_ard/<Table>.csv
    4_reporting/4_2_metrics/<Table>.csv
    4_reporting/4_3_results/<Table>.csv
    5_displays/<Table>.csv
```

| Folder                      | Shown as       | Holds                                                        |
| --------------------------- | -------------- | ------------------------------------------------------------ |
| `1_raw`                     | 1 Raw          | Raw data as collected (`Raw_*`)                              |
| `2_standard/2_1_sdtm`       | 2.1 SDTM       | SDTM domains (`SDTM_*`)                                      |
| `2_standard/2_2_operations` | 2.2 Operations | Study operations: sites, countries, queries (`Operations_*`) |
| `3_adam`                    | 3 ADaM         | Analysis datasets (`ADaM_*`)                                 |
| `4_reporting/4_1_ard`       | 4.1 ARD        | Analysis results data                                        |
| `4_reporting/4_2_metrics`   | 4.2 Metrics    | Risk-based monitoring metrics                                |
| `4_reporting/4_3_results`   | 4.3 Results    | Reported results                                             |
| `5_displays`                | 5 Displays     | Tables and figures as data                                   |

A writer lists a snapshot's folders in this order and leaves out a folder with no
tables. A reader takes an index that lists any of them: a folder that is not
listed is absent from the study, not an error, and a listed folder with no
tables is shown as empty. A reader knows a folder by its `path`; a different or
missing folder `id`, and the index's `label`, change nothing, and the app shows
its own label from the table above. Each file is named by its table's id, a plain
name with `.csv` after it: `ADaM_ADSL.csv`.

## The index

`index.json` names its format, `study.portfolio/index/1`, and lists every
snapshot, oldest first and one to a date, with every table in it. This example
is illustrative, its values made up; the fields are in the order a writer puts
them:

```json
{
  "format": "study.portfolio/index/1",
  "study_id": "SIM-ALXN1840-WD-204",
  "name": "SIM-ALXN1840-WD-204",
  "source": { "note": "Where the tables came from, in a sentence or two." },
  "snapshots": [
    {
      "date": "2012-03-31",
      "folders": [
        {
          "id": "adam",
          "path": "3_adam",
          "label": "3 ADaM",
          "tables": [
            {
              "id": "ADaM_ADSL",
              "file": "ADaM_ADSL.csv",
              "label": "Participant-level analysis dataset",
              "rows": 20,
              "columns": ["STUDYID", "USUBJID", "ARM"],
              "bytes": 4321,
              "sha256": "…64 hex digits…"
            },
            {
              "id": "Operations_SITE",
              "file": "Operations_SITE.csv",
              "label": "Sites",
              "rows": 4,
              "columns": ["SITEID", "COUNTRY"],
              "bytes": 120,
              "sha256": "…64 hex digits…",
              "source_id": "Mapped_SITE"
            }
          ]
        }
      ]
    }
  ]
}
```

- `id` is the table's name here, and `file` is exactly `<id>.csv`.
- `columns` lists the column names in the order the file has them; `rows` is a
  count of rows, not counting the header.
- `source_id` is the table's name where it came from. A writer puts it last, and
  only where that name differs from `id`; a table without one came under the same
  name.
- `bytes` and `sha256` are the file's size and checksum. The reader refuses a
  table that does not match them.
- A reader passes over any field it does not know, at any level.
- The one module that knows this shape is
  [`src/app/folder-study.js`](../src/app/folder-study.js): the app reads with it
  and the converter writes with it.

## How the app reads it

- The app reads the index, then downloads every table of the latest snapshot
  when the study opens, six at a time. The tables viewer is given the whole study
  at once, so a table cannot yet be fetched only when it is clicked. The reader
  takes a date to read an earlier snapshot; the app does not offer one yet.
- A missing index, a format it does not know, an index of the wrong shape, a
  missing table, or a table whose size or checksum does not match each stops the
  read with a sentence that names the file. The Studies view shows it.
- Before it asks for any table, the reader checks the snapshot against its
  limits, which are provisional: at most 500 tables, at most 64 MiB a table, and
  at most 256 MiB in all. Every `rows` and `bytes` must be a whole number. A
  snapshot over a limit stops the read with a sentence that says which.
- Every table's size is checked. Its checksum is checked with the browser's Web
  Crypto, where the page has it; where it has none (a page served over plain
  http from another machine), the study's Checksums line says the checksums were
  not checked.
- The raw tables are kept for the RBQM tab, as a gsm study's raw files are.
- The `3_adam` tables are what the charts read (since v0.5.0), placed by one
  fixed rule on their table ids, as [What the charts read](#what-the-charts-read)
  says. The other tables are shown in the tables viewer only.
- A study with no `1_raw` folder still opens in the tables viewer, with nothing
  for RBQM's raw tables; one with no `3_adam` folder opens with nothing for the
  charts (0 charts ready).
- The app computes nothing from the tables: no statistics run in study.viz's
  JavaScript.

## What the charts read

A folder study's charts read its `3_adam` tables. Each is placed in a domain by
its table id, and by nothing else:

| Table id    | Domain                   |
| ----------- | ------------------------ |
| `ADaM_ADSL` | `subject` (participants) |
| `ADaM_ADAE` | `ae` (adverse events)    |
| `ADaM_ADLB` | `bds` (labs and vitals)  |
| `ADaM_ADVS` | `bds` (labs and vitals)  |
| `ADaM_ADEG` | `eg` (ECG)               |

- Two tables for one domain are joined only when their header lines are
  identical. The join is text: the first table's text, then the data lines of
  the rest. Each table is parsed once, after the join. A table whose header
  differs is left out, with why.
- Any other table in `3_adam` is left out and named, with why, in the study's
  facts ("Not charted") and in the data view.
- So is a table with no data line: one that is empty, or has column names and
  no rows. It is left out before its domain is taken, so when two tables share
  a domain and one has no rows, the other is placed alone. "Charts read" names
  only the tables the charts are handed.
- No column is renamed and no value is computed. Each column is mapped by its
  name, as for any file the reader loads, with the same known alternatives.
- The study's facts and the data view say "Charts read: ...". Tables joined in
  one file are written "with": `ADaM_ADLB with ADaM_ADVS`.
- The files are marked "Placed by the folder" on the Files face. They are not
  claimed by a tab or guessed from their columns. A file the visitor moves to
  another domain, by hand or with a mapping file, loses the mark.
- The RBQM tab still reads the raw tables. A standard table is used there only
  when its raw table is missing, which does not happen for the bundled study.
- The bundled SIM-ALXN1840-WD-204 has 15 of 18 charts ready. The hepatic
  explorer lacks ALT and Total bilirubin, the hepatic ALT waterfall lacks ALT,
  and the nephrotoxicity explorer lacks Creatinine.
- Its facts and the data view say what to bear in mind as its charts are read,
  one sentence a line, in one warning note:
  - Its labs table names panels of tests, not single tests, has no units and
    one reference range for every row: the lab charts show the layout, not lab
    results.
  - It has no single tests such as ALT, Total bilirubin or Creatinine, so the
    three charts that need them cannot be drawn from it. Their "Not mapped yet"
    does not mean a panel could be mapped as one of these tests.
  - Its vital signs have units and plausible single values, but change from
    visit to visit more than a person can (one participant's height runs from
    153.3 to 190.2 cm, another's weight from 81.5 to 101.1 kg, between study
    days -42 and 54), and have no reference range in any of their 544 rows: the
    labs-and-vitals charts show their layout too, not results.
  - The participant profile leaves every vital sign out, as it keeps only
    measures with an upper limit of normal.
  - 16 of its 42 adverse events start before day 1 (the earliest on day -28)
    and the table has no treatment-emergent flag: the adverse event explorer
    and timelines count them all.
- These are fixed sentences about this bundled study, found by its study id,
  not worked out from its data. A unit test holds each number to its tables.
- A labs chart opens first on the first panel the table names, the PK blood
  sampling panel, and the histogram on all measures. The browser test reads
  both from the chart's Measure control.
- Its charts are handed its tables as they are, with nothing filtered in the
  app:
  - It has one arm.
  - The time-to-event explorer is handed every event row. It leaves out the 16
    before day 1 itself, and says so on the chart ("16 unusable event rows.").
  - The ECG baseline flag (`ABLFL`) marks one Day 1 record per participant and
    test (36 rows: 12 participants, 3 tests), as ADaM does. `BASE` is the
    result there, and `CHG` is the result less `BASE` on every row.
  - A known oddity: the screening rows, before baseline, carry a change value
    that is not empty, where ADaM usually leaves it empty. How the QT explorer
    draws them is not checked.
- A study shaped as study.portfolio's, with only participants and adverse
  events tables, has 1 of 18 charts ready (the adverse events explorer). The
  timelines lack Severity (no `AETOXGR` alternative is known), and the
  time-to-event explorer lacks End-of-study day.

## The portfolio index

The Studies view lists the folder studies a portfolio index lists, after the
other studies. The index is `portfolio.json`, written by study.portfolio's build;
its format, `study.portfolio/portfolio/1`, is study.portfolio's contract, and
study.viz reads it as given:

```json
{
  "format": "study.portfolio/portfolio/1",
  "id": "sim-study",
  "title": "Sim Study",
  "description": "The simulated studies people can play in Sim Study.",
  "built_from": { "commit": "…40 hex digits…", "dirty": true },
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
}
```

- A study's folder is `<the index's folder>/<path>/`, and holds the
  `index.json` described above.
- `path` must be a relative path of plain names: letters, digits, dot, dash and
  underscore, no `..`, no leading slash, no backslash, no scheme, no `?` or `#`.
  A study whose path fails is listed with the reason, and never opened or
  fetched from.
- `run` may be missing, as in an older build: the study is listed as not
  published, with no snapshot dates. A study whose data is not published is
  listed with a sentence saying why it cannot be opened.
- A study whose `run` says `published: true` but lists no snapshot dates is
  listed too, and cannot be opened either: "it is marked published but lists no
  snapshot dates". It has no Open button and is dimmed in the study chip's list.
  The index is not refused for it.
- A study may leave out `phase`; it is then listed with no phase. A `phase` that
  is given must be text that is not empty: `null` or `""` refuses the index.
- `built_from` may leave out both `commit` and `dirty` (an object with only a
  note, say): it is then passed over. If either is given, both are held as
  before: a commit of 40 hex digits and a true or false `dirty`.
- A reader passes over any field it does not know, at any level.
- The reader holds the index to two limits, which are provisional
  (`MAX_PORTFOLIO_BYTES` and `MAX_PORTFOLIO_STUDIES` in
  [`src/app/portfolio-index.js`](../src/app/portfolio-index.js)). Its size, at
  most 1 MiB, is checked before it is parsed. The number of studies it lists, at
  most 200, is checked after it is parsed and before any study in it is looked
  at.
- A title or id of only spaces counts as missing. Every snapshot date must be a
  real day written YYYY-MM-DD, and the dates must run from oldest to newest with
  no date twice.
- The reader waits at most 10 seconds for the index. One that arrives later is
  passed over, and the bundled studies are listed instead, as below.
- An index of the wrong shape, one over a limit, one that is not JSON or one that
  cannot be fetched is refused with a sentence that names it. Text quoted from
  the index in that sentence is cut at 80 characters. The Studies view
  then lists the folder studies bundled with the page instead (today, the one
  fixture study), with one line saying so and why. A failure never leaves the
  view without them.
- Every text from the index is shown as text, never as markup.

### Where the app reads it from

One module holds the address,
[`src/app/portfolio-config.js`](../src/app/portfolio-config.js): today the
bundled `studies/portfolio.json`, on the app's own site. An `https://` address is
allowed there for when a public portfolio exists, and `http://` only for the
reader's own machine. A study's folder is read from the index's own host and no
other.

### The bundled index

`site/studies/portfolio.json` lists the fixture study. `node
scripts/folder-study.mjs` writes it with the study folders, and `npm run
folder-study:check` holds it to those bytes. Its `built_from` names the commit
the copy of study.builder records in `site/vendor/study.builder/SOURCE.json`,
never a path on any machine. That is study.builder's commit, the source of the
bundled study, not a commit of study.viz. `dirty` is false: the study was not
built from changes left uncommitted. The script refuses to write the index, and
the check refuses to read it, where `portfolio.json` is a symbolic link.

## The fixture study and its converter

`site/studies/SIM-ALXN1840-WD-204/` is a simulated study in this layout, served
by the site at `studies/SIM-ALXN1840-WD-204/`. It is made by
[`scripts/folder-study.mjs`](../scripts/folder-study.mjs) from one of the studies
that come with study.builder; see [DATA_SOURCES.md](DATA_SOURCES.md#a-study-from-a-folder).

```bash
node scripts/folder-study.mjs                      # write the fixture and its portfolio index again
npm run folder-study:check                         # both are what the script writes
node scripts/folder-study.mjs --in <file.study.json.gz> --out <folder>   # convert another
```

When it converts another study, the index's `source.note` names the input by its
file name only, never by the folder it was in.

The converter always writes the same bytes from the same file, and stops at a
table it has no rule for, naming it. It also refuses a built study with no
snapshot date written YYYY-MM-DD, a table with no text, and an index the reader
would refuse, and it writes nothing if any file would land outside the study
folder. `npm run folder-study:check` says to remove any file in the served
folder that the converter does not write; the site copies only `index.json` and
the tables it lists. Which folder each table goes in, and its name there:

| study.builder's table                                                        | Folder                      | Name here                 |
| ---------------------------------------------------------------------------- | --------------------------- | ------------------------- |
| `Raw_*`                                                                      | `1_raw`                     | kept                      |
| `SDTM_*`                                                                     | `2_standard/2_1_sdtm`       | kept                      |
| `Mapped_QUERY`, `_DATAENT`, `_DATACHG`, `_SITE`, `_COUNTRY`, `_STUDY`        | `2_standard/2_2_operations` | `Operations_<TABLE>`      |
| Other `Mapped_*` (`Mapped_SUBJ`, `Mapped_VISIT`, `Mapped_VS` in the fixture) | `2_standard/2_2_operations` | kept (flagged)            |
| study.builder's ADaM tables                                                  | `3_adam`                    | `ADaM_<NAME>`, upper case |
| `Admiral_*`                                                                  | `3_adam`                    | kept (flagged)            |
| `Analysis_AESummary`, `Analysis_AESummaryByArm`, `Analysis_EfficacySummary`  | `4_reporting/4_1_ard`       | kept                      |
| `Analysis_kri*_Summary`                                                      | `4_reporting/4_2_metrics`   | kept                      |
| `Analysis_kri*_Input`                                                        | `4_reporting/4_2_metrics`   | kept (flagged)            |
| `Reporting_*`                                                                | `4_reporting/4_3_results`   | kept                      |
| Anything else                                                                | none: the script stops      | —                         |

## Flagged choices

Each of these was a judgment call, open to change with the contract:

- Mapped tables other than the six operations tables (`Mapped_SUBJ`,
  `Mapped_VISIT`, `Mapped_VS` in the fixture) go in `2_2_operations` under their
  own names: they are participant, visit and vital-sign tables, and no folder
  fits them well.
- `Admiral_*` tables go in `3_adam` under their own names.
- `Analysis_EfficacySummary` goes in `4_1_ard`, though it is an efficacy summary
  and not results data in the contract's ARD shape.
- No table is renamed to `ARD_`: the contract's ARD tables have a different
  shape from study.builder's analysis tables.
- `Analysis_kri*_Input` tables go in `4_2_metrics`, beside their metrics.
- Only the latest snapshot is written. The built study's earlier snapshots (two
  for the fixture) are left out, so the fixture's index lists one.
- `2_standard/2_1_sdtm` and `5_displays` are left out of the fixture's index:
  the fixture was built without SDTM tables, and study.builder makes no display
  tables.
- study.builder's ADaM tables are already named `ADaM_<NAME>`, so they have no
  `source_id`. In the fixture only the three renamed operations tables have one.
- Until v0.5.0 only the raw tables were what the charts read, and no safety
  chart was drawn from the folder study's ADaM tables. Since v0.5.0 the charts
  read the `3_adam` tables, placed by the rule in
  [What the charts read](#what-the-charts-read).
- In the portfolio index, one study with a bad `run` (snapshot dates out of
  order, or a date that is not a real YYYY-MM-DD day) refuses the whole index,
  while a bad `path` only marks that study as one that cannot be opened.
- The portfolio index's address cannot be changed from the page: there is no
  query-string or hash override and no box to type one in. A link must not be
  able to make the hosted app list someone else's studies. To read another index,
  change `src/app/portfolio-config.js` and build again.
- When the portfolio index cannot be read, the bundled studies are listed in its
  place, with one line saying why. An index that lists no studies counts as one
  that cannot be read, so the view is never left empty.
- The bundled index's `phase` is study.builder's setting written out: `P2`
  becomes "Phase 2". Its `snapshots` list only the latest snapshot's date, since
  only that snapshot is written to the fixture. Its `id` and `title`
  (`study-viz-bundled`, "study.viz bundled studies") were chosen here.
- `origin` must be text in every study, as `id` and `title` are; an index
  without it is refused. `phase` may be left out since v0.5.0, as said above;
  one that is given must be text that is not empty.
