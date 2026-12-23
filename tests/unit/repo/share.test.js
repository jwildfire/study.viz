import { describe, it, expect, beforeAll } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../../../scripts/site.mjs';
import { SHARE_SITE, shareTags } from '../../../scripts/share-tags.mjs';

// The link-share picture and tags (#70): a link to the site in a chat or a
// post shows a picture. The picture is committed as site/share.png, made by
// `npm run share-image`; the site build copies it to the root and every page
// it writes carries the tags.

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const IMAGE = 'https://jwildfire.github.io/study.viz/share.png';

/** The width and height a PNG's header gives, read from its bytes. */
function pngSize(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  expect([...bytes.subarray(0, 8)]).toEqual(signature);
  // The first chunk is IHDR: its length (4 bytes), its type, then width and height.
  expect(bytes.subarray(12, 16).toString('latin1')).toBe('IHDR');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Every `<meta>` in a page's head, by its property or name. */
function metaTags(html) {
  const head = html.slice(0, html.indexOf('</head>'));
  const tags = {};
  for (const [tag] of head.matchAll(/<meta\b[^>]*>/g)) {
    const key = /\b(?:property|name)="([^"]+)"/.exec(tag)?.[1];
    const content = /\bcontent="([^"]*)"/.exec(tag)?.[1];
    if (key) (tags[key] ||= []).push(content);
  }
  return tags;
}

/** Every .html file under a directory, by its path from it. */
function htmlFiles(dir, from = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(full, from);
    return entry.name.endsWith('.html')
      ? [path.relative(from, full).split(path.sep).join('/')]
      : [];
  });
}

describe('the link-share picture (#70)', () => {
  it('APP-PAGE-051: the committed share picture, site/share.png, is a PNG of exactly 1,200 by 630 pixels and under 1 MB, read from its header bytes (#70)', () => {
    const file = path.join(ROOT, 'site', 'share.png');
    const bytes = readFileSync(file);
    expect(pngSize(bytes)).toEqual({ width: 1200, height: 630 });
    expect(statSync(file).size).toBeLessThan(1024 * 1024);
  });
});

describe('the link-share tags on the built site (#70)', () => {
  let dir;
  let pages;
  beforeAll(async () => {
    dir = path.join(mkdtempSync(path.join(tmpdir(), 'study-viz-share-')), '_site');
    await buildSite(dir);
    pages = htmlFiles(dir);
  }, 120_000);

  it('APP-PAGE-051: the site build puts the committed share picture at the site’s root, the same bytes (#70)', () => {
    const built = readFileSync(path.join(dir, 'share.png'));
    expect(built.equals(readFileSync(path.join(ROOT, 'site', 'share.png')))).toBe(true);
  });

  it('APP-PAGE-052: every page the site build writes carries every link-share tag once, og:url is its own address on the published site, og:image is the picture’s absolute https address and twitter:card is summary_large_image (#70)', () => {
    expect(pages.sort()).toEqual(['index.html', 'study.viz-app.html']);
    for (const page of pages) {
      const tags = metaTags(readFileSync(path.join(dir, page), 'utf8'));
      const one = (key) => {
        expect(tags[key], `${page}: ${key}`).toHaveLength(1);
        return tags[key][0];
      };
      expect(one('description').length, page).toBeGreaterThan(20);
      expect(one('og:type')).toBe('website');
      expect(one('og:site_name')).toBe('study.viz');
      expect(one('og:title').length).toBeGreaterThan(0);
      expect(one('og:description').length).toBeGreaterThan(20);
      expect(one('og:url')).toBe(SHARE_SITE + (page === 'index.html' ? '' : page));
      expect(one('og:image')).toBe(IMAGE);
      expect(one('og:image')).toMatch(/^https:\/\/.*share\.png$/);
      expect(one('og:image:width')).toBe('1200');
      expect(one('og:image:height')).toBe('630');
      expect(one('og:image:alt').length).toBeGreaterThan(10);
      expect(one('twitter:card')).toBe('summary_large_image');
    }
  });

  it('APP-PAGE-052: the tags come from one function, which escapes what it is given (#70)', () => {
    const tags = metaTags(shareTags({ path: 'a.html', title: 'A "b" & c', description: '<d>' }));
    expect(tags['og:title']).toEqual(['A &quot;b&quot; &amp; c']);
    expect(tags['og:description']).toEqual(['&lt;d&gt;']);
    expect(tags['og:url']).toEqual([`${SHARE_SITE}a.html`]);
  });
});
