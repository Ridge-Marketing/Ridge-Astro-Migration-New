# Ridge Marketing: Gatsby → Astro Migration

Astro rebuild of ridgemarketing.com, ported from the Gatsby site. Content comes
from headless WordPress at `https://cms.ridgemarketing.com` (REST + ACF).
Deployed on Netlify.

- Gatsby source (reference only): `~/Documents/GitHub/Ridge`
  - Layouts: `Ridge/src/layouts/layouts/` (+ `auditLander/`, `ppcLander/` subdirs)
  - API functions: `Ridge/src/api/`
- WordPress theme (ACF definitions live here):
  `~/Local Sites/ridge-marketing-2022/app/public/wp-content/themes/headless`
  — see "ACF field groups" below.
- This repo was re-created 2026-06-11 after `.env` leaked into the old repo's
  history. `Ridge-Astro-Migration-OLD-HISTORY-CONTAINS-SECRETS.git` is archived
  and superseded; never push from it.

## Commands

```bash
npm run dev        # astro dev
npm run devFresh   # astro dev --force (clears Vite dep cache)
npm run sync       # astro sync (regenerate types)
npm run build      # astro build
npm run preview
```

## Environment

Secrets are read at request time via `getSecret()` from `astro:env/server`
(not frozen at build). Required in `.env` locally and in Netlify env:

| Var                | Used for                                              |
| ------------------ | ----------------------------------------------------- |
| `WP_AUTH`          | `username:application_password` → Basic auth to WP   |
| `SENDGRID_API_KEY` | All `sendgrid-*` form endpoints                       |
| `WP_SHEET_URL`     | Google Sheet logging endpoint                         |
| `VERIFY_GATSBY`    | Shared secret for the sheet endpoint                  |
| `HOLIDAY_EMAILS`   | Emails allowed to order on `/holiday-gift/` (JSON array or comma list) |

**Claude: never read, grep or edit `.env`** — hand the user the line to paste.

`SENDGRID_API_KEY`, `WP_AUTH` and `VERIFY_GATSBY` were exposed in the old repo
and must be rotated. There is no `.env.example` in this repo yet.

---

## Stack changes

| Concern                    | Gatsby (old)                        | Astro (new)                                                  |
| -------------------------- | ----------------------------------- | ------------------------------------------------------------ |
| Framework                  | Gatsby v5                           | Astro v5 (`output: 'static'`, API routes `prerender = false`) |
| Data source                | `gatsby-source-wordpress` (GraphQL) | WP REST API + ACF REST (`src/lib/wp-client.ts`)              |
| Images                     | `gatsby-plugin-image`               | `astro:assets <Image>` via `@astrojs/netlify` adapter        |
| Image transforms (islands) | n/a                                 | `src/lib/netlify-image.ts` (manual `/.netlify/images?url=…`) |
| Routing                    | `gatsby-node.js` + templates        | `src/pages/**/[...slug].astro` with `getStaticPaths`         |
| Styling                    | Tailwind                            | Tailwind v4 via `@tailwindcss/vite`                          |
| Interactivity              | React everywhere                    | Astro + React islands (`client:load` / `client:visible`)     |
| Color theming              | ThemeContext (React)                | `<style is:global define:vars={...}>` in `Layout.astro`      |
| Form handling              | Forms.js                            | React islands in `src/components/global/Form*.tsx`           |
| Redirects                  | gatsby-node                         | 217 legacy redirects loaded from `redirects.json` in `astro.config.mjs` |

---

## Repo map

```
src/
  pages/
    index.astro              # front page (WP page_on_front, via getFrontPage)
    [...slug].astro          # WP pages (catch-all, excludes front page)
    blog/index.astro         # post index → BlogIndex.tsx island
    blog/[...slug].astro     # single post
    project/[...slug].astro  # single project (ProjectHeader)
    service/[...slug].astro  # single service (ServiceHeader)
    lander/[...slug].astro   # PPC landers (getLanders, isB2B check)
    404.astro
    api/*.json.ts            # form endpoints → URLs are /api/<name>.json
  components/
    FlexibleLayouts.astro    # ACF flexible content dispatcher
    global/                  # Layout, Head, Header*, Footer, Section, Container,
                             # WpImage, FlexibleMedia, ResultCard, ServiceHeader,
                             # Form*.tsx islands
    layouts/                 # one component per ACF fc_layout
      ppcLander/             # PPC lander (CMO) components — raw snake_case props
    blog/                    # BlogIndex.tsx, PostNav, BlogCardHome, SeoPopup.tsx
  lib/
    wp-client.ts             # all REST fetchers + caches + helpers
    wp-types.ts              # TS interfaces for WP payloads
    layout-map.ts            # ACF fc_layout name → component name
    parser.ts                # shortcode → HTML span replacement
    theme.ts                 # text/text_links/padding/bg class snippets
    netlify-image.ts         # CDN URL builder for React islands
  styles/global.css
```

---

## Data layer (`src/lib/wp-client.ts`)

- **All build-time fetches.** No client-side WP calls.
- **REST responses are cached by URL** at Cloudflare (max-age 600) and again
  at WP Engine, which outlives that — a build right after an edit used to get
  pre-edit content. `fresh()` in `wp-client.ts` appends a per-build
  `_build=<id>` to every WP fetch except `/wp/v2/media` (hundreds of lookups;
  busting those trips 429s). `astro.config.mjs`'s preview-slug fetch does the
  same.
- **Cached fetchers** (memoized, one fetch per build): `getPages`, `getPosts`,
  `getServices`, `getProjects`, `getLanders`, `getGlobalSettings`. Media
  resolution and `getProjectById` / `getServiceById` are cached in Maps by ID.
  Caching matters — WP rate-limits (429).
- `fetchJSON` / `fetchAllPaginated` go through `fetchWithRetry`, which
  retries 429/502/503/504 **and network errors** with exponential backoff
  (6 attempts, 2s→32s — shorter budgets lose to WP Engine's rate-limit window,
  and a 504 burst on Netlify outlasted 5);
  pagination follows `X-WP-TotalPages`. `getMenus`, `getMenuItems` and
  `getOptionsPage` are cached too — the header/footer call them on every page.
- **CMS host never appears in image URLs.** `/wp-content/uploads/*` is
  proxied to the CMS (`public/_redirects`, 200 rewrite), and the middleware
  rewrites raw upload URLs to it. Netlify's image CDN follows the site's
  rewrites, so `/.netlify/images?url=` sources are made relative too
  (`rewriteCmsUploads` for Astro's `<Image>`, `toUploadsPath` in
  `netlifyImg` for islands); tested byte-identical to the absolute form.
  Build-time `getImage()` still gets the absolute URL (`toCmsUrl`).
- **Page links are NOT rewritten inside island props.** The HTML link rewrite
  only touches `href="…"` attributes, so URLs passed to a React island as data
  stay absolute CMS links. Convert them in the `.astro` parent before passing
  them down: `Header.astro`'s `relativizeLinks` does this for `MobileMenu`, whose
  links used to point at `cms.ridgemarketing.com`.
- Remote image sizing goes through `src/lib/remote-size.ts` (cached + retried)
  from `WpImage.astro`; never use `<Image inferSize>` directly — one 429 there
  fails the build. Unmeasurable images fall back to a plain `<img>`.
- **Auth**: `WP_AUTH` → Basic auth for endpoints that need it (menu items,
  private posts). `getServiceById` is authenticated and returns `null` on
  failure — a private service post (401) used to kill the `/results` build.
- **Global settings**: custom endpoint `/wp-json/options/all`.
  `getGlobalSettings()` normalizes its ACF image arrays (`{ url, alt }`) to
  `{ source_url, alt_text }` like `resolveImage()` — logos, favicon, footer
  social icons. It used to emit `{ sourceUrl, altText }`, which no consumer
  read, so the header logo and the social links (whose only content is the
  icon) lost their alt text and accessible names.
- **REST only** — no WPGraphQL. Any ACF group the site renders needs
  "Show in REST API" on. The "AI Audit" group (`group_6984afb3574b1`: `hero`,
  `form_text`, `two_column_content`, `steps`, `pricing`, `stats`, `logos`,
  `callout`) is read from `acf` on lander 8212 (`/lander/audit/`) and page 8682
  (`/visibility-audit/`) → `components/layouts/auditLander/`; each route only
  renders it when `acf.hero` is present. Exposed over REST since 2026-11-04;
  `/visibility-audit/` now matches production heading-for-heading.
- `resolveImage()` also accepts ACF image arrays (`{ ID, url, alt, width,
  height }`), which some fields return over REST (menu icons, AI Audit).
- **Image resolution**: ACF image fields are integer IDs. Always pass through
  `resolveImage(field)` → `{ source_url, alt_text, width, height } | null`.
  Pre-resolve arrays with `Promise.all()` in frontmatter.
- **Path helpers**: `extractPath(link)` strips the WP origin;
  `convertCMSLink(url)` strips CMS hostnames to relative paths.
- **Key transform**: `transformKeys(obj)` walks objects snake_case → camelCase.
  `snakeToCamel` collapses `__` → `_` first (keys like `component__button`).
  `FlexibleLayouts.astro` runs this on each block's content/settings, so layout
  components see `layoutContent.imagePosition`, not `image_position`.

### ACF field groups (where they're defined)

Defined as ACF Local JSON in the WP theme (a Local by Flywheel site, not a
git repo): `~/Local Sites/ridge-marketing-2022/app/public/wp-content/themes/headless/acf-json/group_*.json`.
Read a group's JSON for the authoritative field names, types and choices
instead of guessing from REST output.

| File                        | Group                        | Location            |
| --------------------------- | ---------------------------- | ------------------- |
| `group_61796b6635ff4`       | Flexible Layouts (`acf.layouts`) | page, service, project, lander |
| `group_617958a233e77`       | Layouts & Components Master  | post (clone source) |
| `group_629a5cea1876d`       | Page Settings                | page                |
| `group_62cc70b8d6ca0`       | Page Header                  | page, lander, …     |
| `group_phresponsive001`     | Page Header Responsive       | page, lander        |
| `group_62ab58f986c10`       | Home Hero (old)              | front_page          |
| `group_homehero2026`        | Home Hero 2026               | page 9630           |
| `group_62ac88fe2a971`       | Global Settings              | options page        |
| `group_62ac8ac0a459f`       | Services Page Header         | service             |
| `group_62ac9e8040e9d` / `group_62aca0e359a28` | Project Information / Header | project |
| `group_63a5e4bdb378d` / `group_63ab141beb68f` | Portfolio Project / Header | portfolio |
| `group_62ac837ec8336`       | Reviews Fields               | review              |
| `group_62bdc4d45a38a`       | Menu Items                   | nav menu items      |
| `group_62fd1460101db`       | Users                        | users               |
| `group_66350f076e5b3`       | Blog Fields                  | post                |
| `group_68e564368f4e5`       | Landing Pages (REST off)     | lander              |
| `group_69446878313aa`       | PPC 2026                     | lander 7895         |
| `group_6989ffe558d3f`       | PPC 2026 (CMO Focus)         | lander 8465         |
| `group_6984afb3574b1`       | AI Audit                     | 8212, 8682          |
| `group_6b11b5f3195ae`       | HOLIDAY GIFT ORDER FORM (JSON missing `hero`, `contact_info`) | page 10319 (`/holiday-gift/`) |

- `functions.php` (theme) has the `acf/load_field_group` filter that forces
  `show_in_rest` on AI Audit and PPC 2026, plus the `/wp-json/options/all`
  route and the `acf` REST field on `nav_menu_item`.
- `inc/mcp-acf-sync.php` registers MCP abilities `rm/sync-acf` (import
  acf-json into the DB), `rm/acf-dedupe`, `rm/acf-cleanup-fields`,
  `rm/layouts-audit`. Editing a JSON file locally doesn't change production
  until it's deployed and synced.

### WP REST data shape / gotchas

- ACF image fields → integer media IDs (resolve via `/wp/v2/media/{id}`).
- ACF relationship fields (e.g. `services.service`) → integer post IDs. Resolve
  via `getServiceById(id)` / `getProjectById(id)` or a map from `getServices()`.
- Layouts live at `page.acf.layouts`. Block shape:
  `{ acf_fc_layout, layout__<name>: { layout__content, layout__settings } }`.
  `extractLayoutData` in `FlexibleLayouts.astro` also normalizes dashed names
  like `two-col_image__text`.
- Headers are flat, not wrapped: `acf.page_header`, `acf.project_header`,
  `acf.portfolio_header`, `acf.page_header_responsive`, `acf.layout__home_hero`.
  Routes wrap them manually:
  `{ layoutContent: acf.page_header.layout__content, layoutSettings: acf.page_header.layout__settings }`.
- **Front page hero**: the "Home Hero 2026" group sits at the top level of the
  front page's acf as `layout__content` / `layout__settings` (→
  `HomeHero2026.astro`). `acf.layout__home_hero` is the old cycling hero, used
  only as a fallback. The front page is whichever page links to `/`
  (currently "Home Page - 2026", id 9630).
- **Page Header Alt**: pages using the `page-alt.php` WP template (e.g.
  barn-of-brands) render `PageHeaderResponsive` instead of `PageHeader`.
- Project carousel image: `project.acf.images.carousel_feature` (media ID).
- Yoast SEO is under `yoast_head_json` on every record.
- ACF `true_false` fields are a literal `false`, not absent — guard accordingly.
- ACF taxonomy fields are **term IDs** over REST (`taxonomy: [4448]`), where
  GraphQL gave `{ id, name }`. Match on ID (see `PostCards.astro`, which
  silently showed the newest posts everywhere when it matched on `.name`).
- **WP strings are HTML-encoded** (`title.rendered`, Yoast title/description/
  schema: `Dun &amp; Bradstreet`, `[&hellip;]`). Astro escapes again, so
  rendering one as text or an attribute shows the entity literally. Either
  `set:html` it, or run `decodeEntities()` / `decodeDeep()` from
  `src/lib/entities.ts` first (`Head.astro` decodes all Yoast data). After a
  build, grep `dist` for `&amp;amp;` / `&#38;#` outside JSON data attributes.
- WP returns 403 without a User-Agent (e.g. bare `urllib`) — send `User-Agent: curl/8`.

---

## Routing model

Catch-all routes call `getStaticPaths` at build with slug-only params:

```ts
export async function getStaticPaths() {
  const all = await getProjects();
  return all.map((project, i) => {
    const slug = extractPath(project.link)
      .replace(/^\/project\//, '').replace(/^\/|\/$/g, '');
    return {
      params: { slug: slug || undefined },
      props: {
        project,
        prevSlug: extractPath(all[(i - 1 + all.length) % all.length].link),
        nextSlug: extractPath(all[(i + 1) % all.length].link),
      },
    };
  });
}
```

---

## Layout system

1. ACF flexible content arrives at `acf.layouts`.
2. Route hands it to `<FlexibleLayouts layouts={…} />`.
3. `FlexibleLayouts.astro` looks up each block's `acf_fc_layout` in
   `layout-map.ts`, then dispatches to a **statically imported** component
   (Astro can't dynamic-import `.astro` by string).
4. Each layout component takes `{ layoutData: { layoutContent, layoutSettings } }`.

### Adding a new layout — checklist

1. Find the Gatsby source: `Ridge/src/layouts/layouts/<Name>.js`.
2. Check the real data shape from WP:
   ```bash
   curl -sH "User-Agent: curl/8" \
     "https://cms.ridgemarketing.com/wp-json/wp/v2/<type>?per_page=100" \
     | python3 -c '...scan for acf_fc_layout==<name>...'
   ```
3. Create `src/components/layouts/<Name>.astro`:
   ```astro
   ---
   import Section from '@/components/global/Section.astro';
   import Container from '@/components/global/Container.astro';
   import { theme } from '@/lib/theme';
   import { parser } from '@/lib/parser';
   import { resolveImage } from '@/lib/wp-client';

   interface Props { layoutData: { layoutContent: any; layoutSettings: any; }; }
   const { layoutData } = Astro.props;
   const content  = layoutData.layoutContent  || {};
   const settings = layoutData.layoutSettings || {};
   // resolve any media IDs in parallel here
   ---
   <Section settings={settings}>
     <Container container={settings.containerWidth}>
       …
     </Container>
   </Section>
   ```
4. Register: import + add to the `layoutComponents` map in `FlexibleLayouts.astro`.
5. Verify the mapping in `layout-map.ts` (both snake_case fc_layout key and
   PascalCase legacy key).

### Conventions

- **Alt text**: pass the CMS alt (`image.alt_text`) on every content image,
  hero/header backgrounds included; `alt=""` only when the CMS has none or
  the image sits next to the same text (menu icons, button arrows).
  Exceptions where Gatsby built alt from a field (and the media-library alts
  are worse): `ProjectBlocks` logos = `${title} logo`, `TeamGrid` photos =
  member name, `PostCards` = the post's featured image alt even when the
  square image shows. Gatsby's blog post hero was a hardcoded
  `featured image`; Astro uses the CMS alt, falling back to that string.
  To audit against production, compare alts per image filename across
  all sitemap pages, skipping placeholder imgs by **attribute**
  (`\sdata-wp-placeholder`), since the main img's onload text mentions it.

- `Section` for the top-level wrap (padding, bg color, anchor IDs).
- `Container` for width (`default | slim | mini | none`).
- `parser(html)` on any text that may contain `[accent]`, `[b]`, `[h2]`, etc.
- `WpImage` wraps the img in a `relative overflow-hidden` div (blur
  placeholder). For an image that must fill its parent's height
  (`h-full object-cover` in a grid/flex cell), pass `divHeight="h-full"` too,
  or the img stops at its natural height (`StepsWithCard`, `BlogCardHome`).
- `<WpImage src={...} alt={...} />` for resolved WP media in `.astro` files —
  defaults `quality=80`, widths `[400,800,1200,1600,3000]`,
  `sizes='(max-width: 640px) 100vw, (max-width: 1024px) 80vw, (max-width: 1600px) 1200px, 3000px'`.
- Dynamic positioning/measuring (overhang masks, portfolio bg) → tiny inline
  `<script>` blocks, not React islands.
- `ppcLander/` components take **raw snake_case** ACF props (no
  `transformKeys`), except when reusing `layoutData`-style components, which get
  `transformKeys` applied by the wrapper.
- Vertically align `=` in groups of 2+ consecutive declarations.

---

## React islands

Use when a feature needs client state (filters, modals, carousels, forms).

- `XyzWrapper.astro` resolves all WP data at build time (image IDs → URLs), then
  renders `<Xyz client:load … />` with plain serializable props.
- `Xyz.tsx` receives URLs, not WP image objects.
- Images inside islands: `netlifyImg(url, { widths, quality })` from
  `src/lib/netlify-image.ts` for plain `<img>` tags. Astro's `<Image>` doesn't
  work in `.tsx`.
- Never import `.astro` components into `.tsx` — they're server-only.

---

## Header

`Header.astro` follows Gatsby's `.header-color`: white pages get a white
header; a black header is `bg-black/70` on fixed-position pages but solid
`bg-black` when sticky (`headerPosition="sticky"`: B2B and audit landers,
`/visibility-audit/`).

## Color theming

Per-record accent/secondary colors flow as `Layout` props:

```astro
<Layout accentColor={acf.accent_color} secondaryColor={acf.secondary_accent}>
```

`Layout.astro` sets them as CSS custom properties on `<html>`
(`style="--accentColor: …; --secondaryColor: …"`), and the global rules in
`global.css` read them (`.accent-text { color: var(--accentColor, #A9CF38) }`),
so `accent-text` works in every component on the page (Gatsby's ThemeContext
did this site-wide). Don't re-declare the vars in a component's scoped
`<style define:vars>` — scoped rules only reach that component's own elements.

Selectors that target child components need `is:global` or `:global(.cls)` —
otherwise Astro scopes them with `[data-astro-cid-…]`. This is the #1 cause of
"my styles don't apply".

`is:global` CSS ships with **every page of the route that imports the
component**, not only pages that render it (`[...slug].astro` imports the AI
Audit wrapper, so all WP pages got its styles). Never put page-level rules
like `main { overflow: hidden }` there — that one broke `position: sticky`
site-wide (Barn of Brands slider). Gate them on a marker instead:
`main:has([data-clip-main])` in `global.css`, with
`<span hidden data-clip-main>` in the PPC CMO and AI Audit wrappers.

## Container

`container` is an `@utility` in `global.css` that reproduces Gatsby's
tailwind.config container, measured on production at 380–1700px:

| Viewport | max-width | padding (plain `container`) |
| -------- | --------- | --------------------------- |
| < 640    | 100%      | 1.5rem                      |
| ≥ 640    | 640px     | 1.5rem                      |
| ≥ 700    | 700px     | 0                           |
| ≥ 930    | 930px     | 1.5rem (Gatsby: 0; was flush to the edge) |
| ≥ 1280   | 1280px    | 3rem                        |

It's layered, so utilities on the same element win, as in Gatsby —
`Container.astro` adds `px-4`, which gives every `<Container>` 16px gutters.
Its declarations follow Tailwind's built-in per-breakpoint steps, so they
override them at every width. Don't reintroduce an unlayered `.container`
rule — one with `xl:!pl-12` forced 48px gutters everywhere and was the cause
of most "content is narrower than production" bugs.

- Gatsby's `Container` falls back to **slim** when `container` is undefined.
  Six Gatsby layouts pass `settings.containerWidth` but never query it in
  GraphQL, so production always renders them slim whatever the CMS says:
  BrandingCards, ButtonRow, FrequentlyAskedQuestions, TwoColIconText,
  TwoColImageList, TwoColImageText. Their Astro ports hard-code `slim`.
- Same story for **HomeHero2026**: Gatsby never queried its `layoutSettings`,
  so production's Section has no padding or background. The CMS's
  `padding.top: standard` made the Astro hero 80px taller; the port pins
  padding to none and the Section to transparent. Note Gatsby's Section never
  applies its `py-12` default (padding comes only from settings), while
  Astro's adds `py-12` when settings have no padding.
- Bare `container` divs in Gatsby code (header, slider inner, mobile menu,
  blog nav) have no `px-4`; ports keep that exactly. The footer uses
  `Container` (so it has `px-4`), and the blog post hgroup/article are capped
  at `max-w-[900px]`.
- Tailwind 3 and 4 order conflicting utilities differently (`xl:ml-9 xl:ml-14`
  resolved to ml-9 in Gatsby, ml-14 in TW4). When a port has two values for
  the same property, keep the one production renders.
- To check a page against production, compare `getBoundingClientRect()`
  left/width of every h1–h3 on both at the same viewport; most of the site now
  matches to the pixel.

## Tailwind v4 gotchas

- `@source inline()` must be a **single line** — multi-line strings throw
  "Unterminated string":
  ```css
  @source inline("bg-rm-green bg-rm-pale-grey text-rm-green text-rm-white");
  ```
- `@custom-variant` names can't start with `-`. Use `max-lg`, not `-lg`.
- `bg-opacity-*`, `border-opacity-*`, `text-opacity-*` don't exist in v4 (ported
  Gatsby classes silently go solid). Use the slash form: `bg-black/70`.
- **`hover:` only applies on devices that can hover** in v4 (wrapped in
  `@media (hover: hover)`); v3 applied it everywhere. Anything Gatsby revealed
  on hover (opacity-0 → 100) got iOS's "first tap = hover, second tap = click"
  for free; in v4 the first tap goes straight through the invisible link. For
  tap-to-reveal, use the `group-hover-any:` variant (ungated, in `global.css`),
  as `ProjectBlocks` does.
- **Classes typed into ACF "classes" fields** (e.g. `bg-[#EFEEEE] mt-24` with
  background "custom") don't exist in source, so Tailwind won't generate them.
  They're listed in the second `@source inline()` in `global.css` (Gatsby used
  `safelist`). When an editor's class doesn't apply, add it there.
- Don't add breakpoints for one-off prefixes — every `--breakpoint-*` also adds
  a `.container` max-width step. Use `@custom-variant` (see `600:`).
- `@utility` works for extending built-ins (see `container`); keep other
  custom classes as plain CSS.
- Arbitrary values like `1280px`, `[18px]` trip the `suggestCanonicalClasses`
  lint. Cosmetic.

---

## Forms & API routes

All in `src/pages/api/`, `prerender = false`, named `*.json.ts`:
`sendgrid-basic-contact`, `sendgrid-careers`, `sendgrid-cta-contact`,
`sendgrid-seo-popup`, `sendgrid-landers`, `sendgrid-ppc-hero`,
`sendgrid-holiday-gift`, `google-sheet`.

- **Google Sheet logging**: every form (incl. SeoPopup) POSTs `{message}` to
  `/api/google-sheet.json` before its SendGrid call (non-blocking, Gatsby
  parity). Each payload carries a `source` label: `'Contact Page Form'`,
  `'CTA Form'`, `'Careers Form'`, `'2026 PPC Lander Form'`, `'SEO Popup'`.
  Careers adds `type: 'careers'` (separate sheet tab, routed WP-side by
  `ridge_get_data_to_add_to_sheet`) and strips `resume`. SeoPopup adds a joined
  `name` (and logs to the sheet, unlike Gatsby).
- SendGrid rejects an empty `cc: []` — omit the field instead.
- **Security headers** (X-Frame-Options DENY, nosniff, X-XSS-Protection,
  Referrer-Policy same-origin, HSTS) are set on `/*` in `netlify.toml`.
  Gatsby got them implicitly from `gatsby-plugin-netlify`; the Astro adapter
  adds none, so don't drop that block. Netlify applies them to static files,
  not to API function responses.
- Don't add an `/api/* → /.netlify/functions/:splat` redirect to
  `netlify.toml`; a stale one previously hijacked every form POST.

---

## Holiday Gift page (`/holiday-gift/`, page 10319)

`[...slug].astro` renders `components/layouts/holidayGift/HolidayGiftLanderWrapper.astro`
instead of the page header + layouts (sticky black header, like
`/visibility-audit/`). The page is **private** in WP, so its `acf` only comes
back on authenticated requests. Design: Figma "Holiday Lander 2026"
(desktop node 11424:2647, mobile 11424:3601).

Sections, in wrapper order (each renders only if its ACF group is set):

| ACF field      | Component                     | Notes |
| -------------- | ----------------------------- | ----- |
| `hero`         | `HolidayGiftHero.astro`       | Desktop/mobile images; text vertically centered. Mobile adds a translucent dark box behind the h1 |
| `form`         | `HolidayGiftForm.astro`       | `intro`, product `gallery` (static `WpImage`s switched by an inline script), and the order form box |
| `gallery`      | `HolidayGiftPeople.astro`     | Photo strip, 3 across below `lg`, 6 on desktop. Each opens an inline-script lightbox (grey `#dfe3e4` behind images, capped at natural size — uploads are ~450×612) |
| `size_chart`   | `HolidayGiftSizeChart.astro`  | `chart` image, `chart_subtext` (textarea, under the image), `text` WYSIWYG. `<small>` in `text` is styled by child selectors (half size, min 15px) |
| `contact_info` | `HolidayContactInfo.astro`    | WYSIWYG string; H2/P theme styles applied with `[&_h2]:` child selectors |

- ACF WYSIWYG over REST has **no `<p>` tags**, just `\r\n` — use
  `whitespace-pre-line`, and style CMS markup with literal `[&_tag]:`
  classes (Tailwind can't see classes built at runtime).
- **acf-json is out of sync**: `group_6b11b5f3195ae.json` lacks `hero` and
  `contact_info` (added in the DB). Don't sync it as-is — it would delete
  them. Add fields in WP admin, or export the group first.

### Order form (`global/FormHolidayGift.tsx`)

- Built like the other `Form*.tsx` islands (FormFields, error box, shared
  button). Sizes 3XS–5XL are hardcoded to match the chart.
- Invite links prefill name/email: `/holiday-gift/?email=…&full_name=…`
  (`setValue` in a `useEffect`, plus `filled` to keep the labels up).
  `FormFields` `Input` also takes `prefilled` (→ `defaultValue`; never
  `value`, which made every input on the site read-only).
- Submit flow: `/api/sendgrid-holiday-gift.json` first. It checks the
  allow-list (unlisted → `403 { notApproved }`, nothing sent or logged).
  If approved, the form POSTs to `/api/google-sheet.json` with
  `type: 'holiday-gift'` (logged even if the email failed). The theme's
  `ridge_google_sheet_connect` writes it to the "Holiday Gift Orders" tab
  (or `SHEET_NAME_HOLIDAY`).
- Success: the order is saved to localStorage (`holidayGiftOrder`) and the
  form is replaced by `OrderRecap` (size, ship-to, email). Return visits
  show "You've already placed your order on …" — client-side only, not a
  real duplicate check.
- Help contact everywhere is `aquincy@ridgemarketing.com`.

### Endpoint (`api/sendgrid-holiday-gift.json.ts`)

- Plain (template-less) text + HTML email. Recipients are hardcoded in the
  file: **currently `dev@ridgemarketing.com` only for testing** — the
  real `to`/`cc` (aquincy, rquincy, dev, chase) are commented out. Switch
  before launch.
- `HOLIDAY_EMAILS` parsing is tolerant: JSON array, quoted JSON, smart or
  escaped quotes, or a plain comma/space/newline list all work; matching is
  case-insensitive. Each request logs
  `[sendgrid-holiday-gift] HOLIDAY_EMAILS: N chars, M emails parsed`
  (counts only). Netlify stores the value literally and functions only see
  changes after a **redeploy**; the var needs the Functions scope.

## PPC landers

`src/pages/lander/[...slug].astro` mirrors Gatsby's `lander.js`:
`b2b-marketing-agency` → `PPCLanderWrapperCMO.astro`, `audit` →
`AuditLanderWrapper`, every other lander → `PageHeader` + `FlexibleLayouts`
(the full-service-digital-marketing landers). Preview landers are excluded
from the build entirely.

- Components: `PPCHeroCMO` (mobile) + `PPCHeroCMODesktop` with
  `PpcHeroQuickForm` / `PpcHeroEmailCapture` islands, `PPCTwoColContentCMO`,
  `PPCQuotesCMO` (review IDs via `getReviewById`), `PPCApproach` +
  `PpcApproachDiagram` island (hardcoded copy, same as Gatsby), `PPCAudit`,
  `PPCCaseStudies` + slider island. The wrapper also reuses
  `PpcProjectSliderWrapper` / `AuditStats` / `PpcForm` via `transformKeys`.
- Hero email prefills the main form via sessionStorage `ppcPersistEmail` + a
  `ppc-prefill` CustomEvent (`FormLander2026.tsx` listens).
- `hero_cmo` fields: `heading_desktop`, `sub_heading_desktop`,
  `background_image_mobile/tablet/desktop`, `carousel`, `video_fallback`.
  Mobile hero = 3 responsive bg images + logo CSS marquee; desktop renders
  heading + `video_fallback` as a second source. `--shadow-cmocard` lives in
  `global.css`.

---

## Blog

- `blog/index.astro` → `BlogIndex.tsx` (`client:load`); `PostCards.astro` layout
  for post cards; `PostNav.astro` prev/next; `SeoPopup.tsx` 3-step modal.
- Blog hero image: `https://cms.ridgemarketing.com/wp-content/uploads/2022/07/blog-hero.png`.
- **Preview mode** (`acf.additional_blog_fields.preview_mode`): preview posts
  ARE built (shareable URL) but get `noindex` and no Yoast head (`noindex` prop
  on `Layout.astro`), are filtered from the blog grid / PostCards, are skipped
  by prev/next nav, and are excluded from the sitemap.
- **Sitemap**: `astro.config.mjs` fetches preview slugs at config load; the
  filter also excludes `/lander/`, `/thank-you`, `/wrapped_2024` (Gatsby parity).

---

## SEO / head

- `Head.astro` renders Yoast's `yoast_head_json`. Yoast builds every URL on
  the CMS host, so canonical, og:url, twitter:url, og:image and the JSON-LD
  schema are mapped to `Astro.site` (`https://ridgemarketing.com`, the apex;
  www 301s to it). Keep them absolute — the uploads middleware would make a
  bare CMS uploads URL relative, and crawlers need full URLs for og:image.
- **Posts live at a different path than WP's permalink**: WP serves them at
  `/<slug>/`, the site at `/blog/<slug>/` (Gatsby's post.js prefixed `/blog`).
  `postPath(post)` in `wp-client.ts` is the one place post URLs are built
  (route, prev/next, PostCards, blog index). `postSeo(post)` moves the post's
  Yoast data onto that URL — canonical, og:url/twitter:url, every schema
  `@id`/`url` — and adds the Blog level to the BreadcrumbList (Home > Blog >
  Post). Without it all 59 posts pointed at 404s/redirects. Any other record
  served off its WP permalink needs the same treatment. Check after builds:
  every `dist/**/index.html` canonical should equal
  `https://ridgemarketing.com` + its path.
- Canonical / og:url only render when Yoast provides them, so noindex pages
  (`noindex` prop on `Layout`: preview posts, thank-you, 404) get just a
  title + robots noindex.
- **Social image fallback**: pages with no Yoast social image (home,
  privacy, barn-of-brands, the b2b AI service page — also missing on
  production) get `DEFAULT_OG` in `Head.astro`, the barn illustration.
  `twitter:image` falls back to `og:image`; width/height/alt are emitted.
  Keep `DEFAULT_OG` a JPG/PNG: X, Facebook and LinkedIn don't render SVG
  social images.
- Twitter tags use `name="twitter:…"` (X's spec). They were `property=`,
  which validators/SEO crawlers report as a missing `twitter:card`; Gatsby's
  page template emitted `name=`.
  Better still, set the image in Yoast (per page, or the site default).
- `public/robots.txt` matches the Gatsby-generated one (allow all, sitemap
  index, apex host).

## Status

Build: 106 pages + `404.html`, zero unrecognized layouts (108 before the
2026-11-11 retirements).
Every URL in production's sitemap (98) is built, and `dist/sitemap-0.xml`
matches it 1:1 on the apex host. The extra routes are landers and thank-you
pages, which the sitemap filter excludes on purpose.

**Routes ported:** `/`, `/[...slug]`, `/blog`, `/blog/[slug]`,
`/service/[slug]`, `/project/[slug]`, `/lander/[slug]`, `/404`, and the four
thank-you pages (`/thank-you/`, `/thank-you-landers/`,
`/thank-you-marketing-dream/`, `/thank-you-audit/`) — identical in Gatsby, so
they all render `components/global/ThankYou.astro` (noindex). The 404 is
Gatsby's Finley page + `FooterMenu`.

**Layouts ported (~65):** PageHeader, PortfolioHeader, ProjectHeader, HomeHero,
TextBlock, TwoColImageText, TwoColBreakoutImageText, TwoColBreakoutImageHeading,
TwoColTextQuote, TwoColTextQuoteCard, TwoColIconText, TwoColImageList,
TwoColTextForm, TwoColContentPpc, FullWidthImage, FullWidthImageText,
FullWidthImageVideoText, FullWidthImageGallery (CSS marquee), IconTextBoxes,
ExpandableIconBoxes, BulletsWithImage, LogoCloud, Quotes, Results, ResultsMixed,
ResultsTextBlock, ResultsImage, PostCards, ProjectBlocks, FlexibleProjectBlocks,
ProjectPortfolio, QuarterImageText, VerticalSlider, CtaForm, CareersForm,
PpcForm (+ FormLander2026.tsx), PpcProjectSlider (island + wrapper),
AuditStats, AuditCard, StepsWithImages, StepsWithCard, LineBreak, BrandingCards,
ButtonRow, ContactFourSquare, FrequentlyAskedQuestions, TeamGrid,
FeaturedProjectsCarousel, FeaturedProjectsGridDev, MediaBlocks, VideoPlayer,
TextVideoOverhang, ImagesTopAlignedText, PullquoteImage, ImageCarousel,
CtaFooterPpc, plus (Oct 2026, from Gatsby's Jul–Aug work) TwoColTextText,
TwoColTextList, FullWidthVideoText, CaseStudies, FeaturedCampaigns,
BarnOfBrands, LogoCarousel, HomeHero2026, PageHeaderResponsive. Quotes has
the `alternate_style` variant.

**Skipped** (mapped in `layout-map.ts` but zero WP usage — would render "not
yet implemented"): TwoColList, VennDiagram, FeaturedProjectsGrid (legacy of
GridDev), WebDesignApproach (empty in Gatsby too), QuotesPpc.

### Open items / known gaps

- **Cookie consent / "Do Not Sell"** (ported 2026-12-07): same opt-out model
  as Gatsby's `consent.js`. `Layout.astro` skips GTM when the
  `ridge_consent=opted_out` cookie is set; `global/DoNotSell.astro` (in the
  footer's copyright row, always rendered) is the link + dialog. Opt Out
  clears the cookies JS can see (also on parent domains, where `_ga`/`_fbp`
  live — Gatsby's version missed those), sets the cookie for 395 days and
  reloads; "Allow Again" sets `allowed`. The GTM `<noscript>` iframe still
  loads for no-JS visitors regardless (Gatsby had none). Testing Opt Out on
  `localhost` wipes every localhost cookie, other local apps' included.
- **Retired pages**: `/wrapped_2024/` and `/lander/your-marketing-dream-team/`
  (plus the old `/your-marketing-dream-team/` short link) 301 to `/`
  (2026-11-11), as does `/agency-overview/careers/` (and `/careers`, 2026-12-08;
  `RETIRED` in `[...slug].astro`), in both `public/_redirects` and `redirects.json`. Their
  routes skip them in `getStaticPaths`. A built page at a path shadows a
  plain Netlify redirect, so retiring any page needs both steps.
- **By-ID lookups return `null` on failure** (`getProjectById`,
  `getServiceById`, `getMediaById`, `getReviewById`); callers that map over
  IDs must `.filter(Boolean)` the results. `ProjectBlocks` didn't, and a
  Netlify build died with "reading 'gridImageUrl'" after a 504.
- **Build-time 429s**: back-to-back builds can exhaust `getMediaById`'s
  retries and the image silently drops (logged as `[getMediaById] media N
  unavailable` / `[getProjectById] project N unavailable`). Check the build log for that line before deploying.
  Batching media lookups (`/wp/v2/media?include=1,2,3&per_page=100`) would
  cut the request count a lot.
- `TwoColTextForm.astro` reuses `FormCTALayout.tsx`. If lander-specific
  `redirectForm` behavior is needed, port Gatsby's `FormLanders`.
- `ImageCarousel` was Splide; now native scroll-snap + prev/next buttons (no
  infinite loop).
- `FlexibleMedia` Vimeo builds an iframe on first click (no
  `@u-wave/react-vimeo`).
- Islands not hydrating in dev (`jsxDEV is not a function`, "Failed to fetch
  dynamically imported module") = stale Vite dep cache. Editing `.env`
  restarts the server and triggers it; restart with `npm run devFresh`.
- If you see "Failed to resolve import 'lottie-web'", run `npm install`
  (used by `VerticalSlider.astro` and `FlexibleMedia.astro`).

---

## Keeping this file useful

- When porting a layout, record new conventions or gotchas in the right section
  here, not in a commit message.
- When the WP data shape shifts (new ACF field, new fc_layout), update "WP REST
  data shape" or "Layout system".
- When ripping out a dep (Splide, framer-motion, react-vimeo…), record the
  replacement under "Open items".
