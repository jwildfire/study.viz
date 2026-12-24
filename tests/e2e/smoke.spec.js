import { execSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import { SITE } from '../../src/app/site.js';

// Site smoke: the site `npm run site` builds is the demo app, as its root
// page, and it must mount with no console errors and no failed request,
// served straight out of _site/. The build runs here so every context that
// runs the browser suite exercises the current tree. It is the test
// safety.viz’s site suite makes of the page it serves at demo/ (APP-PAGE-013),
// for a page with no docs site beside it.
test.describe('the built site', () => {
  test.beforeAll(() => {
    execSync('npm run site', { stdio: 'inherit', cwd: new URL('../..', import.meta.url) });
  });

  test('the site’s root page is the demo app, mounted on the demo study with every chart of both libraries, no console errors and no failed request (#1)', async ({
    page
  }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    const failed = [];
    page.on('response', (response) => {
      if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
    });

    await page.goto('/_site/');
    await page.evaluate('window.__safetyVizApp.ready');

    // The title names the chart the app opens on.
    await expect(page).toHaveTitle('Histogram · study.viz demo');
    await expect(page.locator('.sva-count')).toHaveText(
      '18 of 18 charts supported by the loaded data'
    );
    await expect(page.locator('.sva-chart canvas:visible').first()).toBeVisible();
    await expect(page.locator('.sva-tab[data-domain="biomarkers"] .sva-tab-count')).toHaveText('5');
    await expect(page.locator('.sva-header .sva-wordmark')).toHaveText('study.viz');
    // With no docs site beside it, its link to the charts’ docs leads to safety.viz’s
    // published site, and its source link to study.viz’s own repository; the single
    // file is beside it, as a download.
    await expect(page.locator('.sva-links a[data-link="docs"]')).toHaveAttribute('href', SITE);
    await expect(page.locator('.sva-links a[data-link="github"]')).toHaveAttribute(
      'href',
      'https://github.com/jwildfire/study.viz'
    );
    // The header ends with a GitHub icon that opens the same repository (#68).
    const repo = page.locator('.sva-header').getByRole('link', { name: 'GitHub repository' });
    await expect(repo).toBeVisible();
    await expect(repo).toHaveAttribute('href', 'https://github.com/jwildfire/study.viz');
    const download = page.locator('.sva-links a[data-link="download"]');
    await expect(download).toHaveAttribute('href', './study.viz-app.html');
    const response = await page.request.get('/_site/study.viz-app.html');
    expect(response.ok()).toBe(true);
    expect(await response.text()).toContain('<title>study.viz demo</title>');
    expect(failed).toEqual([]);
    expect(errors).toEqual([]);
  });

  // The test safety.viz makes of its demo page in tests/e2e/site.spec.js, which is
  // not copied: here the demo app is the site’s root page, so it is made beside
  // the smoke test, on the one site build.
  test('on the site’s root page a ready-made simulated study opens from the Studies view with no R, and the Overview tab draws it with study.builder’s study view in sections: Overview, Design, Data, One participant and Reporting, with no RBQM view and no Safety view, since the app has tabs of its own for both; a view is reached through its section; at 1,400 pixels nothing of the overview runs past the page', async ({
    page
  }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto('/_site/#studies');
    await page.evaluate('window.__safetyVizApp.ready');
    // The study built on the CDISC pilot protocol: it has a protocol, snapshots
    // and an efficacy score, so every section study.builder has is there.
    const row = page.locator('.sva-studies-row[data-study="preset:cdisc-pilot-protocol"]');
    await row.locator('[data-action="open"]').click();
    await expect(row).toHaveAttribute('data-current', 'true');
    await expect(page.locator('.sva-chip-name')).toHaveText('PILOT-PROTOCOL');
    // No R was started: the study came whole from its file.
    await expect(page.locator('.sva-chip.sva-r-ready')).toHaveCount(0);
    await page.locator('.sva-item[data-view="data"]').click();
    const view = page.locator('.sva-explore-body');
    const sections = view.locator('.sv-views [data-section]');
    const within = view.locator('.sv-subviews [data-view]');
    // Operations is One participant alone: RBQM and Safety are the app's own tabs.
    await expect(sections).toHaveText([
      'Overview',
      'Design',
      'Data',
      'One participant',
      'Reporting'
    ]);
    await expect(view.locator('[data-section="overview"]')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    // On the overview at 1,400 pixels, the table of how the study grew is
    // inside the page with the rest.
    const grew = view.getByText('How the study grew, snapshot by snapshot');
    await expect(grew).toBeVisible();
    expect(
      await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        return {
          wider: document.documentElement.scrollWidth - width,
          past: [...document.querySelectorAll('.sva-explore-body *')].filter(
            (element) =>
              element.getClientRects().length > 0 &&
              element.getBoundingClientRect().right > width + 0.5
          ).length
        };
      })
    ).toEqual({ wider: 0, past: 0 });
    // A view's tab is on the page only while its section is open.
    await expect(view.locator('[data-view]')).toHaveCount(0);
    const inside = {};
    for (const section of ['design', 'data', 'operations', 'reporting']) {
      await view.locator(`[data-section="${section}"]`).click();
      await expect(view.locator(`[data-section="${section}"]`)).toHaveAttribute(
        'aria-selected',
        'true'
      );
      inside[section] = await within.allTextContents();
    }
    expect(inside).toEqual({
      design: ['Protocol', 'Schedule'],
      data: ['Pipeline', 'Tables', 'Columns'],
      operations: [],
      reporting: ['Efficacy', 'Adverse events']
    });
    await view.locator('[data-section="data"]').click();
    await view.locator('[data-view="tables"]').click();
    await expect(view.locator('[data-view="tables"]')).toHaveAttribute('aria-selected', 'true');
    // Where the reader was is kept when the page draws the tab again.
    await page.locator('.sva-tab[data-domain="ae"]').click();
    await page.locator('.sva-item[data-view="data"]').click();
    await expect(view.locator('[data-view="tables"]')).toHaveAttribute('aria-selected', 'true');
    expect(errors).toEqual([]);
  });

  test('APP-PAGE-051, APP-PAGE-052: the built root page and the single file carry the link-share tags with the picture’s full address, and the picture is served from the site’s root as a 1,200 by 630 PNG (#70)', async ({
    page
  }) => {
    const image = 'https://jwildfire.github.io/study.viz/share.png';
    for (const [address, url] of [
      ['/_site/', 'https://jwildfire.github.io/study.viz/'],
      ['/_site/study.viz-app.html', 'https://jwildfire.github.io/study.viz/study.viz-app.html']
    ]) {
      await page.goto(address);
      const meta = (key) =>
        page
          .locator(`head meta[property="${key}"], head meta[name="${key}"]`)
          .getAttribute('content');
      expect(await meta('og:type')).toBe('website');
      expect(await meta('og:site_name')).toBe('study.viz');
      expect(await meta('og:url')).toBe(url);
      expect(await meta('og:image')).toBe(image);
      expect(await meta('og:image:width')).toBe('1200');
      expect(await meta('og:image:height')).toBe('630');
      expect(await meta('twitter:card')).toBe('summary_large_image');
      for (const key of ['description', 'og:title', 'og:description', 'og:image:alt']) {
        expect((await meta(key)) || '').not.toBe('');
      }
    }
    const response = await page.request.get('/_site/share.png');
    expect(response.status()).toBe(200);
    const bytes = await response.body();
    expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  });

  test('APP-STUDY-017: on the site’s root page the study read from a folder is listed on the Studies view marked Folder, and opened, the tables viewer shows its tables grouped by folder in the layout’s order, with no console errors and no failed request', async ({
    page
  }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    const failed = [];
    page.on('response', (response) => {
      if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
    });
    await page.setViewportSize({ width: 1440, height: 810 });
    await page.goto('/_site/#studies');
    await page.evaluate('window.__safetyVizApp.ready');
    const row = page.locator('.sva-studies-row[data-study="folder:SIM-ALXN1840-WD-204"]');
    await expect(row.locator('.sva-kind')).toHaveText('Folder');
    await row.getByRole('button', { name: 'Open SIM-ALXN1840-WD-204' }).click();
    // It opens on the data view, in the tables viewer, grouped by folder.
    const groups = page.locator('.sva-explore-body [data-group]');
    await expect(groups).toHaveText([
      /^1 Raw\s*12$/,
      /^2\.2 Operations\s*6$/,
      /^3 ADaM\s*5$/,
      /^4\.1 ARD\s*2$/,
      /^4\.2 Metrics\s*16$/,
      /^4\.3 Results\s*4$/
    ]);
    await expect(page.locator('.sva-chip-name')).toHaveText('SIM-ALXN1840-WD-204');
    // Opened, a folder lists its tables in the index's order.
    await page.locator('.sva-explore-body [data-group="3 ADaM"]').click();
    await expect(page.locator('.sva-explore-body [data-table^="ADaM_"]')).toHaveCount(5);
    const adam = await page
      .locator('.sva-explore-body [data-table^="ADaM_"]')
      .evaluateAll((picks) => picks.map((pick) => pick.dataset.table));
    expect(adam).toEqual(['ADaM_ADSL', 'ADaM_ADAE', 'ADaM_ADEG', 'ADaM_ADLB', 'ADaM_ADVS']);
    // Long labels must not draw over each other when a big folder is open.
    await page.locator('.sva-explore-body [data-group="4.2 Metrics"]').click();
    const rail = await page.locator('.sva-explore-body .sv-rail').evaluate((list) => {
      const kids = [...list.children].map((kid) => ({
        short: kid.scrollHeight > kid.clientHeight + 1,
        top: kid.getBoundingClientRect().top,
        bottom: kid.getBoundingClientRect().bottom
      }));
      return {
        shrunk: kids.filter((kid) => kid.short).length,
        overlaps: kids.filter((kid, i) => i > 0 && kid.top < kids[i - 1].bottom - 1).length
      };
    });
    expect(rail).toEqual({ shrunk: 0, overlaps: 0 });
    await page.locator('.sva-explore-body [data-group="4.2 Metrics"]').click();
    // Its raw tables are kept as gsm's raw files are, for RBQM.
    const raw = await page.evaluate(() => window.__safetyVizApp.state.raw.map((file) => file.name));
    expect(raw).toEqual(
      [
        'STUDY',
        'SITE',
        'SUBJ',
        'ENROLL',
        'VISIT',
        'AE',
        'LB',
        'VS',
        'EG',
        'PD',
        'STUDCOMP',
        'SDRGCOMP'
      ].map((name) => `Raw_${name}.csv`)
    );
    // Its facts: the snapshot, the tables in their folders, and the checksums checked.
    const facts = await page.evaluate(
      () => window.__safetyVizApp.portfolio().studies.find((one) => one.current).facts
    );
    expect(facts.slice(0, 4)).toEqual([
      { label: 'Read from', value: 'A study folder (SIM-ALXN1840-WD-204)' },
      { label: 'Snapshot', value: '2012-03-31' },
      { label: 'Tables', value: '45 in 6 of 6 folders' },
      { label: 'Checksums', value: 'Every table matches its index' }
    ]);
    expect(failed).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('APP-STUDY-021, APP-STUDY-022: on the site’s root page the folder study’s 3 ADaM tables are what the charts read: 15 of 18 charts ready, an adverse events chart drawn, the hepatic explorer naming what it lacks, and the charts its tables bear on drawn as the tables say, with no console errors and no failed request', async ({
    page
  }) => {
    test.setTimeout(60000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    const failed = [];
    page.on('response', (response) => {
      if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
    });
    page.on('requestfailed', (request) => failed.push(`failed ${request.url()}`));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/_site/#studies');
    await page.evaluate('window.__safetyVizApp.ready');
    const row = page.locator('.sva-studies-row[data-study="folder:SIM-ALXN1840-WD-204"]');
    await row.getByRole('button', { name: 'Open SIM-ALXN1840-WD-204' }).click();
    await expect(page.locator('.sva-explore-support > summary')).toHaveText(
      '15 of 18 charts ready. What each tab says'
    );
    await expect(page.locator('.sva-count')).toHaveText(
      '15 of 18 charts supported by the loaded data'
    );
    // What the charts read, and what the page says of the bundled study's
    // charts (labs, vital signs, adverse events), above the viewer.
    await expect(page.locator('.sva-folder-charts')).toHaveText([
      'Charts read: ADaM_ADSL, ADaM_ADAE, ADaM_ADLB with ADaM_ADVS, ADaM_ADEG.',
      /^The labs table \(ADaM_ADLB\) names panels of tests, not single tests, has no units and one reference range for every row: the lab charts show the layout, not lab results\./
    ]);
    await expect(page.locator('.sva-folder-charts .sva-callout-line')).toHaveText([
      /^The labs table \(ADaM_ADLB\) /,
      /^It has no single tests such as ALT, Total bilirubin or Creatinine/,
      /^The vital signs \(ADaM_ADVS\) change from visit to visit more than a person can/,
      /^The participant profile leaves every vital sign out/,
      /^16 of the 42 adverse events start before day 1/
    ]);
    const item = (id) => page.locator(`.sva-item[data-view="${id}"]`);
    const tab = (domain) => page.locator(`.sva-tab[data-domain="${domain}"]`);
    const open = async (domain, id) => {
      await tab(domain).click();
      await item(id).click();
    };
    const drawn = 'canvas:visible, table:visible';
    // An adverse events chart, drawn.
    await open('ae', 'ae-explorer');
    await expect(page.locator('.sva-chart').locator(drawn).first()).toBeVisible();
    // The time-to-event explorer is handed every event row; it leaves out the
    // 16 before day 1 itself, and says so on the chart.
    await open('ae', 'time-to-event');
    await expect(page.locator('.sva-chart canvas:visible').first()).toBeVisible();
    await expect(page.locator('.sva-chart .sv-warning', { hasText: 'unusable event' })).toHaveText(
      /^16 unusable event rows\. /
    );
    // The hepatic explorer names the tests it lacks.
    await open('bds', 'hep-explorer');
    await expect(page.locator('.sva-message')).toHaveText('Not mapped yet: ALT, Total bilirubin.');
    await expect(page.locator('.sva-chart')).toHaveCount(0);
    // The chart's Measure control, read from the page as a visitor sees it.
    const measure = page.locator('.sva-chart .sv-control:has(> label:text-is("Measure")) select');
    // A labs chart opens on the first panel the labs table names, the PK blood sampling panel.
    await open('bds', 'results-over-time');
    await expect(page.locator('.sva-chart canvas:visible').first()).toBeVisible();
    await expect(measure).toHaveValue(/^Blood sampling for PK: /);
    // The histogram opens on all measures; the participant profile is opened
    // beside it for a participant whose vitals rows have no range.
    await open('bds', 'histogram');
    await expect(page.locator('.sva-chart canvas:visible').first()).toBeVisible();
    await expect(measure.locator('option:checked')).toHaveText('All Measures');
    await page.evaluate(() => {
      const { files } = window.__safetyVizApp.state;
      const id = files.bds.rows.find((one) => one.STNRHI === '').USUBJID;
      document
        .querySelector('.sva-chart canvas')
        .dispatchEvent(
          new CustomEvent('participantsSelected', { bubbles: true, detail: { data: [id] } })
        );
    });
    await expect(page.locator('.sv-rail .sv-profile-root')).toBeVisible();
    // It opens, with no error; it lists the five lab panels, and no vital sign,
    // whose rows have no reference range (safety.viz's profile, drawn as handed).
    await expect(page.locator('.sv-rail')).toContainText('Show 5 additional measures');
    await expect(page.locator('.sv-rail .sv-profile-measure-row[data-key="Weight"]')).toHaveCount(
      0
    );
    // The QT explorer, drawn with the baseline flag blank in most rows.
    await open('eg', 'qt-explorer');
    await expect(page.locator('.sva-chart canvas:visible').first()).toBeVisible();
    expect(failed).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('APP-STUDY-020: on the site’s root page the Studies view lists the bundled portfolio index’s study, read from studies/portfolio.json, with its phase and snapshot date, and opens it', async ({
    page
  }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    const asked = [];
    page.on('request', (request) => asked.push(new URL(request.url()).pathname));
    await page.setViewportSize({ width: 1440, height: 810 });
    await page.goto('/_site/#studies');
    await page.evaluate('window.__safetyVizApp.ready');
    const row = page.locator('.sva-studies-row[data-study="folder:SIM-ALXN1840-WD-204"]');
    await expect(row.locator('.sva-kind')).toHaveText('Folder');
    await expect(row).toContainText(
      'Phase 2. Simulated: every row is synthetic. Snapshot 2012-03-31.'
    );
    // Listed from the index, not from the bundled fallback.
    expect(asked).toContain('/_site/studies/portfolio.json');
    await expect(page.locator('[data-note="portfolio-fallback"]')).toHaveCount(0);
    await row.getByRole('button', { name: 'Open SIM-ALXN1840-WD-204' }).click();
    await expect(page.locator('.sva-chip-name')).toHaveText('SIM-ALXN1840-WD-204');
    await expect(page.locator('.sva-explore-body [data-group]')).toHaveCount(6);
    expect(errors).toEqual([]);
  });

  test('APP-STUDY-020: when the portfolio index cannot be read, the Studies view lists the bundled study with one line naming HTTP 404, and the study still opens', async ({
    page
  }) => {
    await page.route('**/studies/portfolio.json', (route) => route.fulfill({ status: 404 }));
    await page.setViewportSize({ width: 1440, height: 810 });
    await page.goto('/_site/#studies');
    await page.evaluate('window.__safetyVizApp.ready');
    const note = page.locator('[data-note="portfolio-fallback"]');
    await expect(note).toHaveCount(1);
    await expect(note).toContainText('HTTP 404');
    const row = page.locator('.sva-studies-row[data-study="folder:SIM-ALXN1840-WD-204"]');
    await row.getByRole('button', { name: 'Open SIM-ALXN1840-WD-204' }).click();
    await expect(page.locator('.sva-chip-name')).toHaveText('SIM-ALXN1840-WD-204');
    await expect(page.locator('.sva-explore-body [data-group]')).toHaveCount(6);
  });
});
