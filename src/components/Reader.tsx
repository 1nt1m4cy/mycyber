import { Fragment, type ReactNode } from "react";
import { Sheet } from "./Sheet";
import { RichText } from "./RichText";
import { Icon } from "./Icon";
import { formatDay, readMinutes, safeUrl } from "../lib/format";
import { readerCover } from "../lib/preview";
import type { Post, Project } from "../lib/types";

export interface ReaderDoc {
  key: string;
  title: string;
  meta: string[];
  tags: string[];
  coverImage?: string;
  fullPageHref?: string;
  html: string;
  fallback: string;
  link?: { href: string; label: string };
}

export const projectDoc = (p: Project): ReaderDoc => ({
  key: `project:${p.id}`,
  title: p.title,
  meta: [p.tag, p.year],
  tags: p.stack,
  html: p.body,
  fallback: p.description,
  link: p.link ? { href: p.link, label: /github\.com/i.test(p.link) ? "View on GitHub" : "Open project" } : undefined,
});

export const postDoc = (p: Post): ReaderDoc => {
  const external = safeUrl(p.externalUrl);
  const minutes = external ? 0 : readMinutes(p.content);
  return {
    key: `post:${p.id}`,
    title: p.title,
    meta: [formatDay(p.date), minutes ? `${minutes} min read` : ""],
    tags: p.tag ? [p.tag] : [],
    coverImage: readerCover(p),
    fullPageHref: p.slug ? `/?read=${encodeURIComponent(p.slug)}` : undefined,
    html: external ? "" : p.content,
    fallback: p.excerpt,
    link: external ? { href: external, label: "Read the original" } : undefined,
  };
};

export function Reader({ doc, open, onClose, showFullPageLink = false }: { doc: ReaderDoc | null; open: boolean; onClose: () => void; showFullPageLink?: boolean }) {
  const href = doc?.link ? safeUrl(doc.link.href) : "";
  let meta: ReactNode = null;
  if (doc) {
    meta = doc.meta.filter(Boolean).map((m, i) => (
      <Fragment key={m}>
        {i > 0 && <span aria-hidden="true"> · </span>}
        <span>{m}</span>
      </Fragment>
    ));
  }
  return (
    <Sheet open={open} onClose={onClose} labelledBy="reader-title" meta={meta}>
      <div className="sheet__body">
        <article className="reader" key={doc?.key}>
          <h2 className="reader__title" id="reader-title">
            {doc?.title}
          </h2>
          {doc?.coverImage && <img className="reader__cover" src={doc.coverImage} alt={`${doc.title} cover`} decoding="async" />}
          {doc && doc.tags.length > 0 && (
            <ul className="tags" aria-label="Stack">
              {doc.tags.map(t => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          {doc &&
            (doc.html ? (
              <RichText className="prose reader__content" html={doc.html} />
            ) : (
              <div className="prose reader__content">
                <p>{doc.fallback}</p>
              </div>
            ))}
          {(showFullPageLink && doc?.fullPageHref || href && doc?.link) && (
            <p className="reader__actions">
              {showFullPageLink && doc?.fullPageHref && (
                <a className="btn btn--accent" href={doc.fullPageHref} target="_blank" rel="noopener noreferrer">
                  Read full page
                  <Icon name="arrow" />
                </a>
              )}
              {href && doc?.link && (
                <a className="btn btn--ghost" href={href} target="_blank" rel="noopener noreferrer">
                  {doc.link.label}
                  <Icon name="external" />
                </a>
              )}
            </p>
          )}
        </article>
      </div>
    </Sheet>
  );
}
