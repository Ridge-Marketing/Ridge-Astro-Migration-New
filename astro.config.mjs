import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import netlify from '@astrojs/netlify';
import tailwindcss from '@tailwindcss/vite';
import redirectEntries from './redirects.json';


// Map the legacy Gatsby redirects ({ fromPath, toPath }[]) to Astro
const stripSlash = (path) => (path !== '/' ? path.replace(/\/+$/, '') : path);
const redirects  = Object.fromEntries(
  redirectEntries.map(({ fromPath, toPath }) => [stripSlash(fromPath), toPath])
);

// Preview-mode posts get built (shareable, noindex) but stay out of the sitemap
let previewSlugs = [];
try {
  const res = await fetch(
    // _build busts the CDN / WP Engine REST cache (see fresh() in wp-client.ts)
    `https://cms.ridgemarketing.com/wp-json/wp/v2/posts?per_page=100&_fields=slug,acf.additional_blog_fields&_build=${Date.now().toString(36)}`
  );
  if (res.ok) {
    const posts  = await res.json();
    previewSlugs = posts
      .filter((p) => p.acf?.additional_blog_fields?.preview_mode)
      .map((p) => p.slug);
  }
} catch (err) {
  console.warn('[sitemap] could not fetch preview-mode slugs:', err.message);
}

export default defineConfig({
  site: 'https://ridgemarketing.com', // canonical host — www 301s to the apex
  output: 'static',
  adapter: netlify(),
  integrations: [react(), sitemap({
    // Same exclusions as the Gatsby sitemap plugin, plus preview-mode posts
    filter: (page) =>
      !page.includes('/lander/') &&
      !page.includes('/thank-you') &&
      !page.includes('/wrapped_2024/') &&
      !page.includes('/agency-overview/careers/') &&
      !previewSlugs.some((slug) => page.endsWith(`/blog/${slug}/`)),
  })],
  vite: {
    plugins: [tailwindcss()],
    // Dev equivalent of the /wp-content/uploads/* proxy in public/_redirects
    server: {
      proxy: {
        '/wp-content/uploads': {
          target      : 'https://cms.ridgemarketing.com',
          changeOrigin: true,
        },
      },
    },
  },
  image: {
    // i.vimeocdn.com: Vimeo poster frames used when a video has no CMS placeholder
    domains: ['cms.ridgemarketing.com', 'i.vimeocdn.com'],
  },
  redirects,
});