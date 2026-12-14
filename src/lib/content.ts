import type { Cert, CertCategory, Content, Post, Profile, Project } from "./types";
import { normalizeDate, readMinutes, safeUrl } from "./format";
import { postPreview } from "./preview";

// Everything that reaches the UI passes through here, whether it came from the
// bundled snapshot or the live API. Unknown fields are dropped, types are coerced
// and lengths are capped, so a malformed response can never break rendering.

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 500): string => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isObj).slice(0, 200) : []);
const url = (v: unknown) => str(v, 2048);

export const CATEGORIES: Record<CertCategory, string> = {
  offensive: "Offensive",
  appsec: "AppSec",
  defense: "Defense",
  foundations: "Foundations",
  other: "Other",
};

const category = (v: unknown): CertCategory => {
  const s = str(v, 32).toLowerCase();
  return s in CATEGORIES ? (s as CertCategory) : "other";
};

function profile(r: Raw): Profile {
  const stats = isObj(r.stats) ? r.stats : {};
  return {
    name: str(r.name, 120) || "Osman Mohammed Abutazure",
    handle: str(r.handle, 60),
    role: str(r.role, 160),
    bio: str(r.bio, 600),
    about: str(r.about, 6000),
    availability: str(r.availability, 300),
    available: r.available !== false,
    email: str(r.email, 254),
    github: url(r.github),
    linkedin: url(r.linkedin),
    twitter: url(r.twitter),
    cvUrl: url(r.cvUrl),
    stats: { years: str(stats.years, 12), projects: str(stats.projects, 12), writeups: str(stats.writeups, 12) },
  };
}

const cert = (r: Raw): Cert => ({
  id: str(r.id, 80),
  name: str(r.name, 200),
  issuer: str(r.issuer, 160),
  date: normalizeDate(r.date),
  category: category(r.category),
  description: str(r.description, 1200),
  credentialId: str(r.credentialId, 160),
  verifyUrl: url(r.verifyUrl),
  imageUrl: url(r.imageUrl),
  thumbUrl: url(r.thumbUrl),
  inProgress: r.inProgress === true,
});

const project = (r: Raw): Project => ({
  id: str(r.id, 80),
  title: str(r.title, 200),
  description: str(r.description, 1200),
  tag: str(r.tag, 80),
  year: str(r.year, 12),
  stack: Array.isArray(r.stack) ? r.stack.map(s => str(s, 60)).filter(Boolean).slice(0, 12) : [],
  link: url(r.link),
  body: str(r.body, 200_000),
});

const post = (r: Raw): Post => {
  const p = {
    id: str(r.id, 80),
    title: str(r.title, 200),
    slug: str(r.slug, 120),
    excerpt: str(r.excerpt, 1200),
    content: str(r.content, 400_000),
    coverImage: url(r.coverImage),
    tag: str(r.tag, 80),
    externalUrl: url(r.externalUrl),
    date: normalizeDate(r.date),
  };
  const minutes = safeUrl(p.externalUrl) ? 0 : readMinutes(p.content);
  return { ...p, minutes, preview: postPreview(p) };
};

export const EMPTY: Content = { profile: profile({}), certs: [], projects: [], posts: [] };

export function normalize(raw: unknown): Content | null {
  if (!isObj(raw) || !isObj(raw.profile) || !Array.isArray(raw.certs) || !Array.isArray(raw.projects) || !Array.isArray(raw.posts)) return null;
  return {
    profile: profile(raw.profile),
    certs: list(raw.certs).map(cert).filter(c => c.id && c.name),
    projects: list(raw.projects).map(project).filter(p => p.id && p.title),
    posts: list(raw.posts).filter(p => p.published !== false).map(post).filter(p => p.id && p.title),
  };
}

export const API_BASE =
  typeof location !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? "http://127.0.0.1:8787"
    : "https://portfolio.louisablq.workers.dev";

export async function fetchLive(signal: AbortSignal): Promise<Content | null> {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  const timer = setTimeout(stop, 8000);
  signal.addEventListener("abort", stop, { once: true });
  try {
    const res = await fetch(`${API_BASE}/api/all`, {
      signal: ctrl.signal,
      // Mirrors the <link rel="preload" as="fetch" crossorigin="anonymous"> in index.html
      // (same URL, credentials mode and headers) so the request that started with the HTML
      // is reused instead of sent twice. Cross-origin, so no cookies are sent.
      credentials: "same-origin",
      referrerPolicy: "strict-origin-when-cross-origin",
    });
    if (!res.ok || !(res.headers.get("content-type") || "").includes("application/json")) return null;
    return normalize(await res.json());
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

export const stats = (c: Content) => ({
  years: c.profile.stats.years || "",
  certs: String(c.certs.filter(x => !x.inProgress).length),
  projects: c.profile.stats.projects || String(c.projects.length),
  writeups: c.profile.stats.writeups || String(c.posts.length),
});
