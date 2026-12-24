# study.viz

**study.viz is the platform and demo app for reviewing a clinical study in the browser.**
Load a study, check how its columns map, and review it in
[safety.viz](https://github.com/jwildfire/safety.viz)'s clinical safety charts and the chart
libraries beside them. Files are read in the browser and never uploaded.

It began as the demo app inside safety.viz. The app was copied out of safety.viz at one
commit, with a record of that commit and a checksum for every file, so that safety.viz
keeps the charts and study.viz keeps the app that hosts them. Since safety.viz v1.14.0
the app lives only here, and its files are study.viz's own. No chart's source is here:
the charts arrive as safety.viz's built bundle, copied byte for byte.

The app is named study.viz from its first commit here: its header, its page titles, the
files it writes and its GitHub link say study.viz. safety.viz is named where the chart
library or its site is meant.

## Status

The latest release is on the `main` branch, and its demo app is the front page of the
site: https://jwildfire.github.io/study.viz/. The `dev` branch holds the next release,
published at https://jwildfire.github.io/study.viz/dev/. Nothing here is qualified: every
result is exploratory and should be confirmed.

## Working on it

```sh
npm ci
npm test
npm run demo   # build the demo app and open it on this machine
npm run site   # build the site into _site/
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the commands and how a pull request merges, and
[NEWS.md](NEWS.md) for what each release holds.

The app can read a study laid out as numbered folders of CSV files; see
[docs/FOLDER_STUDY.md](docs/FOLDER_STUDY.md) for the layout and its index, both provisional.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
