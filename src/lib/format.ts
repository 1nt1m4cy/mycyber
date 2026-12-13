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

const parse = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const formatMonth = (iso: string) => {
  const d = parse(iso);
  return d ? monthYear.format(d) : "";
};

export const formatDay = (iso: string) => {
  const d = parse(iso);
  return d ? fullDate.format(d) : "";
};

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
