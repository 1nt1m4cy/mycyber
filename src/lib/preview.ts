import type { Post, PostPreview } from "./types";
import { safeUrl } from "./format";

// Card previews are derived with plain string parsing so the same result comes
// out of the build (Node), the browser and the admin preview.

const IMG_SRC = /<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const PRE = /<pre\b[^>]*>([\s\S]*?)<\/pre>/i;
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
  });
}

/** Every image URL in a body, in order, normalized the same way as covers. */
export function contentImages(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(IMG_SRC)) {
    const src = safeUrl(decode(m[1] ?? m[2] ?? m[3] ?? ""));
    if (src) out.push(src);
  }
  return out;
}

const MAX_LINES = 7;

function wrap(text: string, width = 44, max = 4): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      if (lines.length === max) return lines;
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/** Cover first, then the first screenshot, then the first commands, then the excerpt. */
export function postPreview(p: Pick<Post, "coverImage" | "content" | "excerpt" | "slug">): PostPreview {
  const src = safeUrl(p.coverImage) || contentImages(p.content)[0];
  if (src) return { kind: "image", src };
  const pre = PRE.exec(p.content);
  const code = pre
    ? decode(pre[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""))
        .split("\n")
        .map(l => l.replace(/\s+$/, "").slice(0, 160))
        .filter(l => l.trim())
        .slice(0, MAX_LINES)
    : [];
  if (code.length) return { kind: "code", lines: code };
  return { kind: "code", lines: [`$ cat ${p.slug || "writeup"}.md`, ...wrap(p.excerpt)] };
}

/** The cover to show above a writeup body, unless the body already shows that image. */
export function readerCover(p: Pick<Post, "coverImage" | "content" | "externalUrl">): string {
  const cover = safeUrl(p.coverImage);
  if (!cover || safeUrl(p.externalUrl)) return cover;
  return contentImages(p.content).includes(cover) ? "" : cover;
}
