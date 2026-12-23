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
- The raw tables are what the charts read, as a gsm study's raw files are. The
  other tables are shown in the tables viewer only. A study with no `1_raw`
  folder still opens in the tables viewer, with nothing for the charts.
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
- Only the raw tables are what the charts read, so no safety chart is drawn from
  the folder study's ADaM tables.
