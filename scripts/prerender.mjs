// Inlines the server-rendered app into dist/index.html, then removes the SSR bundle.
import { createHash } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const ssrDir = `${root}.ssr/`;
const htmlPath = `${root}dist/index.html`;

const { render, renderReadSkeleton } = await import(pathToFileURL(`${ssrDir}entry-server.js`).href);
const html = await readFile(htmlPath, "utf8");
if (!html.includes("<!--app-->")) throw new Error("dist/index.html is missing the <!--app--> placeholder");

const app = render();
if (/<script[\s>]/i.test(app)) throw new Error("Prerendered markup must not contain script elements");
if (!html.includes("<!--read-skeleton-->")) throw new Error("dist/index.html is missing the <!--read-skeleton--> placeholder");
const readSkeleton = `<div class="read-skeleton" aria-hidden="true">${renderReadSkeleton()}</div>`;
if (/<script[\s>]|\son\w+=/i.test(readSkeleton)) throw new Error("The reader skeleton must be inert markup");

// Structured data for search and link previews, built from the same snapshot as the page.
const { profile } = JSON.parse(await readFile(`${root}content.json`, "utf8"));
const site = "https://mycyber.is-a.dev";
const webUrl = v => (typeof v === "string" && /^https:\/\//.test(v) ? v : null);
const person = {
  "@context": "https://schema.org",
  "@type": "Person",
  "@id": `${site}/#person`,
  name: profile.name,
  alternateName: profile.handle || undefined,
  url: `${site}/`,
  image: `${site}/assets/profile-6a0873e9f2d9.webp`,
  jobTitle: profile.role,
  description: profile.bio,
  email: profile.email ? `mailto:${profile.email}` : undefined,
  sameAs: [profile.github, profile.linkedin, profile.twitter].map(webUrl).filter(Boolean),
};
// "<" is escaped so CMS text can never close the script element.
const jsonLd = `<script type="application/ld+json">${JSON.stringify(person).replace(/</g, "\\u003c")}</script>`;

// The boot script must run before first paint, and the CSP forbids inline scripts,
// so it ships as a tiny content-hashed file that is cached immutably.
const boot = await readFile(`${root}src/boot.js`, "utf8");
const bootPath = `/assets/boot-${createHash("sha256").update(boot).digest("hex").slice(0, 12)}.js`;
await writeFile(`${root}dist${bootPath}`, boot);
if (!html.includes("<!--boot-->")) throw new Error("dist/index.html is missing the <!--boot--> placeholder");

await writeFile(
  htmlPath,
  html
    .replace("<!--app-->", app)
    .replace("<!--read-skeleton-->", readSkeleton)
    .replace("<!--jsonld-->", jsonLd)
    .replace("<!--boot-->", `<script src="${bootPath}"></script>`),
);

// A matching 404 page: same head (styles, fonts, icons), no application script.
const notFound = html
  .replace(/<script\b[^>]*><\/script>\s*/g, "")
  .replace(/<link rel="modulepreload"[^>]*>\s*/g, "")
  .replace(/<title>[^<]*<\/title>/, "<title>Page not found · Osman Mohammed Abutazure</title>")
  .replace(/<link rel="canonical"[^>]*>\s*/, "")
  .replace("<!--jsonld-->", "")
  .replace("<!--boot-->", "")
  .replace("<!--read-skeleton-->", "")
  .replace(/<noscript>[\s\S]*?<\/noscript>\s*/, "")
  .replace(
    "<!--app-->",
    `<main class="missing wrap"><p class="mono">404</p><h1>This page doesn't exist.</h1><p>The link may be old, or the address mistyped.</p><a class="btn btn--accent" href="/">Back to the portfolio</a></main>`,
  );
if (/<script/i.test(notFound)) throw new Error("404 page must not contain scripts");
await writeFile(`${root}dist/404.html`, notFound);

const today = new Date().toISOString().slice(0, 10);
await writeFile(
  `${root}dist/sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://mycyber.is-a.dev/</loc><lastmod>${today}</lastmod></url>\n</urlset>\n`,
);
await rm(ssrDir, { recursive: true, force: true });
console.log(`prerendered ${(app.length / 1024).toFixed(1)} KiB into dist/index.html`);
