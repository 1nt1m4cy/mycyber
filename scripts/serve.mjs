#!/usr/bin/env node
// Serves the built site (dist/) the way Cloudflare Pages does: `_headers`, pretty URLs
// and 404.html. Usage: npm run build && node scripts/serve.mjs [port]
// Set LOCAL_API=http://127.0.0.1:8787 to let the page talk to a local worker.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 4173);
const localApi = process.env.LOCAL_API || "";
const blocked = /\/\.|^\/_headers$/;
const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".pdf": "application/pdf",
  ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json", ".xml": "application/xml",
};

function parseHeaders(text) {
  const rules = [];
  let current = null;
  for (const raw of text.split("\n")) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    if (!/^\s/.test(raw)) {
      current = { pattern: raw.trim(), set: [], unset: [] };
      rules.push(current);
    } else if (current) {
      const line = raw.trim();
      if (line.startsWith("!")) current.unset.push(line.slice(1).trim().toLowerCase());
      else {
        const i = line.indexOf(":");
        current.set.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
      }
    }
  }
  return rules;
}
const matches = (pattern, path) =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`).test(path);

const rules = parseHeaders(await readFile(join(root, "_headers"), "utf8"));

function headersFor(path) {
  const h = new Map();
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue;
    for (const name of rule.unset) h.delete(name);
    for (const [k, v] of rule.set) h.set(k.toLowerCase(), [k, v]);
  }
  const csp = h.get("content-security-policy");
  if (csp) {
    let v = csp[1].replace(/\s*upgrade-insecure-requests;?/, "");
    if (localApi) v = v.replace("connect-src 'self'", `connect-src 'self' ${localApi}`);
    h.set("content-security-policy", [csp[0], v]);
  }
  h.delete("strict-transport-security");
  return Object.fromEntries([...h.values()]);
}

async function resolve(path) {
  const candidates = path.endsWith("/") ? [`${path}index.html`] : [path, `${path}.html`, `${path}/index.html`];
  for (const p of candidates) {
    const file = normalize(join(root, p));
    if (!file.startsWith(root) || file.includes(`${sep}..${sep}`)) return null;
    try {
      if ((await stat(file)).isFile()) return { file, path: p };
    } catch {}
  }
  return null;
}

createServer(async (req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { path = "/"; }
  if (path.endsWith(".html") && path !== "/index.html") {
    res.writeHead(308, { Location: path.slice(0, -5) }).end();
    return;
  }
  const found = !blocked.test(path) && (await resolve(path));
  if (!found) {
    let page = "Not found";
    try { page = await readFile(join(root, "404.html"), "utf8"); } catch {}
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", ...headersFor(path) }).end(req.method === "HEAD" ? undefined : page);
    return;
  }
  const body = await readFile(found.file);
  res.writeHead(200, {
    "Content-Type": types[extname(found.file).toLowerCase()] || "application/octet-stream",
    "Cache-Control": "no-cache",
    ...headersFor(path),
    ...headersFor(found.path),
  });
  res.end(req.method === "HEAD" ? undefined : body);
}).listen(port, "127.0.0.1", () => console.log(`Serving ${root} on http://127.0.0.1:${port}`));
