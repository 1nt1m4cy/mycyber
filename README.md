# MyCyber

Portfolio of Osman Mohammed Abutazure, penetration tester and security
researcher. Live at [mycyber.is-a.dev](https://mycyber.is-a.dev).

## How it fits together

| Part | What it is | Where it runs |
|---|---|---|
| Site (`src/`, `public/`) | React 19 + TypeScript, built with Vite and prerendered to static HTML | Cloudflare Pages project `mycyber` (the is-a.dev domain), mirrored to GitHub Pages by CI |
| API (`worker/`) | Cloudflare Worker `portfolio` with D1 and R2. Public routes are read-only apart from the contact form | `portfolio.louisablq.workers.dev` |
| Admin | Cloudflare Worker `mycyadm` that serves the CMS and talks to the API's private `AdminApi` entrypoint over a service binding. Admin source is intentionally excluded from this public repository. | `mycyadm.louisablq.workers.dev` |

Every page is rendered to HTML at build time and hydrated in the browser, so
the content is readable before any JavaScript runs. After load, the site asks
the API for the latest published content. Anything published from the admin
appears without a rebuild; if the API is unreachable, the built snapshot stays.
Returning to an already-open portfolio tab refreshes it from the API.
On a refresh, the CMS-driven sections (writeups, projects, certifications) keep
their card outlines but show shimmering skeleton placeholders instead of text
until that single API response arrives, so writeups that were edited or deleted
since the last build never flash on screen. If the API fails, the snapshot is
shown at once; if the app never starts, the boot script's `js-late` class
releases it after six seconds. Without JavaScript nothing is hidden. A refreshed
`?read=` link shows a reading-page skeleton (prerendered into `index.html` and
then drawn by the app) instead of the home page until the writeup is ready.
Saved writeup covers, external-link mode, partial dates and profile settings
are reflected on the site. The "Download CV" buttons (hero, About and Contact)
follow the profile's CV URL, which points at `public/Osman-Mohammed-Abutazure-CV.pdf`.
Replace that file, or upload a new PDF in the admin, to change what visitors get;
clear the URL in the admin to hide the buttons. The PDF is public, so keep
private details such as a phone number out of it.

The private admin's **Preview website** button shows current, unsaved writeups,
projects, certifications and profile sections using the actual portfolio
components, with Desktop and Phone views and field-validation warnings.
The preview is read-only and sandboxed: content travels over a private browser
channel, not a shareable URL or browser storage. Links, copy buttons and
contact submissions are paused. Saving or publishing still requires the
editor's explicit action.
Uploads retain their existing behavior: selecting a file uploads it immediately;
previewing does not upload it again. CV PDFs have a separate new-tab preview.

Published writeups open in a full-screen reading page in a separate tab, with
in-place previous/next navigation. The list shows six cards at a time (three
columns on desktop, a swipeable row on phones) as the archive grows. Each card
shows its cover in its own frame above the title; covers and article images
preserve the uploaded aspect ratio and transparent silhouettes instead of being
cropped into a fixed shape.

Code blocks in writeups are coloured like an editor by a small built-in
highlighter (`src/lib/highlight.ts`, no third-party dependency). It detects
terminal sessions, shell, Python, JavaScript, Rust, Lua, XML, config files,
LDIF, disassembly, templates and LaTeX, and shows a language label, line
numbers for source code and a copy button. Colouring runs inside the DOMPurify
pass and only builds text nodes, so the copied text is exactly what was
written; a block that already contains other markup is left as plain text.
To force a language, give the inner `<code>` a `language-<name>` class.

The hero portrait has two 4:5 WebP sizes and a separate square headshot for
phones. Tapping or clicking it opens the full portrait in a lightbox that grows
out of the hero image and closes from its close button, Escape or the backdrop;
the larger image is only fetched once someone reaches for the portrait.
Content-hashed site images live under `public/assets/` and receive
immutable one-year browser caching; replacing an image means publishing a new
filename. The browser selects the portrait size for its viewport and density.

Link previews use the title and description in `index.html` and the
content-hashed signature preview, the About signature artwork centered on a
1200x630 canvas so square thumbnails keep the full signature. Chat and social
apps can cache older previews; LinkedIn's Post Inspector can request a fresh
one for LinkedIn. A schema.org `Person` block is generated into the page head
from the content snapshot at build time.

`content.json` is the build-time snapshot and the seed for the database. Refresh
it from the live API with `npm run snapshot` before a release.
Public API reads use entity tags so browsers revalidate changed content and
reuse unchanged response bytes; static hashed images bypass revalidation while
their content is unchanged.

## Security

- Strict CSP with no inline script or style, Trusted Types enforced, and a
  single `dompurify` policy. Rich text is sanitised on write by the worker
  (HTMLRewriter) and again on render by DOMPurify.
- Only `http(s)` and `mailto:` URLs are rendered. External links use
  `rel="noopener noreferrer"`.
- The worker validates every field, rate limits the contact form and login, and
  stores sessions as hashes. Admin routes are not reachable from the public
  worker URL; only `mycyadm` can call them through the service binding.
- The admin sign-in screen is served by its separate Worker, not by GitHub
  Pages. Its source and deployment configuration must remain in a private
  location; this repository ignores the local `admin/` directory.
- Dependencies are pinned to exact versions, `npm audit` runs in CI, and
  Dependabot opens weekly update PRs. GitHub Actions are pinned by commit SHA.
- `public/.well-known/security.txt` tells researchers how to report an issue.
  Its `Expires` field must stay under a year away, so renew it at least yearly.
  Add an `Encryption:` line once a PGP key has been published.
- Nothing account-specific is committed. `worker/wrangler.toml`, `.dev.vars`
  and `.env*` are gitignored; copy `worker/wrangler.example.toml` to start.

## Develop

Requires Node 22.12 or newer.

```sh
npm ci
npm run dev          # Vite dev server
npm run typecheck
npm run build        # dist/: client build, SSR build, prerender, 404, sitemap
npm run preview      # serves dist/ with the production headers on :4173
```

Run the API locally (needs your own `worker/wrangler.toml`):

```sh
cd worker
npx wrangler d1 migrations apply portfd1 --local
node scripts/seed.mjs > /tmp/seed.sql && npx wrangler d1 execute portfd1 --local --file /tmp/seed.sql
echo 'ADMIN_SECRET=choose-a-long-passphrase' > .dev.vars
npx wrangler dev --port 8787
```

On `localhost` the site talks to `http://127.0.0.1:8787` instead of the live API.

## Tests

```sh
npx playwright install chromium
npm test -- tests/portfolio.spec.js
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` to use a system
Chromium. API calls are intercepted, so tests never send real messages. The
suite checks the security headers, prerendered markup, hydration against
`content.json`, the certificate list and viewer on desktop and phone, live CMS
updates with hostile input, writeup deep links and every contact form outcome.

`npm run api:check` exercises a running local API end to end.

With the private admin source and local workers available, run
`node admin/scripts/check.mjs` for its headers and authentication boundaries.
`node admin/scripts/preview-check.mjs` exercises all publishing previews,
read-only isolation, pending uploads and error recovery with intercepted API
requests; it never changes stored content. It also needs the local site on
port 4173 for site-relative images. Set `MYCYADM_URL` to check another admin
deployment.

## Deploy

```sh
# API
cd worker && npx wrangler deploy

# Site
npm run build
npx wrangler pages deploy dist --project-name mycyber --branch main
```

Deploy `mycyadm` separately from its private source location after the API is
deployed. Do not copy its source or config into this public repository.
Its Wrangler build hook runs `node scripts/build-preview.mjs`, typechecking
and bundling the preview from the shared portfolio source before deployment.
Redeploy the private admin when those shared components or styles change so
its previews stay aligned with the site.

Pushing to `main` also runs `.github/workflows/pages.yml`, which audits,
typechecks, tests, builds and publishes the GitHub Pages mirror.
