// Inlines the server-rendered app into dist/index.html, then removes the SSR bundle.
import { readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const ssrDir = `${root}.ssr/`;
const htmlPath = `${root}dist/index.html`;

const { render } = await import(pathToFileURL(`${ssrDir}entry-server.js`).href);
const html = await readFile(htmlPath, "utf8");
if (!html.includes("<!--app-->")) throw new Error("dist/index.html is missing the <!--app--> placeholder");

const app = render();
if (/<script[\s>]/i.test(app)) throw new Error("Prerendered markup must not contain script elements");

await writeFile(htmlPath, html.replace("<!--app-->", app));

// A matching 404 page: same head (styles, fonts, icons), no application script.
const notFound = html
  .replace(/<script\b[^>]*><\/script>\s*/g, "")
  .replace(/<link rel="modulepreload"[^>]*>\s*/g, "")
  .replace(/<title>[^<]*<\/title>/, "<title>Page not found · Osman Mohammed Abutazure</title>")
  .replace(/<link rel="canonical"[^>]*>\s*/, "")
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
