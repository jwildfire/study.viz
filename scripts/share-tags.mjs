// The link-share tags (#70): what a chat or a post shows when a reader pastes
// a link to a page of the site. One function writes them for every page the
// site build writes, the app's page (scripts/site-lib.mjs::renderDemoAppPage)
// and the single file (scripts/build-app.mjs::renderAppHtml), so the two never
// differ but in their own address, title and description.
//
// The picture is site/share.png, made by `npm run share-image`
// (scripts/share-image.mjs) and copied to the site's root by the site build.
// Its address is the published site's, in full: a chat fetches it from there,
// never from beside the page.

/** The published site, with its trailing slash. */
export const SHARE_SITE = 'https://jwildfire.github.io/study.viz/';

/** The picture's file name, at the site's root and in site/. */
export const SHARE_IMAGE_FILE = 'share.png';

/** The picture's size, in pixels: the size the large link-share card asks for. */
export const SHARE_IMAGE_SIZE = Object.freeze({ width: 1200, height: 630 });

/** The site's name, as a share card names it. */
export const SHARE_SITE_NAME = 'study.viz';

/** What the picture shows, for a reader who cannot see it. */
export const SHARE_IMAGE_ALT =
  'The study.viz hex mark and wordmark beside a chart from the study.viz demo app.';

const escapeAttribute = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/**
 * The link-share tags of one page of the site, one to a line: the Open Graph
 * tags and the large-picture card. The page's own description tag is not
 * among them; the page keeps its own.
 * @param {Object} page The page.
 * @param {string} page.path The page's path under the published site, as '' for the root page or 'study.viz-app.html'.
 * @param {string} page.title The page's title.
 * @param {string} page.description What the page is, in a sentence or two.
 * @returns {string} The tags.
 */
export function shareTags({ path, title, description }) {
  const tags = [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', SHARE_SITE_NAME],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', `${SHARE_SITE}${path}`],
    ['property', 'og:image', `${SHARE_SITE}${SHARE_IMAGE_FILE}`],
    ['property', 'og:image:width', String(SHARE_IMAGE_SIZE.width)],
    ['property', 'og:image:height', String(SHARE_IMAGE_SIZE.height)],
    ['property', 'og:image:alt', SHARE_IMAGE_ALT],
    ['name', 'twitter:card', 'summary_large_image']
  ];
  return tags
    .map(([key, name, value]) => `<meta ${key}="${name}" content="${escapeAttribute(value)}">`)
    .join('\n');
}
