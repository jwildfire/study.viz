<!--
NEWS.md is the running release log and the draft of each release's notes.
Shape (per the obot program's developer guidelines, Releases section): newest release
first; every release section opens with its demo link, then a text-only,
functionality-first account of what a user can now do. The GitHub release publishes from
the section here when the release-candidate pull request (dev -> main) merges and is tagged.
-->

# study.viz, next version (not released)

- **A page with no browser storage says so plainly.** Where the browser gives the page no storage, as in a sandboxed frame, the Studies view says "Studies saved in study.builder are not available here: this page has no access to the browser’s storage." instead of the browser’s own error. Any other failure to list the studies is worded as before. [#90](https://github.com/jwildfire/study.viz/issues/90)

# study.viz v0.5.0

**See it move:** open the [demo app's Studies view](https://jwildfire.github.io/study.viz/#studies) and open SIM-ALXN1840-WD-204: 15 of 18 charts are ready, drawn from its analysis tables.

Open a folder study and see its charts drawn from its analysis tables, placed by a fixed rule on their names. Nothing here is qualified: every result is exploratory and should be confirmed.

## What's new

- **A folder study's charts read its `3_adam` tables.** Each table is placed by its id alone: `ADaM_ADSL` to participants, `ADaM_ADAE` to adverse events, `ADaM_ADLB` and `ADaM_ADVS` together to labs and vitals (joined only when their header lines are identical), and `ADaM_ADEG` to ECG. No column is renamed, and no value is added or changed when a table is placed. The study's facts and the data view say "Charts read: ...", and name any table left out with why. SIM-ALXN1840-WD-204 now has 15 of 18 charts ready; the hepatic and nephrotoxicity charts say which lab tests they lack. Its raw tables are still what the RBQM tab reads. The rule is in [docs/FOLDER_STUDY.md](docs/FOLDER_STUDY.md#what-the-charts-read). [#81](https://github.com/jwildfire/study.viz/issues/81)
- **The bundled study says what its charts show and what they do not.** Its facts and the data view say, one line each: its labs table names panels of tests, not single tests, has no units and one reference range for every row, so the lab charts show the layout, not lab results; it has no single tests such as ALT, Total bilirubin or Creatinine; its vital signs change from visit to visit more than a person can and have no reference range, so those charts show the layout too; the participant profile leaves every vital sign out; and 16 of its 42 adverse events start before day 1 with no treatment-emergent flag, so the adverse event explorer and timelines count them all. [#81](https://github.com/jwildfire/study.viz/issues/81)

## Also in this release

- **Files placed by the folder are marked on the Files face.** "Placed by the folder" shows on each while it stays in the domain the folder's rule named, and a tab that takes files of its own does not claim them. [#81](https://github.com/jwildfire/study.viz/issues/81)
- **The portfolio index takes three of study.portfolio's edge cases.** A study with no phase is listed without one. A `built_from` with neither a commit nor a dirty flag is passed over. A study marked published that lists no snapshot dates is listed as one that cannot be opened, with why, instead of being offered. Every other check on the index stands. [#81](https://github.com/jwildfire/study.viz/issues/81)
- **A study shaped as study.portfolio's is tested.** A made-up study with only participants and adverse events tables, under study.portfolio's column names, has 1 of 18 charts ready, with no alias and no derived column added. [#81](https://github.com/jwildfire/study.viz/issues/81)

## Tests and provenance

714 unit tests and 136 browser tests pass. The folder study is the simulated SIM-ALXN1840-WD-204 from v0.3.0, and every row in it is synthetic ([docs/DATA_SOURCES.md](docs/DATA_SOURCES.md#a-study-from-a-folder)). The copied libraries are unchanged from v0.4.0.

# study.viz v0.4.0 (released as part of v0.5.0)

**See it move:** open the [demo app's Studies view](https://jwildfire.github.io/study.viz/#studies): SIM-ALXN1840-WD-204 is listed from the site's portfolio index, with its phase and snapshot date.

See the folder studies a portfolio index lists, each with its title, phase, origin and snapshot dates, without the list being written into the app. The index's format is study.portfolio's and may change. Nothing here is qualified: every result is exploratory and should be confirmed.

## What's new

- **The list of folder studies comes from a portfolio index.** The Studies view reads `studies/portfolio.json` and lists each study it names after the other studies, marked Folder, with its phase, whether it is simulated, and the dates of its snapshots. A study whose data is published opens as before. One that is not yet published, or whose folder's path is refused, is listed with a sentence saying why it cannot be opened. In the study chip's list, a study that cannot be opened is dimmed and shows why in small text. If the index cannot be read, the studies bundled with the page are listed instead, with one line saying so and why. The app waits at most 10 seconds for the index; after that it says the index took too long. The index is held to provisional limits. Its size, at most 1 MiB, is checked before it is parsed. Its number of studies, at most 200, is checked before any study in it is looked at. The index, its limits and the choices still open are in [docs/FOLDER_STUDY.md](docs/FOLDER_STUDY.md#the-portfolio-index). [#79](https://github.com/jwildfire/study.viz/issues/79)

## Also in this release

- **`scripts/folder-study.mjs` also writes the site's portfolio index.** It lists the fixture study and names the commit of the copy of study.builder it was built from, never a path on any machine. `npm run folder-study:check` now holds the index to what the script writes too. [#79](https://github.com/jwildfire/study.viz/issues/79)
- **The index's address is fixed in the app.** It cannot be changed from a link or the page, so a link cannot make the hosted app list someone else's studies. [#79](https://github.com/jwildfire/study.viz/issues/79)

## Tests and provenance

688 unit tests and 135 browser tests pass. The portfolio index lists one study, the simulated SIM-ALXN1840-WD-204 from v0.3.0, and every row in it is synthetic ([docs/DATA_SOURCES.md](docs/DATA_SOURCES.md#a-study-from-a-folder)). The copied libraries are unchanged from v0.3.0.

# study.viz v0.3.0 (released as part of v0.5.0)

**See it move:** open the [demo app's Studies view](https://jwildfire.github.io/study.viz/#studies) and open SIM-ALXN1840-WD-204.

Open a study laid out as numbered folders of CSV files, one folder per layer from raw data to results, and look through every table grouped by its folder. The layout and its index are a first draft and may change. Nothing here is qualified: every result is exploratory and should be confirmed.

## What's new

- **A study from a folder.** The Studies view lists SIM-ALXN1840-WD-204, marked Folder. Opened, the tables viewer shows its 45 tables grouped as the folders hold them: 1 Raw, 2.2 Operations, 3 ADaM, 4.1 ARD, 4.2 Metrics and 4.3 Results. At this step its raw tables were what the charts read; since v0.5.0 the charts read its analysis tables, the `3_adam` folder. Every table is checked against the size, and where the browser can the checksum, its index records, and a missing or changed file stops the study from opening with a sentence that names it. A study too large for the reader's provisional limits says so before any table is downloaded. The layout, its index and the choices still open are in [docs/FOLDER_STUDY.md](docs/FOLDER_STUDY.md). [#78](https://github.com/jwildfire/study.viz/issues/78)

## Also in this release

- **`scripts/folder-study.mjs` converts a study built by study.builder into a study folder.** It writes the same bytes every time, keeps only the latest snapshot, and stops at a table it has no rule for. It writes nothing if a file would land outside the study folder. `npm run folder-study:check` holds the served study to what it writes, and runs on every pull request. [#78](https://github.com/jwildfire/study.viz/issues/78)

## Tests and provenance

651 unit tests and 133 browser tests pass. The study read from a folder is simulated: it is converted from SIM-ALXN1840-WD-204, a study that comes with the copy of study.builder v0.8.1, and every row is synthetic ([docs/DATA_SOURCES.md](docs/DATA_SOURCES.md#a-study-from-a-folder)). The other copied libraries are unchanged from v0.2.0.

# study.viz v0.2.0

**See it move:** the [annotated v0.2.0 demo](https://jwildfire.github.io/obot.roadmap/reports/study-viz-v0.2.0-demo/) has captures and try-it steps, and lists what it did not check.

Run all twelve of gsm's site metrics on a ready-made monitoring study in the RBQM tab. Build a study can add SDTM and ADaM tables made by pharmaverse tools, and adverse event rates on a simulated study now count every participant. Nothing here is qualified: every result is exploratory and should be confirmed.

## What's new

- **The RBQM tab lists the twelve site metrics gsm's guide documents.** The four new ones measure data quality: query rate, delayed query resolution rate, delayed data entry rate and data change rate. They need the query, data entry and data change tables, which the monitoring study has; on any other study each says which file it needs. [#62](https://github.com/jwildfire/study.viz/issues/62)
- **Three more ready-made simulated studies.** PILOT-MONITORING carries the query, data entry and data change tables. OUTLIERS-P2 is a Phase 2 study of 200 participants at 25 sites where more sites stand out, and LARGE-P3 a Phase 3 study of 500 participants at 60 sites. [#56](https://github.com/jwildfire/study.viz/issues/56), [#61](https://github.com/jwildfire/study.viz/issues/61)
- **Adverse event rates on a simulated study count everyone enrolled.** The Adverse Event Explorer and Adverse Event Timelines left out participants with no adverse event, so the explorer's rates were too high: on PILOT-PROTOCOL it showed 64 participants where 81 are enrolled. The demo studies are unchanged. [#60](https://github.com/jwildfire/study.viz/issues/60)
- **SDTM and ADaM by pharmaverse, when you ask for them.** Build a study offers SDTM tables made by sdtm.oak and ADaM tables made from them by admiral, off unless you press one, and shows them in the study view. The charts still read the builder's own ADaM tables. The first build with them fetches about 10 MB more. [#61](https://github.com/jwildfire/study.viz/issues/61)

## Also in this release

- **A link to the site shows a picture.** Pasted in a chat or a post, a link to the demo app shows the study.viz mark beside one of its charts. [#70](https://github.com/jwildfire/study.viz/issues/70)
- **A GitHub icon at the right end of the header opens the repository.** [#68](https://github.com/jwildfire/study.viz/issues/68)
- **The copy of study.builder is v0.8.1.** Its labels read Enrollment and Randomization, ten ready-made studies were built again with their keys unchanged, SDTM lab results of a study built from settings are dated by visit, and it carries an index of gsm's workflows that a test holds the app's copies to. [#61](https://github.com/jwildfire/study.viz/issues/61), [#66](https://github.com/jwildfire/study.viz/issues/66)
- **The charts are safety.viz v1.14.0's bundle, and the footer says so.** It is the same bytes as v1.13.0's, so no chart changes. [#55](https://github.com/jwildfire/study.viz/issues/55)
- **The app's files are study.viz's own.** safety.viz no longer carries the app, so the record that held each file to safety.viz is retired with its checks, and `scripts/compare-demos.mjs` with it. [#38](https://github.com/jwildfire/study.viz/issues/38), [obot.roadmap#441](https://github.com/jwildfire/obot.roadmap/issues/441)

## Tests and provenance

614 unit tests and 132 browser tests pass. The chart bundle is safety.viz v1.14.0's released bundle. Beside it: bio.viz v0.3.0, gsm.bio v0.3.0's statistics, gsm.viz v2.4.1, the workflows of gsm.mapping v1.1.6, gsm.kri v1.7.0 and gsm.reporting v1.1.7, and study.builder v0.8.1, copied from its release tag, whose simulator is a modified copy of gsm.datasim 2.1.0. Release preparation: [#72](https://github.com/jwildfire/study.viz/issues/72).

# study.viz v0.1.0

**See it move:** the [annotated v0.1.0 demo](https://jwildfire.github.io/obot.roadmap/reports/study-viz-v0.1.0-demo/) has captures and try-it steps, and lists what it did not check.

Review a clinical study in the study.viz demo app at its own address, built from its own repository. It is safety.viz's demo app, copied out with a record and named study.viz. safety.viz keeps the charts, and its own demo is unchanged. Nothing here is qualified: every result is exploratory and should be confirmed.

## What's new

- **The demo app is the front page of study.viz's own site.** [jwildfire.github.io/study.viz](https://jwildfire.github.io/study.viz/) opens on the pilot study with 18 charts ready, safety.viz's 13 and bio.viz's five biomarker charts, and an RBQM tab that runs gsm's site metrics with R in the browser. Files you load are read in the browser and never uploaded. [obot.roadmap#440](https://github.com/jwildfire/obot.roadmap/issues/440), [#5](https://github.com/jwildfire/study.viz/issues/5), PR [#13](https://github.com/jwildfire/study.viz/pull/13)
- **The app is named study.viz.** Its header, the browser tab's title and the mapping file it saves say study.viz, and the footer names its version beside the charts' safety.viz version. A mapping file saved from safety.viz's demo still loads. [#2](https://github.com/jwildfire/study.viz/issues/2), [#5](https://github.com/jwildfire/study.viz/issues/5), PR [#10](https://github.com/jwildfire/study.viz/pull/10), PR [#13](https://github.com/jwildfire/study.viz/pull/13)
- **Choose a study from the header.** The study chip lists four demo studies and three of study.builder's ready-made simulated studies, and marks one in use "Simulated". The Studies view adds your own files, and simulated studies that study.builder v0.5.2 builds in the browser from a description or a protocol. CDISC's attribution shows under the builder's example protocols. [#2](https://github.com/jwildfire/study.viz/issues/2), [#4](https://github.com/jwildfire/study.viz/issues/4), PR [#10](https://github.com/jwildfire/study.viz/pull/10), PR [#12](https://github.com/jwildfire/study.viz/pull/12), [#29](https://github.com/jwildfire/study.viz/issues/29), [#31](https://github.com/jwildfire/study.viz/issues/31)
- **A simulated study is shown in sections.** The Overview tab draws a ready-made simulated study with study.builder's study view, labelled Experimental like Build a study, and no R: Overview, Data, One participant and Reporting, and Design when the study followed a protocol. study.builder's RBQM and Safety views are left out: the app's RBQM tab and charts show the study. [#16](https://github.com/jwildfire/study.viz/issues/16), PR [#17](https://github.com/jwildfire/study.viz/pull/17), [#31](https://github.com/jwildfire/study.viz/issues/31)
- **The app runs on your own machine.** "Download as one file" in the footer saves `study.viz-app.html`, which opens from disk with no network and draws the charts on files you load, without R. From a clone, `npm run demo` serves the demo to your machine only. [#5](https://github.com/jwildfire/study.viz/issues/5), PR [#13](https://github.com/jwildfire/study.viz/pull/13)
- **The charts are safety.viz's.** No chart's source is in study.viz: the app reads safety.viz's built bundle. The chart gallery and each chart's guide and evidence stay on safety.viz's site, where the app links to them. [#3](https://github.com/jwildfire/study.viz/issues/3), [#5](https://github.com/jwildfire/study.viz/issues/5), PR [#11](https://github.com/jwildfire/study.viz/pull/11), PR [#13](https://github.com/jwildfire/study.viz/pull/13)

## Also in this release

- **Every copied file has a record and a check.** The app's source and tests, safety.viz's bundle and each library name their source commit, and the required check compares each copy with its record and, but for the built R packages, its source. [#2](https://github.com/jwildfire/study.viz/issues/2), [#3](https://github.com/jwildfire/study.viz/issues/3), [#4](https://github.com/jwildfire/study.viz/issues/4), PR [#10](https://github.com/jwildfire/study.viz/pull/10), PR [#11](https://github.com/jwildfire/study.viz/pull/11), PR [#12](https://github.com/jwildfire/study.viz/pull/12), [#24](https://github.com/jwildfire/study.viz/issues/24)
- **One check, "Build, format, and test", runs on every pull request.** [#1](https://github.com/jwildfire/study.viz/issues/1), [#6](https://github.com/jwildfire/study.viz/issues/6), PR [#9](https://github.com/jwildfire/study.viz/pull/9), PR [#14](https://github.com/jwildfire/study.viz/pull/14)
- **The site publishes itself: `main` at its root, `dev` under `dev/` and each pull request as a preview.** [#5](https://github.com/jwildfire/study.viz/issues/5), PR [#13](https://github.com/jwildfire/study.viz/pull/13)
- **`npm run demo-path` walks the demo path through this repository's site build, with real R.** [#6](https://github.com/jwildfire/study.viz/issues/6), [#8](https://github.com/jwildfire/study.viz/issues/8), PR [#14](https://github.com/jwildfire/study.viz/pull/14), PR [#18](https://github.com/jwildfire/study.viz/pull/18)
- **`node scripts/compare-demos.mjs` sets safety.viz's demo and study.viz's side by side.** [#7](https://github.com/jwildfire/study.viz/issues/7), PR [#15](https://github.com/jwildfire/study.viz/pull/15)
- **The charts' JavaScript statistics are safety.viz's, unchanged; a ruling on each is open.** safety.viz's notes name them. [safety.viz#259](https://github.com/jwildfire/safety.viz/issues/259)
- **Known and not fixed: the app's words about starting R stay after R is running, and a reload reopens the pilot study.** safety.viz v1.13.0's and study.builder v0.5.2's known faults come with them. [#19](https://github.com/jwildfire/study.viz/issues/19), [#20](https://github.com/jwildfire/study.viz/issues/20), [safety.viz#432](https://github.com/jwildfire/safety.viz/issues/432), [study.builder#1](https://github.com/jwildfire/study.builder/issues/1)
- **Not in this release: safety.viz letting go of the app, and the shared chart parts moving to study.viz.** [obot.roadmap#441](https://github.com/jwildfire/obot.roadmap/issues/441), [obot.roadmap#442](https://github.com/jwildfire/obot.roadmap/issues/442)

## Tests and provenance

617 unit tests and 131 browser tests pass. The chart bundle is safety.viz v1.13.0's released bundle. The app's source is safety.viz's at commit `75b918cd`, whose files that release holds unchanged. Beside it: bio.viz v0.3.0, gsm.bio v0.3.0's statistics, gsm.viz v2.4.1, the workflows of gsm.mapping v1.1.6, gsm.kri v1.7.0 and gsm.reporting v1.1.7, and study.builder v0.5.2, whose simulator is a modified copy of gsm.datasim 2.1.0. Release preparation: [#21](https://github.com/jwildfire/study.viz/issues/21).
