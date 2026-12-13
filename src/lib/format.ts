// Only http(s), mailto (when allowed) and same-site root-relative paths are ever
// placed into href or src. Anything else, including javascript:, data: and
// protocol-relative URLs, resolves to an empty string and the element is omitted.
export function safeUrl(value: string, { mailto = false } = {}): string {
  const v = (value || "").trim();
  if (!v) return "";
  if (v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\")) return v;
  try {
    const u = new URL(v);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
    if (mailto && u.protocol === "mailto:") return u.href;
  } catch {
    /* not a URL */
  }
  return "";
}

export const isExternal = (url: string) => /^https?:/i.test(url);

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function normalizeDate(raw: unknown): string {
  if (typeof raw !== "string" || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(raw)) return "";
  const iso = (raw + "-01-01").slice(0, 10);
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().startsWith(iso) ? raw : "";
}

function displayDate(raw: string, showDay: boolean) {
  const iso = normalizeDate(raw);
  if (iso.length <= 4) return iso;
  const d = new Date(`${iso.length === 7 ? `${iso}-01` : iso}T00:00:00Z`);
  return (showDay && iso.length === 10 ? fullDate : monthYear).format(d);
}

export const formatMonth = (iso: string) => displayDate(iso, false);
export const formatDay = (iso: string) => displayDate(iso, true);

export function readMinutes(html: string): number {
  const words = html.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length;
  return words ? Math.max(1, Math.round(words / 200)) : 0;
}

export const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);

export const mailto = (email: string) => (/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? `mailto:${email}` : "");
