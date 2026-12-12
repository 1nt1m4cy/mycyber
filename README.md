# MyCyber

Osman Mohammed Abutazure's portfolio. A static site served directly by GitHub
Pages; no production build or runtime dependencies.

## Preview

Run `npm run preview` (or `python3 -m http.server 4173`) and open
`http://localhost:4173`.

## Content

- `index.html` contains the core biography, expertise, education, local
  credentials, and a curated selection of public work.
- `styles.css` defines the responsive visual system.
- `portfolio.js` loads the existing Cloudflare Worker `/api/all` endpoint and
  sends the contact form to `/api/contact`. `admin.html` remains the CMS.
- Published CMS projects and posts replace their curated sections when present.
  Empty collections use the real public GitHub projects and writeup linked in
  the HTML; a failed request keeps readable content and shows an update notice.
  Local certificates remain available alongside additional CMS certificates.
- The old `codelearnwithosman` GitHub profile in the CMS is mapped to the verified
  current profile, `1nt1m4cy`. Other configured profile URLs are preserved.
- Contact messages are only cleared after a successful response. An unavailable
  service leaves the draft intact and offers direct email.

The featured work is sourced from
[HTB-Cohort](https://github.com/1nt1m4cy/HTB-Cohort) and
[TrotroConnect](https://github.com/1nt1m4cy/TrotroConnect). Trotro Connect is
explicitly described as a prototype, not a deployed transport service.

## Browser checks

```sh
npm ci
npx playwright install chromium
npm test
```

To use an existing Chromium installation:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm test
```

The suite checks 320, 390, 768, and 1440px layouts, keyboard navigation and dialogs,
certificate images, CMS updates and failures, reduced motion, and contact form
success/failure. Contact requests are intercepted; tests never send real messages.
