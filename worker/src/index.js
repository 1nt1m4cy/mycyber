/**
 * mycyber portfolio API — Cloudflare Worker
 *
 * Two entry points share one handler:
 *   default fetch    public internet: content reads, uploaded files, contact form.
 *                    No login, no writes, no messages — the admin surface does not exist here.
 *   AdminApi         private RPC entrypoint, reachable only through the `mycyadm` worker's
 *                    service binding. Session login, CMS writes, uploads, inbox.
 *
 * Bindings (see wrangler.toml):
 *   PORTD1           D1 database (content, messages, sessions, rate limits)
 *   PORT             R2 bucket (uploaded images and documents)
 *   ADMIN_SECRET     secret: CMS passphrase, exchanged for a short-lived session token
 *   TG_TOKEN         secret: Telegram bot token for contact notifications (optional)
 *   TG_CHAT          secret: Telegram chat id for contact notifications (optional)
 *   ALLOWED_ORIGINS  var: comma-separated browser origins allowed to post the contact form
 *   PUBLIC_ORIGIN    var: public origin of this worker, used for uploaded file URLs
 */

import { WorkerEntrypoint } from "cloudflare:workers";

const DEFAULT_ORIGINS = ["https://mycyber.is-a.dev", "https://mycyber.pages.dev"];
const SESSION_TTL_S = 8 * 60 * 60;
const MAX_JSON_BYTES = 256 * 1024;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_HTML_CHARS = 150_000;
const CERT_CATEGORIES = new Set(["offensive", "appsec", "defense", "foundations", "other"]);
const UPLOAD_TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
};

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// ── Encoding & crypto helpers ────────────────────────────────────────────────
const enc = new TextEncoder();

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function hex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(data) {
  return crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data);
}
async function hmacHex(keyMaterial, message) {
  const key = await crypto.subtle.importKey("raw", enc.encode(keyMaterial), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}
async function secretsMatch(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string" || !expected) return false;
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
async function clientKey(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  return (await hmacHex(env.ADMIN_SECRET || "mycyber", `ip:${ip}`)).slice(0, 32);
}

// ── HTTP helpers ─────────────────────────────────────────────────────────────
function allowedOrigins(env) {
  const list = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  return new Set(list.length ? list : DEFAULT_ORIGINS);
}

function corsHeaders(request, env, isPublicRead) {
  const origin = request.headers.get("Origin");
  const h = { Vary: "Origin" };
  if (origin && allowedOrigins(env).has(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "600";
  } else if (isPublicRead) {
    h["Access-Control-Allow-Origin"] = "*";
  }
  return h;
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};

function respond(ctx, body, status = 200, extra = {}) {
  const headers = {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Cache-Control": "no-store",
    ...ctx.cors,
    ...extra,
  };
  return new Response(body === null ? null : JSON.stringify(body), { status, headers });
}

async function publicJson(ctx, data, request) {
  const body = JSON.stringify(data);
  const etag = `W/"${hex(await sha256(body)).slice(0, 32)}"`;
  const headers = {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Cache-Control": "public, max-age=0, must-revalidate",
    ETag: etag,
    ...ctx.cors,
  };
  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { status: 200, headers });
}

async function readJson(request) {
  const type = request.headers.get("Content-Type") || "";
  if (!type.toLowerCase().startsWith("application/json")) throw new HttpError(415, "Expected application/json");
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > MAX_JSON_BYTES) throw new HttpError(413, "Request body too large");
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) throw new HttpError(413, "Request body too large");
  let data;
  try { data = JSON.parse(text); } catch { throw new HttpError(400, "Invalid JSON"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "Expected a JSON object");
  return data;
}

// ── Validation ───────────────────────────────────────────────────────────────
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

function text(value, field, max, { multiline = false, required = false } = {}) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string" && typeof value !== "number") throw new HttpError(400, `${field} must be text`);
  let s = String(value).replace(CONTROL_CHARS, "");
  s = multiline ? s.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n") : s.replace(/[\r\n\t]+/g, " ");
  s = s.trim();
  if (s.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  if (required && !s) throw new HttpError(400, `${field} is required`);
  return s;
}

function plain(value, field, max, opts) {
  return text(String(value ?? "").replace(/<[^>]*>/g, ""), field, max, opts);
}

function url(value, field, { allowRelative = true, allowMailto = false } = {}) {
  const s = text(value, field, 2048);
  if (!s || s === "#") return "";
  if (allowRelative && /^\/(?!\/)[A-Za-z0-9._~\/%-]*$/.test(s)) return s;
  let parsed;
  try { parsed = new URL(s); } catch { throw new HttpError(400, `${field} must be a valid URL`); }
  const ok = parsed.protocol === "https:" || parsed.protocol === "http:" || (allowMailto && parsed.protocol === "mailto:");
  if (!ok || parsed.username || parsed.password) throw new HttpError(400, `${field} must be an http(s) URL`);
  return parsed.href;
}

function email(value, field, { required = false } = {}) {
  const s = text(value, field, 254, { required });
  if (s && !/^[^\s@<>"',;:()\[\]\\]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(s))
    throw new HttpError(400, `${field} must be a valid email address`);
  return s;
}

function isoDate(value, field) {
  const s = text(value, field, 10);
  if (!s) return "";
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(s);
  if (!m) throw new HttpError(400, `${field} must be YYYY, YYYY-MM or YYYY-MM-DD`);
  const [, y, mo, d] = m;
  if (mo && (+mo < 1 || +mo > 12)) throw new HttpError(400, `${field} has an invalid month`);
  if (d) {
    const dt = new Date(Date.UTC(+y, +mo - 1, +d));
    if (dt.getUTCDate() !== +d) throw new HttpError(400, `${field} has an invalid day`);
  }
  return s;
}

function slugify(value) {
  return String(value || "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
}

function int(value, field, min, max, fallback = 0) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${field} must be a whole number between ${min} and ${max}`);
  return n;
}

function bool(value) {
  return value === true || value === 1 || value === "true";
}

function list(value, field, maxItems, maxLen) {
  if (value === undefined || value === null || value === "") return [];
  const arr = Array.isArray(value) ? value : String(value).split(",");
  if (arr.length > maxItems) throw new HttpError(400, `${field} can have at most ${maxItems} items`);
  return arr.map(v => plain(v, field, maxLen)).filter(Boolean);
}

// ── HTML sanitizer (allowlist, runs on the edge with HTMLRewriter) ───────────
const DROP_WITH_CONTENT = new Set(["script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "noscript", "template", "svg", "math", "form", "input", "button", "textarea", "select", "option", "title", "head", "meta", "link", "base", "audio", "video", "source", "track", "canvas", "dialog", "portal"]);
const ALLOWED_TAGS = new Set(["p", "br", "hr", "h2", "h3", "h4", "strong", "b", "em", "i", "u", "s", "del", "ins", "mark", "small", "sub", "sup", "code", "pre", "kbd", "samp", "blockquote", "q", "cite", "ul", "ol", "li", "dl", "dt", "dd", "a", "img", "figure", "figcaption", "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td", "span", "div", "abbr"]);
const ALLOWED_ATTRS = {
  a: new Set(["href", "title"]),
  img: new Set(["src", "alt", "title", "width", "height"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  td: new Set(["colspan", "rowspan"]),
  ol: new Set(["start", "reversed"]),
  abbr: new Set(["title"]),
  code: new Set(["class"]),
  pre: new Set(["class"]),
};

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 0))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d) || 0))
    .replace(/&(colon|tab|newline|lpar|rpar|sol|period|amp|quot|apos|lt|gt);?/gi, (_, n) => ({
      colon: ":", tab: "\t", newline: "\n", lpar: "(", rpar: ")", sol: "/", period: ".", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">",
    })[n.toLowerCase()]);
}

function safeHtmlUrl(raw, { image = false } = {}) {
  const decoded = decodeEntities(String(raw || "")).replace(/[\u0000-\u0020\u007F-\u009F]/g, "");
  if (!decoded || /["'<>`\\]/.test(decoded)) return null;
  if (!image && decoded.startsWith("#")) return decoded;
  if (/^\/(?!\/)/.test(decoded)) return decoded;
  try {
    const u = new URL(decoded);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
    if (!image && u.protocol === "mailto:") return u.href;
  } catch { /* fall through */ }
  return null;
}

async function sanitizeHtml(html) {
  const input = String(html || "");
  if (input.length > MAX_HTML_CHARS) throw new HttpError(400, `Content must be at most ${MAX_HTML_CHARS} characters`);
  if (!input.trim()) return "";
  const rewriter = new HTMLRewriter()
    .onDocument({
      comments(c) { c.remove(); },
      doctype() {},
    })
    .on("*", {
      element(el) {
        const tag = el.tagName.toLowerCase();
        if (DROP_WITH_CONTENT.has(tag)) { el.remove(); return; }
        if (!ALLOWED_TAGS.has(tag)) { el.removeAndKeepContent(); return; }
        const allowed = ALLOWED_ATTRS[tag] || new Set();
        const names = [...el.attributes].map(([name]) => name);
        for (const name of names) {
          const lower = name.toLowerCase();
          const value = el.getAttribute(name) || "";
          if (!allowed.has(lower)) { el.removeAttribute(name); continue; }
          if (lower === "class" && !/^language-[a-z0-9+#-]{1,30}$/i.test(value)) { el.removeAttribute(name); continue; }
          if (["width", "height", "colspan", "rowspan", "start"].includes(lower) && !/^\d{1,4}$/.test(value)) { el.removeAttribute(name); continue; }
          if (lower === "scope" && !/^(row|col|rowgroup|colgroup)$/.test(value)) { el.removeAttribute(name); continue; }
          if (lower === "href" || lower === "src") {
            const safe = safeHtmlUrl(value, { image: lower === "src" });
            if (!safe) el.removeAttribute(name);
            else el.setAttribute(name, safe);
          }
        }
        if (tag === "a") {
          const href = el.getAttribute("href") || "";
          if (/^https?:/i.test(href)) {
            el.setAttribute("target", "_blank");
            el.setAttribute("rel", "noopener noreferrer nofollow");
          }
        }
        if (tag === "img") {
          if (!el.getAttribute("src")) { el.remove(); return; }
          el.setAttribute("loading", "lazy");
          el.setAttribute("decoding", "async");
          el.setAttribute("referrerpolicy", "no-referrer");
        }
      },
    });
  const out = await rewriter.transform(new Response(input, { headers: { "Content-Type": "text/html; charset=utf-8" } })).text();
  return out.trim();
}

// ── Rate limiting (atomic fixed window in D1) ────────────────────────────────
async function rateLimit(db, bucket, limit, windowS) {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    `INSERT INTO rate_limits (bucket, count, reset_at) VALUES (?1, 1, ?2)
     ON CONFLICT(bucket) DO UPDATE SET
       count = CASE WHEN rate_limits.reset_at <= ?3 THEN 1 ELSE rate_limits.count + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at <= ?3 THEN ?2 ELSE rate_limits.reset_at END
     RETURNING count, reset_at`
  ).bind(bucket, now + windowS, now).first();
  if (row.count > limit) {
    const retry = Math.max(1, row.reset_at - now);
    throw new HttpError(429, "Too many requests. Please try again later.", { "Retry-After": String(retry) });
  }
}

function pruneLater(ctx, db) {
  if (Math.random() > 0.05) return;
  const now = Math.floor(Date.now() / 1000);
  ctx.waitUntil(db.batch([
    db.prepare("DELETE FROM rate_limits WHERE reset_at < ?").bind(now),
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
  ]).catch(e => console.error("prune failed", e?.message)));
}

// ── Sessions ─────────────────────────────────────────────────────────────────
function bearer(request) {
  const h = request.headers.get("Authorization") || "";
  const m = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(h);
  return m ? m[1] : "";
}

async function sessionFor(request, db) {
  const token = bearer(request);
  if (!token) return null;
  const tokenHash = hex(await sha256(token));
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare("SELECT expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?").bind(tokenHash, now).first();
  return row ? { tokenHash, expiresAt: row.expires_at } : null;
}

async function requireAdmin(c) {
  if (!c.session) throw new HttpError(401, "Authentication required");
  return c.session;
}

// ── Row mappers ──────────────────────────────────────────────────────────────
function parseList(raw) {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter(x => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const mapPost = (r, { withContent = true, publicView = false } = {}) => r && ({
  id: r.id,
  title: r.title,
  slug: r.slug,
  excerpt: r.excerpt,
  ...(withContent ? { content: publicView && r.external_url ? "" : r.content } : {}),
  coverImage: r.cover_image,
  tag: r.tag,
  externalUrl: r.external_url || "",
  published: r.published === 1,
  date: r.post_date,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapCert = r => r && ({
  id: r.id,
  name: r.name,
  issuer: r.issuer,
  date: r.cert_date,
  category: r.category || "other",
  description: r.description || "",
  credentialId: r.credential_id || "",
  verifyUrl: r.verify_url || "",
  imageUrl: r.image_url,
  thumbUrl: r.thumb_url || "",
  inProgress: r.in_progress === 1,
  order: r.sort_order || 0,
  createdAt: r.created_at,
});

const mapProject = r => r && ({
  id: r.id,
  title: r.title,
  description: r.description,
  tag: r.tag,
  year: r.year || "",
  stack: parseList(r.stack),
  link: r.link && r.link !== "#" ? r.link : "",
  body: r.body || "",
  order: r.sort_order || 0,
  createdAt: r.created_at,
});

const mapMessage = r => r && ({
  id: r.id,
  name: r.name || "",
  email: r.email,
  topic: r.topic || "",
  message: r.message,
  read: !!r.read_at,
  readAt: r.read_at || null,
  createdAt: r.created_at,
});

// ── Profile ──────────────────────────────────────────────────────────────────
const PROFILE_DEFAULTS = {
  name: "Osman Mohammed Abutazure",
  handle: "1nt1m4cy",
  role: "Penetration Tester & Security Researcher",
  bio: "I find the cracks before attackers do. Web application testing, Active Directory attack paths and reverse engineering, with 4+ years of hands-on practice.",
  about: "",
  availability: "Open to penetration testing engagements and research collaboration.",
  available: "true",
  email: "abutazure@gmail.com",
  github: "https://github.com/1nt1m4cy",
  linkedin: "https://www.linkedin.com/in/osman-mohammed-abutazure-188796305/",
  twitter: "https://twitter.com/abutazure",
  cvUrl: "",
  stat_years: "4+",
  stat_projects: "",
  stat_writeups: "",
};

async function getProfile(db) {
  const { results } = await db.prepare("SELECT key, value FROM profile").all();
  const f = { ...PROFILE_DEFAULTS };
  for (const r of results || []) if (r.value !== null && r.value !== undefined && r.value !== "") f[r.key] = r.value;
  if (/github\.com\/codelearnwithosman\/?$/i.test(f.github)) f.github = PROFILE_DEFAULTS.github;
  return {
    name: f.name,
    handle: f.handle,
    role: f.role,
    bio: f.bio.replace(/<[^>]*>/g, ""),
    about: f.about,
    availability: f.availability,
    available: f.available === "true",
    email: f.email,
    github: f.github,
    linkedin: f.linkedin,
    twitter: f.twitter,
    cvUrl: f.cvUrl,
    stats: { years: f.stat_years, projects: f.stat_projects, writeups: f.stat_writeups },
  };
}

function validateProfile(b) {
  const stats = b.stats && typeof b.stats === "object" ? b.stats : {};
  return {
    name: plain(b.name, "Name", 120, { required: true }),
    handle: plain(b.handle, "Handle", 40),
    role: plain(b.role, "Role", 160, { required: true }),
    bio: plain(b.bio, "Bio", 600, { required: true }),
    about: plain(b.about, "About", 4000, { multiline: true }),
    availability: plain(b.availability, "Availability", 160),
    available: String(bool(b.available ?? true)),
    email: email(b.email, "Email", { required: true }),
    github: url(b.github, "GitHub", { allowRelative: false }),
    linkedin: url(b.linkedin, "LinkedIn", { allowRelative: false }),
    twitter: url(b.twitter, "X / Twitter", { allowRelative: false }),
    cvUrl: url(b.cvUrl, "CV URL"),
    stat_years: plain(stats.years, "Years", 12),
    stat_projects: plain(stats.projects, "Projects stat", 12),
    stat_writeups: plain(stats.writeups, "Writeups stat", 12),
  };
}

// ── Content validation ───────────────────────────────────────────────────────
async function validatePost(b, partial) {
  const out = {};
  const has = k => !partial || b[k] !== undefined;
  if (has("title")) out.title = plain(b.title, "Title", 200, { required: true });
  if (has("excerpt")) out.excerpt = plain(b.excerpt, "Excerpt", 600, { multiline: true });
  if (has("content")) out.content = await sanitizeHtml(b.content);
  if (has("coverImage")) out.cover_image = url(b.coverImage, "Cover image");
  if (has("tag")) out.tag = plain(b.tag, "Tag", 60) || "Writeup";
  if (has("externalUrl")) out.external_url = url(b.externalUrl, "External URL", { allowRelative: false });
  if (has("published")) out.published = bool(b.published) ? 1 : 0;
  if (has("date")) out.post_date = isoDate(b.date, "Date") || new Date().toISOString().slice(0, 10);
  if (b.slug !== undefined) out.slug = slugify(b.slug);
  return out;
}

function validateCert(b, partial) {
  const out = {};
  const has = k => !partial || b[k] !== undefined;
  if (has("name")) out.name = plain(b.name, "Name", 200, { required: true });
  if (has("issuer")) out.issuer = plain(b.issuer, "Issuer", 120, { required: true });
  if (has("date")) out.cert_date = isoDate(b.date, "Date");
  if (has("category")) {
    const cat = String(b.category || "other").toLowerCase();
    if (!CERT_CATEGORIES.has(cat)) throw new HttpError(400, "Category is not recognised");
    out.category = cat;
  }
  if (has("description")) out.description = plain(b.description, "Description", 500, { multiline: true });
  if (has("credentialId")) out.credential_id = plain(b.credentialId, "Credential ID", 120);
  if (has("verifyUrl")) out.verify_url = url(b.verifyUrl, "Verification URL", { allowRelative: false });
  if (has("imageUrl")) out.image_url = url(b.imageUrl, "Image URL");
  if (has("thumbUrl")) out.thumb_url = url(b.thumbUrl, "Thumbnail URL");
  if (has("inProgress")) out.in_progress = bool(b.inProgress) ? 1 : 0;
  if (has("order")) out.sort_order = int(b.order, "Order", 0, 100000);
  return out;
}

async function validateProject(b, partial) {
  const out = {};
  const has = k => !partial || b[k] !== undefined;
  if (has("title")) out.title = plain(b.title, "Title", 200, { required: true });
  if (has("description")) out.description = plain(b.description, "Description", 1000, { multiline: true });
  if (has("tag")) out.tag = plain(b.tag, "Tag", 60);
  if (has("year")) out.year = plain(b.year, "Year", 20);
  if (has("stack")) out.stack = JSON.stringify(list(b.stack, "Stack", 12, 40));
  if (has("link")) out.link = url(b.link, "Link", { allowRelative: false });
  if (has("body")) out.body = await sanitizeHtml(b.body);
  if (has("order")) out.sort_order = int(b.order, "Order", 0, 100000);
  return out;
}

async function uniqueSlug(db, base, excludeId = null) {
  const root = base || "post";
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? root : `${root.slice(0, 95)}-${n + 1}`;
    const row = excludeId
      ? await db.prepare("SELECT id FROM posts WHERE slug = ? AND id != ?").bind(candidate, excludeId).first()
      : await db.prepare("SELECT id FROM posts WHERE slug = ?").bind(candidate).first();
    if (!row) return candidate;
  }
  return `${root.slice(0, 80)}-${crypto.randomUUID().slice(0, 8)}`;
}

async function insertRow(db, table, values) {
  const cols = Object.keys(values);
  await db.prepare(`INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
    .bind(...cols.map(k => values[k])).run();
}

async function updateRow(db, table, id, values) {
  const cols = Object.keys(values);
  if (!cols.length) return;
  await db.prepare(`UPDATE ${table} SET ${cols.map(k => `${k} = ?`).join(", ")} WHERE id = ?`)
    .bind(...cols.map(k => values[k]), id).run();
}

// ── Telegram notification ────────────────────────────────────────────────────
function escapeTelegram(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function notifyTelegram(env, ctx, msg) {
  if (!env.TG_TOKEN || !env.TG_CHAT) return;
  const when = new Date(msg.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Accra" });
  const text = [
    "<b>New portfolio message</b>",
    "",
    `<b>From:</b> ${escapeTelegram(msg.name || "Not given")} &lt;${escapeTelegram(msg.email)}&gt;`,
    msg.topic ? `<b>Topic:</b> ${escapeTelegram(msg.topic)}` : "",
    `<b>Time:</b> ${escapeTelegram(when)} GMT`,
    "",
    escapeTelegram(msg.message.slice(0, 3500)),
  ].filter(line => line !== null).join("\n");
  const p = fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.TG_CHAT, text, parse_mode: "HTML", disable_web_page_preview: true }),
  }).then(r => { if (!r.ok) console.error("telegram status", r.status); })
    .catch(e => console.error("telegram failed", e?.message));
  ctx.waitUntil(p);
}

// ── Upload type detection ────────────────────────────────────────────────────
function detectType(bytes) {
  const b = new Uint8Array(bytes.slice(0, 16));
  const ascii = (start, len) => String.fromCharCode(...b.slice(start, start + len));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && ascii(1, 3) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "webp";
  if (ascii(0, 5) === "%PDF-") return "pdf";
  return null;
}

// ── Routes ───────────────────────────────────────────────────────────────────
const PUBLIC_READ = /^\/(api\/(health|init|all|profile|posts|posts\/[^/]+|posts\/slug\/[^/]+|certs|projects)|uploads\/.+)$/;

const ADMIN_ROUTE = /^\/api\/(?:admin\/posts|messages(?:\/[^/]+(?:\/read)?)?|upload|profile|(?:posts|certs|projects)(?:\/[^/]+)?)$/;

async function deleteById(c, db, table, id) {
  const res = await db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run();
  if (!res.meta?.changes) throw new HttpError(404, "Not found");
  return respond(c, { ok: true });
}

async function handle(request, env, ctx, c) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  const db = env.PORTD1;

  if (method === "GET" && (path === "/api/health" || path === "/api/init")) return respond(c, { ok: true });

  // Uploaded files
  if ((method === "GET" || method === "HEAD") && path.startsWith("/uploads/")) {
    const m = /^\/uploads\/([A-Za-z0-9_-]{1,80})\.(jpg|jpeg|png|webp|gif|pdf)$/.exec(path);
    if (!m) return respond(c, { error: "Not found" }, 404);
    const ext = m[2] === "jpeg" ? "jpg" : m[2];
    const obj = await env.PORT.get(path.slice(1));
    if (!obj) return respond(c, { error: "Not found" }, 404);
    const headers = new Headers({
      ...SECURITY_HEADERS,
      ...c.cors,
      "Content-Type": UPLOAD_TYPES[ext],
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: obj.httpEtag,
      "Content-Disposition": "inline",
    });
    if (ext !== "pdf") headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    if (request.headers.get("If-None-Match") === obj.httpEtag) return new Response(null, { status: 304, headers });
    headers.set("Content-Length", String(obj.size));
    return new Response(method === "HEAD" ? null : obj.body, { headers });
  }

  // ── Auth (private entrypoint only) ──
  if (path.startsWith("/api/auth/") && !c.private) throw new HttpError(404, "Not found");
  if (method === "POST" && path === "/api/auth/login") {
    const key = await clientKey(request, env);
    await rateLimit(db, `login:${key}`, 8, 15 * 60);
    const body = await readJson(request);
    const ok = await secretsMatch(typeof body.secret === "string" ? body.secret : "", env.ADMIN_SECRET);
    if (!ok) {
      await new Promise(r => setTimeout(r, 400));
      throw new HttpError(401, "Incorrect passphrase");
    }
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    const token = b64url(raw);
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = now + SESSION_TTL_S;
    await db.batch([
      db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
      db.prepare("INSERT INTO sessions (token_hash, expires_at, created_at, client) VALUES (?, ?, ?, ?)")
        .bind(hex(await sha256(token)), expiresAt, now, key),
    ]);
    return respond(c, { token, expiresAt: expiresAt * 1000 }, 201);
  }

  if (method === "GET" && path === "/api/auth/session") {
    const s = await requireAdmin(c);
    return respond(c, { ok: true, expiresAt: s.expiresAt * 1000 });
  }

  if (method === "POST" && path === "/api/auth/logout") {
    if (c.session) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(c.session.tokenHash).run();
    return respond(c, { ok: true });
  }

  // ── Public reads ──
  if (method === "GET" && path === "/api/all") {
    const admin = !!c.session;
    const [profile, posts, certs, projects, counts] = await Promise.all([
      getProfile(db),
      db.prepare(admin ? "SELECT * FROM posts ORDER BY post_date DESC, created_at DESC"
        : "SELECT * FROM posts WHERE published = 1 ORDER BY post_date DESC, created_at DESC").all(),
      db.prepare("SELECT * FROM certs ORDER BY sort_order ASC, cert_date DESC, created_at DESC").all(),
      db.prepare("SELECT * FROM projects ORDER BY sort_order ASC, created_at ASC").all(),
      admin ? db.prepare("SELECT (SELECT COUNT(*) FROM posts WHERE published = 0) AS drafts, (SELECT COUNT(*) FROM messages WHERE read_at = '') AS unread").first() : null,
    ]);
    const data = {
      profile,
      posts: (posts.results || []).map(r => mapPost(r, { publicView: !admin })),
      certs: (certs.results || []).map(mapCert),
      projects: (projects.results || []).map(mapProject),
    };
    if (admin) return respond(c, { ...data, draftCount: counts?.drafts ?? 0, unreadCount: counts?.unread ?? 0 });
    return publicJson(c, data, request);
  }

  if (method === "GET" && path === "/api/profile") return publicJson(c, await getProfile(db), request);

  if (method === "GET" && path === "/api/posts") {
    const { results } = await db.prepare("SELECT * FROM posts WHERE published = 1 ORDER BY post_date DESC, created_at DESC").all();
    return publicJson(c, (results || []).map(r => mapPost(r, { withContent: false })), request);
  }

  if (method === "GET" && /^\/api\/posts\/slug\/[^/]+$/.test(path)) {
    let slug;
    try { slug = slugify(decodeURIComponent(path.split("/")[4])); } catch { throw new HttpError(404, "Not found"); }
    const row = await db.prepare(`SELECT * FROM posts WHERE slug = ?${c.session ? "" : " AND published = 1"}`).bind(slug).first();
    if (!row) return respond(c, { error: "Not found" }, 404);
    return c.session ? respond(c, mapPost(row)) : publicJson(c, mapPost(row, { publicView: true }), request);
  }

  if (method === "GET" && /^\/api\/posts\/[^/]+$/.test(path)) {
    const row = await db.prepare(`SELECT * FROM posts WHERE id = ?${c.session ? "" : " AND published = 1"}`).bind(path.split("/")[3]).first();
    if (!row) return respond(c, { error: "Not found" }, 404);
    return c.session ? respond(c, mapPost(row)) : publicJson(c, mapPost(row, { publicView: true }), request);
  }

  if (method === "GET" && path === "/api/certs") {
    const { results } = await db.prepare("SELECT * FROM certs ORDER BY sort_order ASC, cert_date DESC, created_at DESC").all();
    return publicJson(c, (results || []).map(mapCert), request);
  }

  if (method === "GET" && path === "/api/projects") {
    const { results } = await db.prepare("SELECT * FROM projects ORDER BY sort_order ASC, created_at ASC").all();
    return publicJson(c, (results || []).map(mapProject), request);
  }

  // ── Contact ──
  if (method === "POST" && path === "/api/contact") {
    const key = await clientKey(request, env);
    const body = await readJson(request);
    if (typeof body.website === "string" && body.website.trim()) return respond(c, { ok: true }, 201);
    const msg = {
      name: plain(body.name, "Name", 120),
      email: email(body.email, "Email", { required: true }),
      topic: plain(body.topic, "Topic", 80),
      message: plain(body.message, "Message", 5000, { multiline: true, required: true }),
    };
    if (msg.message.length < 10) throw new HttpError(400, "Message must be at least 10 characters");
    await rateLimit(db, `contact:${key}`, 5, 60 * 60);
    await rateLimit(db, "contact:all", 200, 24 * 60 * 60);
    const record = { id: crypto.randomUUID(), ...msg, ip: key, read_at: "", created_at: new Date().toISOString() };
    await insertRow(db, "messages", record);
    notifyTelegram(env, ctx, { ...msg, createdAt: record.created_at });
    return respond(c, { ok: true }, 201);
  }

  // ── Everything below requires the private entrypoint and an admin session ──
  if (!c.private || !ADMIN_ROUTE.test(path)) throw new HttpError(404, "Not found");
  await requireAdmin(c);

  if (method === "GET" && path === "/api/admin/posts") {
    const { results } = await db.prepare("SELECT * FROM posts ORDER BY updated_at DESC").all();
    return respond(c, (results || []).map(r => mapPost(r)));
  }

  if (method === "GET" && path === "/api/messages") {
    const { results } = await db.prepare("SELECT * FROM messages ORDER BY created_at DESC LIMIT 500").all();
    return respond(c, (results || []).map(mapMessage));
  }

  let m;
  if (method === "PUT" && (m = /^\/api\/messages\/([^/]+)\/read$/.exec(path))) {
    const body = request.headers.get("Content-Type") ? await readJson(request).catch(() => ({})) : {};
    const unread = body.read === false;
    const row = await db.prepare("UPDATE messages SET read_at = ? WHERE id = ? RETURNING *").bind(unread ? "" : new Date().toISOString(), m[1]).first();
    if (!row) throw new HttpError(404, "Not found");
    return respond(c, mapMessage(row));
  }
  if (method === "DELETE" && (m = /^\/api\/messages\/([^/]+)$/.exec(path))) {
    return deleteById(c, db, "messages", m[1]);
  }

  if (method === "POST" && path === "/api/upload") {
    const declared = Number(request.headers.get("Content-Length") || 0);
    if (declared > MAX_UPLOAD_BYTES + 64 * 1024) throw new HttpError(413, "File too large (max 8 MB)");
    let form;
    try { form = await request.formData(); } catch { throw new HttpError(400, "Expected multipart form data"); }
    const file = form.get("file");
    if (!file || typeof file === "string") throw new HttpError(400, "No file provided");
    if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, "File too large (max 8 MB)");
    const buf = await file.arrayBuffer();
    const ext = detectType(buf);
    if (!ext) throw new HttpError(415, "Only JPEG, PNG, WebP, GIF and PDF files are allowed");
    const key = `uploads/${crypto.randomUUID()}.${ext}`;
    await env.PORT.put(key, buf, { httpMetadata: { contentType: UPLOAD_TYPES[ext] } });
    return respond(c, { url: `${c.publicOrigin}/${key}`, key, type: UPLOAD_TYPES[ext] }, 201);
  }

  if (method === "PUT" && path === "/api/profile") {
    const fields = validateProfile(await readJson(request));
    await db.batch(Object.entries(fields).map(([k, v]) =>
      db.prepare("INSERT INTO profile (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, v)));
    return respond(c, await getProfile(db));
  }

  // Posts
  if (method === "POST" && path === "/api/posts") {
    const b = await readJson(request);
    const v = await validatePost(b, false);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    v.slug = await uniqueSlug(db, v.slug || slugify(v.title) || id.slice(0, 8));
    await insertRow(db, "posts", { id, ...v, tag_color: "accent", created_at: now, updated_at: now });
    return respond(c, mapPost(await db.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first()), 201);
  }
  if ((m = /^\/api\/posts\/([^/]+)$/.exec(path)) && (method === "PUT" || method === "DELETE")) {
    const id = m[1];
    if (method === "DELETE") return deleteById(c, db, "posts", id);
    if (!(await db.prepare("SELECT id FROM posts WHERE id = ?").bind(id).first())) throw new HttpError(404, "Not found");
    const v = await validatePost(await readJson(request), true);
    if (v.slug !== undefined) v.slug = await uniqueSlug(db, v.slug || id.slice(0, 8), id);
    await updateRow(db, "posts", id, { ...v, updated_at: new Date().toISOString() });
    return respond(c, mapPost(await db.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first()));
  }

  // Certifications
  if (method === "POST" && path === "/api/certs") {
    const v = validateCert(await readJson(request), false);
    const id = crypto.randomUUID();
    await insertRow(db, "certs", { id, ...v, created_at: new Date().toISOString() });
    return respond(c, mapCert(await db.prepare("SELECT * FROM certs WHERE id = ?").bind(id).first()), 201);
  }
  if ((m = /^\/api\/certs\/([^/]+)$/.exec(path)) && (method === "PUT" || method === "DELETE")) {
    const id = m[1];
    if (method === "DELETE") return deleteById(c, db, "certs", id);
    if (!(await db.prepare("SELECT id FROM certs WHERE id = ?").bind(id).first())) throw new HttpError(404, "Not found");
    await updateRow(db, "certs", id, validateCert(await readJson(request), true));
    return respond(c, mapCert(await db.prepare("SELECT * FROM certs WHERE id = ?").bind(id).first()));
  }

  // Projects
  if (method === "POST" && path === "/api/projects") {
    const v = await validateProject(await readJson(request), false);
    const id = crypto.randomUUID();
    await insertRow(db, "projects", { id, ...v, tag_color: "accent", accent_color: "accent", created_at: new Date().toISOString() });
    return respond(c, mapProject(await db.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first()), 201);
  }
  if ((m = /^\/api\/projects\/([^/]+)$/.exec(path)) && (method === "PUT" || method === "DELETE")) {
    const id = m[1];
    if (method === "DELETE") return deleteById(c, db, "projects", id);
    if (!(await db.prepare("SELECT id FROM projects WHERE id = ?").bind(id).first())) throw new HttpError(404, "Not found");
    await updateRow(db, "projects", id, await validateProject(await readJson(request), true));
    return respond(c, mapProject(await db.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first()));
  }

  throw new HttpError(404, "Not found");
}

const METHODS = ["GET", "HEAD", "POST", "PUT", "DELETE"];

function publicOrigin(env, fallback) {
  const v = String(env.PUBLIC_ORIGIN || "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^/]+$/.test(v) ? v : fallback;
}

async function run(request, env, ctx, c) {
  try {
    return await handle(request, env, ctx, c);
  } catch (e) {
    if (e instanceof HttpError) return respond(c, { error: e.message }, e.status, e.extra);
    console.error("unhandled", e?.stack || e);
    return respond(c, { error: "Something went wrong. Please try again." }, 500);
  }
}

// Public internet. Read-only content plus the contact form.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const isPublicRead = (request.method === "GET" || request.method === "HEAD") && PUBLIC_READ.test(path);
    const c = { cors: corsHeaders(request, env, isPublicRead), session: null, private: false, publicOrigin: url.origin };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...c.cors } });
    }
    if (!METHODS.includes(request.method)) return respond(c, { error: "Method not allowed" }, 405);
    const isWrite = request.method !== "GET" && request.method !== "HEAD";
    if (isWrite) {
      if (path !== "/api/contact") return respond(c, { error: "Not found" }, 404);
      const origin = request.headers.get("Origin");
      if (!origin) return respond(c, { error: "Origin required" }, 403);
      if (!allowedOrigins(env).has(origin)) return respond(c, { error: "Origin not allowed" }, 403);
    }
    pruneLater(ctx, env.PORTD1);
    return run(request, env, ctx, c);
  },
};

// Private entrypoint for the mycyadm admin worker (service binding with entrypoint = "AdminApi").
// It is not routable from the internet, so it trusts the CF-Connecting-IP header that
// mycyadm copies from the visitor's original request.
export class AdminApi extends WorkerEntrypoint {
  async fetch(request) {
    const { env, ctx } = this;
    const c = { cors: {}, session: null, private: true, publicOrigin: publicOrigin(env, "https://portfolio.louisablq.workers.dev") };
    if (!METHODS.includes(request.method)) return respond(c, { error: "Method not allowed" }, 405);
    if (!env.ADMIN_SECRET) {
      console.error("ADMIN_SECRET is not configured");
      return respond(c, { error: "Service unavailable" }, 503);
    }
    try {
      c.session = await sessionFor(request, env.PORTD1);
    } catch (e) {
      console.error("session lookup failed", e?.message);
      return respond(c, { error: "Something went wrong. Please try again." }, 500);
    }
    pruneLater(ctx, env.PORTD1);
    return run(request, env, ctx, c);
  }
}
