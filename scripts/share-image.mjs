// The link-share picture (#70): `npm run share-image` writes site/share.png,
// the 1200 x 630 picture a chat or a post shows beside a link to the site.
// The site build copies it to the site's root, and every page's link-share
// tags (scripts/share-tags.mjs) give its address there.
//
// The picture is drawn, not painted by hand: this script builds the demo app's
// directory as the site serves it, serves it on this machine, opens the demo
// app in the Playwright Chromium the browser tests use, captures one chart on
// the demo study (the CDISC pilot study, public data), and then draws a small
// card beside that capture in the site's own look: its page colour, the
// rainbow hex strip of its header, the hex mark and the wordmark, one sentence
// and the site's address. Everything is the repository's own: the typefaces
// are the files the site serves, and the colours, the mark and the strip are
// read from src/app/styles.js. Nothing is asked of another host.
//
// The picture is committed. CI does not draw it again or compare it: the
// Linux runner's type would differ from the machine's that drew it. Draw it
// again when the site's look or the chart changes, look at it, and commit it.

import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { LOCAL_LINKS, LOCAL_SITE, buildDemoAppDir } from './demo-app.mjs';
import { DEMO_APP_FONTS, DEMO_APP_FONT_DIR } from './site-lib.mjs';
import { SHARE_IMAGE_FILE, SHARE_IMAGE_SIZE, SHARE_SITE } from './share-tags.mjs';
import { LOGO_SVG, STYLES } from '../src/app/styles.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Where the picture is written: the site build copies it from here. */
export const SHARE_IMAGE_PATH = path.join(rootDir, 'site', SHARE_IMAGE_FILE);

/** The chart the picture shows, by the app's address for it. */
const CHART = 'time-to-event';

/** The demo app's width when the chart is captured, in CSS pixels. */
const CAPTURE_WIDTH = 1000;

/** The picture's two parts: the words take the left 44%, the capture the rest. */
const MARGIN = 56;
const TOP = 76;
const SPLIT = Math.round(SHARE_IMAGE_SIZE.width * 0.44);
const SHOT = Object.freeze({
  left: SPLIT,
  top: TOP,
  width: SHARE_IMAGE_SIZE.width - SPLIT - MARGIN,
  height: SHARE_IMAGE_SIZE.height - TOP - MARGIN
});

/** The one sentence under the wordmark: the README's first line, shortened. */
const SENTENCE = 'Review a clinical study in the browser, in safety.viz’s charts.';

/** The site's address as the picture prints it. */
const ADDRESS = SHARE_SITE.replace(/^https:\/\//, '').replace(/\/$/, '');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.R': 'text/plain; charset=utf-8'
};

/**
 * A value of the app's stylesheet: a custom property, as `--bg`.
 * @param {string} name The property's name.
 * @returns {string} Its value.
 */
function styleValue(name) {
  const match = STYLES.match(new RegExp(`${name}:([^;]+);`));
  if (!match) throw new Error(`src/app/styles.js sets no ${name}.`);
  return match[1].trim();
}

/** The mask that draws the header's hex strip, as the stylesheet gives it. */
function hexStripMask() {
  const match = STYLES.match(/\.sva-header::before[^{]*\{[^}]*?;mask:(url\("[^"]+"\))/);
  if (!match) throw new Error('src/app/styles.js draws no hex strip on the header.');
  return match[1];
}

/**
 * Where on the page to capture: the chart's plot, its largest canvas or SVG,
 * with a margin round it, widened or made taller to the card's shape and kept
 * inside the chart's own card.
 * @param {import('@playwright/test').Page} page The demo app.
 * @param {number} aspect The shape wanted, width over height.
 * @returns {Promise<{x: number, y: number, width: number, height: number}>} The region.
 */
function plotClip(page, aspect) {
  return page.evaluate((aspect) => {
    const chart = document.querySelector('.sva-chart').getBoundingClientRect();
    const plots = [...document.querySelectorAll('.sva-chart canvas, .sva-chart svg')]
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 100 && box.height > 100)
      .sort((a, b) => b.width * b.height - a.width * a.height);
    const plot = plots[0] || chart;
    const pad = 20;
    let x = plot.left - pad;
    let y = plot.top - pad;
    let width = plot.width + 2 * pad;
    let height = plot.height + 2 * pad;
    if (width / height > aspect) {
      // Too wide: take more of the chart's card above the plot (the lines over
      // it), up to and with the label on its corner, and below the plot the rest.
      const wanted = width / aspect;
      const corner = document.querySelector('.sva-corner > .sv-status');
      const ceiling = corner
        ? Math.min(chart.top, corner.getBoundingClientRect().top - 6)
        : chart.top;
      const above = Math.min(wanted - height, Math.max(0, y - ceiling));
      y -= above;
      height = wanted;
    } else {
      const wanted = height * aspect;
      x = Math.max(chart.left, x - (wanted - width) / 2);
      width = wanted;
    }
    return { x: Math.max(0, x), y: Math.max(0, y), width, height };
  }, aspect);
}

/**
 * Serve a directory on this machine, on a port the system picks.
 * @param {string} dir The directory.
 * @param {Object<string, string>} pages Further pages served from memory, by path.
 * @returns {Promise<{url: string, close: () => Promise<void>}>} Its address and a way to stop it.
 */
function serve(dir, pages) {
  const server = createServer((request, response) => {
    const wanted = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (pages[wanted]) {
      response.writeHead(200, { 'content-type': TYPES['.html'] });
      response.end(pages[wanted]);
      return;
    }
    const file = path.join(dir, wanted.endsWith('/') ? `${wanted}index.html` : wanted);
    if (!file.startsWith(dir) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      'content-type': TYPES[path.extname(file)] || 'application/octet-stream'
    });
    response.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((done) => server.close(() => done()))
      });
    });
  });
}

/**
 * The card's page: the site's look, drawn at the picture's size.
 * @param {string} capture The chart's capture, as a data address.
 * @returns {string} The HTML document.
 */
export function cardPage(capture) {
  const { width, height } = SHARE_IMAGE_SIZE;
  const faces = DEMO_APP_FONTS.map(
    (font) =>
      `@font-face{font-family:"${font.family}";font-style:normal;font-weight:${font.weight};` +
      `src:url(./${DEMO_APP_FONT_DIR}/${font.file}) format("woff2")}`
  ).join('\n');
  const spectrum = [0, 1, 2, 3, 4, 5, 6].map((n) => styleValue(`--s${n}`)).join(',');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
${faces}
*{box-sizing:border-box;margin:0}
html,body{width:${width}px;height:${height}px;overflow:hidden}
body{position:relative;background:${styleValue('--bg')};color:${styleValue('--ink')};font-family:"Instrument Sans",sans-serif;-webkit-font-smoothing:antialiased}
.strip{position:absolute;left:0;right:0;top:0;height:18px;background:linear-gradient(90deg,${spectrum});-webkit-mask:${hexStripMask()} left top/auto 18px repeat-x;mask:${hexStripMask()} left top/auto 18px repeat-x}
.left{position:absolute;left:${MARGIN}px;top:${TOP}px;bottom:${MARGIN}px;width:${SPLIT - MARGIN - 24}px;display:flex;flex-direction:column}
.brand{display:flex;align-items:center;gap:18px}
.brand svg{width:92px;height:92px;flex:none}
.wordmark{font-family:"Instrument Serif",serif;font-size:96px;line-height:1;letter-spacing:-.01em}
.sentence{margin-top:40px;font-size:38px;line-height:1.25;font-weight:500;color:${styleValue('--ink')}}
.address{margin-top:auto;font-family:"IBM Plex Mono",monospace;font-size:26px;font-weight:500;color:${styleValue('--accent')}}
.shot{position:absolute;left:${SHOT.left}px;top:${SHOT.top}px;width:${SHOT.width}px;height:${SHOT.height}px;border:1px solid ${styleValue('--line')};border-radius:18px;background:${styleValue('--card')};box-shadow:0 10px 30px rgba(31,35,40,.10);overflow:hidden}
.shot img{display:block;width:100%;height:100%;object-fit:cover;object-position:left top}
</style>
</head>
<body>
<div class="strip"></div>
<div class="left">
<div class="brand">${LOGO_SVG}<span class="wordmark">study.viz</span></div>
<p class="sentence">${SENTENCE}</p>
<p class="address">${ADDRESS}</p>
</div>
<div class="shot"><img src="${capture}" alt=""></div>
</body>
</html>
`;
}

/**
 * Draw the picture.
 * @param {string} [out] Where to write it; site/share.png by default.
 * @returns {Promise<{file: string, bytes: number}>} The file and its size.
 */
export async function writeShareImage(out = SHARE_IMAGE_PATH) {
  const scratch = mkdtempSync(path.join(tmpdir(), 'study-viz-share-'));
  const dir = path.join(scratch, 'site');
  await buildDemoAppDir(dir, { links: LOCAL_LINKS, site: LOCAL_SITE });
  const pages = {};
  const server = await serve(dir, pages);
  const browser = await chromium.launch();
  try {
    // The demo app on the demo study, the chart drawn at twice the pixels so it
    // stays sharp when it is scaled down.
    const app = await browser.newPage({
      viewport: { width: CAPTURE_WIDTH, height: 900 },
      deviceScaleFactor: 2
    });
    await app.goto(`${server.url}/#${CHART}`);
    await app.evaluate('window.__safetyVizApp.ready');
    const chart = app.locator('.sva-chart').first();
    await chart.locator('canvas, svg').first().waitFor({ state: 'visible' });
    // The chart's controls are put away, so its plot takes the card.
    const hide = chart.getByRole('button', { name: 'Hide controls' });
    if (await hide.count()) await hide.first().click();
    await app.evaluate(() => document.fonts.ready);
    await app.waitForTimeout(2500);
    const shot = await app.screenshot({
      clip: await plotClip(app, SHOT.width / SHOT.height),
      animations: 'disabled'
    });
    const capture = `data:image/png;base64,${shot.toString('base64')}`;

    // The card, at the picture's own size.
    pages['/__share-card.html'] = cardPage(capture);
    const card = await browser.newPage({
      viewport: { ...SHARE_IMAGE_SIZE },
      deviceScaleFactor: 1
    });
    await card.goto(`${server.url}/__share-card.html`);
    await card.evaluate(() => document.fonts.ready);
    await card.locator('.shot img').evaluate((img) => img.decode());
    const png = await card.screenshot({ type: 'png', clip: { x: 0, y: 0, ...SHARE_IMAGE_SIZE } });
    writeFileSync(out, png);
    return { file: out, bytes: png.length };
  } finally {
    await browser.close();
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] ? path.resolve(process.argv[2]) : SHARE_IMAGE_PATH;
  const { file, bytes } = await writeShareImage(out);
  console.log(`✓ Wrote ${path.relative(rootDir, file)} (${bytes.toLocaleString('en-US')} bytes).`);
}
