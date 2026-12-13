// End-to-end security checks for the local stack.
//   API    public portfolio worker  (wrangler dev in worker/, default http://127.0.0.1:8787)
//   ADMIN  mycyadm admin worker     (wrangler dev in admin/,  default http://127.0.0.1:8788)
// Usage: node worker/scripts/api-check.mjs   (env: API, ADMIN, SECRET)
// Clear local rate limits before re-running:
//   cd worker && npx wrangler d1 execute portfd1 --local --command "DELETE FROM rate_limits"
const API = process.env.API || "http://127.0.0.1:8787";
const ADMIN = process.env.ADMIN || "http://127.0.0.1:8788";
const SECRET = process.env.SECRET || "local-dev-passphrase-only";
const SITE = "http://127.0.0.1:4173";
let failed = 0;
const ok = (cond, label, extra = "") => {
  if (!cond) failed++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${extra !== "" ? `  (${extra})` : ""}`);
};
const req = (path, opts = {}) => fetch(API + path, { redirect: "manual", ...opts });
const json = (body, headers = {}, method = "POST") => ({
  method,
  headers: { "Content-Type": "application/json", Origin: SITE, ...headers },
  body: JSON.stringify(body),
});

// Admin client: same-origin cookie session + CSRF header, exactly like the admin UI.
let cookie = "";
const adm = async (path, { method = "GET", body, headers = {}, raw = false } = {}) => {
  const h = { ...headers };
  if (cookie) h.Cookie = cookie;
  if (method !== "GET" && method !== "HEAD") {
    h.Origin ??= ADMIN;
    h["X-Requested-With"] ??= "mycyadm";
  }
  let payload = body;
  if (body !== undefined && !(body instanceof FormData) && !raw) {
    h["Content-Type"] ??= "application/json";
    payload = JSON.stringify(body);
  }
  const r = await fetch(ADMIN + path, { method, headers: h, body: payload, redirect: "manual" });
  const set = r.headers.get("set-cookie");
  if (set) {
    const [pair] = set.split(";");
    cookie = /=\s*$/.test(pair) || /max-age=0/i.test(set) ? "" : pair;
  }
  return r;
};
const body = async r => { try { return await r.json(); } catch { return null; } };

// ── Public worker ────────────────────────────────────────────────────────────
let r = await req("/api/all");
const all = await r.json();
ok(r.status === 200 && all.certs?.length >= 9, "GET /api/all returns certs", `certs=${all.certs?.length}`);
ok(all.profile?.github === "https://github.com/1nt1m4cy", "profile github is current");
ok(r.headers.get("x-content-type-options") === "nosniff", "nosniff header");
ok(r.headers.get("access-control-allow-origin") === "*", "public read is CORS *");
ok(!("draftCount" in all) && !("messages" in all), "no admin fields in public payload");
const etag = r.headers.get("etag");
r = await req("/api/all", { headers: { "If-None-Match": etag } });
ok(r.status === 304, "ETag revalidation returns 304");

for (const [method, path] of [["GET", "/api/messages"], ["GET", "/api/admin/posts"], ["POST", "/api/auth/login"], ["GET", "/api/auth/session"], ["PUT", "/api/profile"], ["POST", "/api/certs"], ["DELETE", "/api/posts/x"], ["POST", "/api/upload"], ["GET", "/api/debug/messages"]]) {
  r = method === "GET" ? await req(path) : await req(path, json({ secret: SECRET }, {}, method));
  ok(r.status === 404, `public worker has no ${method} ${path}`, r.status);
}
r = await req("/api/auth/login", json({ secret: SECRET }));
ok(r.status === 404, "correct passphrase is useless on the public worker", r.status);
r = await req("/api/contact", { method: "OPTIONS", headers: { Origin: SITE, "Access-Control-Request-Method": "POST" } });
ok(r.headers.get("access-control-allow-origin") === SITE && !/authorization/i.test(r.headers.get("access-control-allow-headers") || ""), "preflight allows site origin, no Authorization header");
r = await req("/api/contact", { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } });
ok(!r.headers.get("access-control-allow-origin"), "preflight denied for foreign origin", r.headers.get("access-control-allow-origin") || "none");
r = await req("/api/all", { method: "PATCH" });
ok(r.status === 405, "unsupported method is 405", r.status);
r = await req("/uploads/%2e%2e%2fwrangler.toml");
ok(r.status === 404, "upload path traversal blocked", r.status);
r = await req("/uploads/x.svg");
ok(r.status === 404, "unknown upload extension blocked", r.status);
r = await req("/api/nope");
const nf = await body(r);
ok(r.status === 404 && !/stack|Error:/.test(JSON.stringify(nf)), "404 is generic JSON");

// Contact form
const contact = (b, h = {}) => req("/api/contact", json(b, h));
r = await req("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "a@b.co", message: "hello there friend" }) });
ok(r.status === 403, "contact without Origin rejected", r.status);
r = await contact({ email: "a@b.co", message: "hello there friend" }, { Origin: "https://evil.example" });
ok(r.status === 403, "contact from foreign origin rejected", r.status);
r = await req("/api/contact", { method: "POST", headers: { Origin: SITE, "Content-Type": "text/plain" }, body: "{}" });
ok(r.status === 415, "non-JSON body rejected", r.status);
r = await contact({ name: "Bot", email: "a@b.co", message: "spam spam spam", website: "http://spam" });
ok(r.status === 201, "honeypot returns fake success", r.status);
r = await contact({ name: "A", email: "bad", message: "hello there friend" });
ok(r.status === 400, "invalid contact email rejected", r.status);
r = await contact({ name: "A", email: "a@b.co", message: "short" });
ok(r.status === 400, "too-short message rejected", r.status);
r = await contact({ name: "A", email: "a@b.co", message: "x".repeat(300 * 1024) });
ok(r.status === 413, "oversized body rejected", r.status);
r = await contact({ name: "<b>Tester</b>", email: "tester@example.com", topic: "Engagement", message: "Hello <script>alert(1)</script> from the test suite." });
ok(r.status === 201, "valid contact accepted", r.status);

// ── Admin worker (mycyadm → AdminApi service binding) ────────────────────────
r = await fetch(ADMIN + "/");
const csp = r.headers.get("content-security-policy") || "";
ok(r.status === 200 && /text\/html/.test(r.headers.get("content-type") || ""), "admin UI served", r.status);
ok(/default-src 'none'/.test(csp) && /require-trusted-types-for 'script'/.test(csp) && /frame-ancestors 'none'/.test(csp), "admin CSP is strict");
ok(/noindex/.test(r.headers.get("x-robots-tag") || ""), "admin is noindex");
r = await adm("/api/messages");
ok(r.status === 401, "inbox requires a session", r.status);
r = await adm("/api/auth/login", { method: "POST", body: { secret: "wrong" } });
ok(r.status === 401, "wrong passphrase rejected", r.status);
r = await adm("/api/auth/login", { method: "POST", body: { secret: SECRET }, headers: { Origin: "https://evil.example" } });
ok(r.status === 403, "login from foreign origin rejected (CSRF)", r.status);
r = await adm("/api/auth/login", { method: "POST", body: { secret: SECRET }, headers: { "X-Requested-With": "" } });
ok(r.status === 403, "login without X-Requested-With rejected (CSRF)", r.status);
r = await adm("/api/auth/login", { method: "POST", body: { secret: SECRET } });
const loginSetCookie = r.headers.get("set-cookie") || "";
const loginText = await r.text();
ok(r.status === 201 && !!cookie, "login sets a session cookie", r.status);
ok(/httponly/i.test(loginSetCookie) && /samesite=strict/i.test(loginSetCookie), "cookie is HttpOnly + SameSite=Strict");
ok(!/token/i.test(loginText) && !loginText.includes(cookie.split("=")[1] || "@@"), "token never reaches the browser");
r = await adm("/api/auth/session");
ok(r.status === 200, "session check ok", r.status);
r = await fetch(ADMIN + "/api/messages", { headers: { Authorization: `Bearer ${"A".repeat(43)}` } });
ok(r.status === 401, "forged bearer header ignored", r.status);
r = await fetch(ADMIN + "/api/messages", { headers: { "X-Admin-Secret": SECRET } });
ok(r.status === 401, "legacy X-Admin-Secret header no longer works", r.status);
r = await adm("/api/all");
const adminAll = await body(r);
ok(r.status === 200 && typeof adminAll?.draftCount === "number" && typeof adminAll?.unreadCount === "number", "admin /api/all includes counts");

// Drafts + sanitizer
r = await adm("/api/posts", { method: "POST", body: {
  title: "Draft <b>check</b>",
  excerpt: "x",
  content: `<p onclick="alert(1)">Hi<script>alert(1)</script><a href="javascript:alert(1)">x</a><a href="jav&#x61;script:alert(1)">y</a><img src=x onerror=alert(1)><iframe src="https://evil"></iframe><a href="https://ok.example">ok</a></p>`,
  published: false,
} });
const draft = await body(r);
ok(r.status === 201, "create draft", r.status);
const c = draft?.content || "";
ok(!/script|onclick|onerror|javascript:|iframe/i.test(c), "sanitizer strips script/handlers/js: urls", c.slice(0, 120));
ok(/rel="noopener noreferrer nofollow"/.test(c), "external links get safe rel");
ok(!/</.test(draft?.title || "<"), "title is plain text", draft?.title);
r = await req(`/api/posts/${draft.id}`);
ok(r.status === 404, "draft hidden from public by id", r.status);
r = await req(`/api/posts/slug/${draft.slug}`);
ok(r.status === 404, "draft hidden from public by slug", r.status);
r = await req("/api/posts");
ok(!(await r.json()).some(p => p.id === draft.id), "draft absent from public list");
r = await adm(`/api/posts/${draft.id}`);
ok(r.status === 200, "admin can read draft", r.status);
r = await adm(`/api/posts/${draft.id}`, { method: "PUT", body: { published: true, externalUrl: "https://example.org/article" } });
ok(r.status === 200 && (await body(r)).content === c, "external-link mode preserves the editor's saved body");
for (const path of [`/api/posts/${draft.id}`, `/api/posts/slug/${draft.slug}`]) {
  const res = await req(path);
  ok(res.status === 200 && (await res.json()).content === "", `external writeup omits the retained body at ${path}`);
}
const publicAll = await (await req("/api/all")).json();
ok(publicAll.posts.find(p => p.id === draft.id)?.content === "", "public feed omits an external writeup's retained body");
r = await adm(`/api/posts/${draft.id}`, { method: "DELETE" });
ok(r.status === 200, "delete draft", r.status);

// Validation
r = await adm("/api/certs", { method: "POST", body: { name: "X", issuer: "Y", imageUrl: "javascript:alert(1)" } });
ok(r.status === 400, "javascript: image url rejected", r.status);
r = await adm("/api/certs", { method: "POST", body: { name: "X", issuer: "Y", verifyUrl: "https://user:pw@evil.example" } });
ok(r.status === 400, "credentialed url rejected", r.status);
r = await adm("/api/certs", { method: "POST", body: { name: "X", issuer: "Y", date: "2026-13-45" } });
ok(r.status === 400, "invalid date rejected", r.status);
r = await adm("/api/certs", { method: "POST", body: { name: "Test cert", issuer: "Issuer", date: "2026-05", category: "offensive", verifyUrl: "https://example.com/v" } });
const cert = await body(r);
ok(r.status === 201 && cert?.category === "offensive", "valid cert created", r.status);
r = await adm(`/api/certs/${cert.id}`, { method: "PUT", body: { order: 5 } });
ok(r.status === 200 && (await body(r))?.order === 5, "partial cert update", r.status);
r = await req("/api/certs");
ok((await r.json()).some(x => x.id === cert.id), "new cert is live on the public API immediately");
r = await adm(`/api/certs/${cert.id}`, { method: "DELETE" });
ok(r.status === 200, "delete cert", r.status);
r = await adm("/api/projects/not-a-real-id", { method: "DELETE" });
ok(r.status === 404, "delete missing project is 404", r.status);
r = await adm("/api/profile", { method: "PUT", body: { ...all.profile, email: "not-an-email" } });
ok(r.status === 400, "invalid profile email rejected", r.status);
r = await adm("/api/profile", { method: "PUT", body: "{", raw: true, headers: { "Content-Type": "application/json" } });
ok(r.status === 400, "malformed JSON is 400 not 500", r.status);
r = await adm("/api/posts", { method: "POST", body: { title: "big", content: "x".repeat(300 * 1024) } });
ok(r.status === 413, "oversized body rejected", r.status);

// Uploads
const upload = (bytes, type, name) => {
  const fd = new FormData();
  fd.append("file", new Blob([bytes], { type }), name);
  return adm("/api/upload", { method: "POST", body: fd });
};
r = await upload(new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>`), "image/svg+xml", "x.svg");
ok(r.status === 415, "SVG upload rejected", r.status);
r = await upload(new TextEncoder().encode("<html><script>alert(1)</script>"), "image/png", "fake.png");
ok(r.status === 415, "spoofed content-type rejected by magic bytes", r.status);
const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
r = await upload(png, "text/html", "x.html");
const up = await body(r);
ok(r.status === 201 && up?.url?.startsWith(API + "/uploads/") && /\.png$/.test(up.url), "real PNG accepted, public URL returned", up?.url);
r = await req(new URL(up.url).pathname);
ok(r.status === 200 && r.headers.get("content-type") === "image/png", "upload served as image/png", r.headers.get("content-type"));
ok((r.headers.get("content-security-policy") || "").includes("sandbox"), "uploaded image served sandboxed");

// Inbox
r = await adm("/api/messages");
const msgs = await body(r);
const mine = msgs?.find(m => m.email === "tester@example.com");
ok(mine && !("ip" in mine) && !/</.test(mine.name), "message stored without raw ip, name plain", mine?.name);
r = await adm(`/api/messages/${mine.id}/read`, { method: "PUT", body: { read: true } });
ok(r.status === 200 && (await body(r))?.read === true, "mark read", r.status);
r = await adm(`/api/messages/${mine.id}`, { method: "DELETE" });
ok(r.status === 200, "delete message", r.status);
r = await adm(`/api/messages/${mine.id}`, { method: "DELETE", headers: { Origin: "https://evil.example" } });
ok(r.status === 403, "cross-site delete rejected (CSRF)", r.status);

let limited = false;
for (let i = 0; i < 8; i++) {
  r = await contact({ name: "R", email: `r${i}@example.com`, message: "rate limit probe message" });
  if (r.status === 429) { limited = true; ok(!!r.headers.get("retry-after"), "429 has Retry-After"); break; }
}
ok(limited, "contact is rate limited");

// Logout
const oldCookie = cookie;
r = await adm("/api/auth/logout", { method: "POST" });
ok(r.status === 200 && !cookie, "logout clears the cookie", r.status);
r = await fetch(ADMIN + "/api/messages", { headers: { Cookie: oldCookie } });
ok(r.status === 401, "old session is revoked server-side", r.status);

let loginLimited = false;
for (let i = 0; i < 12; i++) {
  r = await adm("/api/auth/login", { method: "POST", body: { secret: "nope" + i } });
  if (r.status === 429) { loginLimited = true; break; }
}
ok(loginLimited, "login is rate limited");
r = await adm("/nope");
ok(r.status === 404, "admin unknown path is 404", r.status);

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
