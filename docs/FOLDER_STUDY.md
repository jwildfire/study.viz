# A study from a folder

study.viz can read a study laid out as numbered folders of CSV files, one folder
per layer of the data, from raw data to results. The Studies view lists such a
study with the kind "Folder", and opening it shows every table in the tables
viewer, grouped by folder in the order below.

The layout and its index are provisional. They are the first draft of a contract
between study.viz and the tools that write studies, and may change before
study.viz v1.0.0. A later `portfolio.json` is meant to sit beside `studies/` and
list the studies there; it is not part of this release.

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

The converter lists all eight folders in every snapshot, in this order, even when
one is empty. A reader takes an index that lists only some of them: a folder that
is not listed is absent from the study, not an error.
Each file is named by its table's id: `ADaM_ADSL.csv`.

## The index

`index.json` names its format, `study.portfolio/index/1`, and lists every
snapshot, oldest first, with every table in it:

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
              "source_id": "ADaM_ADSL",
              "file": "ADaM_ADSL.csv",
              "label": "Participant-level analysis dataset",
              "rows": 20,
              "columns": [{ "name": "USUBJID", "type": "string" }],
              "bytes": 4321,
              "sha256": "…64 hex digits…"
            }
          ]
        }
      ]
    }
  ]
}
```

- `source_id` is the table's name where it came from; `id` is its name here.
- `bytes` and `sha256` are the file's size and checksum. The reader refuses a
  table that does not match them.
- The one module that knows this shape is
  [`src/app/folder-study.js`](../src/app/folder-study.js): the app reads with it
  and the converter writes with it.

## How the app reads it

- The app reads the index, then every table of the latest snapshot, all at once.
  The tables viewer is handed a study whole and shows only tables it has the
  text of, so a table cannot be read later, when it is opened. The reader takes
  a date to read an earlier snapshot; the app does not offer one yet.
- A missing index, a format it does not know, an index of the wrong shape, a
  missing table, or a table whose size or checksum does not match each stops the
  read with a sentence that names the file. The Studies view shows it.
- Checksums are checked with the browser's Web Crypto. Where a page has none
  (a page opened from a file in some browsers), sizes are still checked, and the
  study's Checksums line says they were not.
- The raw tables become the files in use, as a gsm study's raw files do. The
  other tables are shown in the tables viewer only.
- The app computes nothing from the tables: no statistics run in study.viz's
  JavaScript.

## The fixture study and its converter

`site/studies/SIM-ALXN1840-WD-204/` is a simulated study in this layout, served
by the site at `studies/SIM-ALXN1840-WD-204/`. It is made by
[`scripts/folder-study.mjs`](../scripts/folder-study.mjs) from one of the studies
that come with study.builder; see [DATA_SOURCES.md](DATA_SOURCES.md#a-study-from-a-folder).

```bash
node scripts/folder-study.mjs                      # write the fixture again
npm run folder-study:check                         # the fixture is what the script writes
node scripts/folder-study.mjs --in <file.study.json.gz> --out <folder>   # convert another
```

The converter always writes the same bytes from the same file, and stops at a
table it has no rule for, naming it. Which folder each table goes in, and its
name there:

| study.builder's table                                                       | Folder                 | Name here                 |
| --------------------------------------------------------------------------- | ---------------------- | ------------------------- |
| `Raw_*`                                                                     | `1_raw`                | kept                      |
| `SDTM_*`                                                                    | `2_1_sdtm`             | kept                      |
| `Mapped_QUERY`, `_DATAENT`, `_DATACHG`, `_SITE`, `_COUNTRY`, `_STUDY`       | `2_2_operations`       | `Operations_<TABLE>`      |
| Other `Mapped_*`                                                            | `2_2_operations`       | kept (flagged)            |
| study.builder's ADaM tables                                                 | `3_adam`               | `ADaM_<NAME>`, upper case |
| `Admiral_*`                                                                 | `3_adam`               | kept (flagged)            |
| `Analysis_AESummary`, `Analysis_AESummaryByArm`, `Analysis_EfficacySummary` | `4_1_ard`              | kept                      |
| `Analysis_kri*_Summary`                                                     | `4_2_metrics`          | kept                      |
| `Analysis_kri*_Input`                                                       | `4_2_metrics`          | kept (flagged)            |
| `Reporting_*`                                                               | `4_3_results`          | kept                      |
| Anything else                                                               | none: the script stops | —                         |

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
- `2_1_sdtm` and `5_displays` are empty in the fixture: study.builder makes no
  SDTM or display tables. The tables viewer shows no group for an empty folder.
- study.builder's ADaM tables are already named `ADaM_<NAME>`, so their
  `source_id` and `id` are the same.
- Only the raw tables become the app's files in use, so no safety chart is drawn
  from the folder study's ADaM tables.
