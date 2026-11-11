/**
 * CMS uploads → site-relative paths
 *
 * Raw WP media URLs (videos, SVGs, plain <img> fallbacks, background images)
 * are served from the site's own domain at /wp-content/uploads/*, which
 * Netlify proxies to the CMS (see public/_redirects; Vite proxies it in dev).
 * Same approach as the Gatsby site's searchAndReplaceContentUrls + proxy.
 */

export const CMS_ORIGIN   = 'https://cms.ridgemarketing.com';
export const UPLOADS_PATH = '/wp-content/uploads/';

// http(s):// or protocol-relative, optionally www
const CMS_UPLOADS_RE = /(?:https?:)?\/\/(?:www\.)?cms\.ridgemarketing\.com\/wp-content\/uploads\//g;

// Image CDN source URLs (/.netlify/images?url=https%3A%2F%2Fcms...). The CDN
// fetches a relative source through the site's own rewrites, so pointing it at
// the /wp-content/uploads/* proxy keeps the CMS host out of the page. Only
// matched after "/.netlify/images?url=", so encoded CMS URLs elsewhere (share
// links) stay absolute.
const CDN_CMS_SOURCE_RE = /(\/\.netlify\/images\?url=)https?%3A%2F%2F(?:www\.)?cms\.ridgemarketing\.com(?=%2Fwp-content%2Fuploads%2F)/gi;

/** Point image CDN sources at the /wp-content/uploads/ proxy (relative). */
export function rewriteCdnSources(input: string): string {
  return input.replace(CDN_CMS_SOURCE_RE, '$1');
}

/** Rewrite every CMS uploads URL in a string (HTML, JSON, CSS) to /wp-content/uploads/. */
export function rewriteCmsUploads(input: string): string {
  return rewriteCdnSources(input.replace(CMS_UPLOADS_RE, UPLOADS_PATH));
}

/** Turn an absolute CMS uploads URL into the site-relative, proxied path. */
export function toUploadsPath(url: string): string {
  return url.replace(CMS_UPLOADS_RE, UPLOADS_PATH);
}

// href="https://cms.ridgemarketing.com/..." inside WYSIWYG content (blog posts,
// service bodies) — page links that should stay on this site.
// The origin plus its optional trailing slash is swapped for "/", so a bare
// origin link becomes the homepage rather than an empty href.
const CMS_HREF_RE = /href=(["'])(?:https?:)?\/\/(?:www\.)?cms\.ridgemarketing\.com(?:\/|(?=\1))/g;

/** Rewrite links to CMS pages into site-relative links. */
export function rewriteCmsLinks(input: string): string {
  return input.replace(CMS_HREF_RE, (_match, quote) => `href=${quote}/`);
}

/** Turn a site-relative uploads path back into an absolute CMS URL. */
export function toCmsUrl(url: string): string {
  return url.startsWith(UPLOADS_PATH) ? `${CMS_ORIGIN}${url}` : url;
}
