import { Fragment, type ReactNode } from "react";
import { Sheet } from "./Sheet";
import { RichText } from "./RichText";
import { Icon } from "./Icon";
import { safeUrl } from "../lib/format";

export interface ReaderDoc {
  key: string;
  title: string;
  meta: string[];
  tags: string[];
  html: string;
  fallback: string;
  link?: { href: string; label: string };
}

export function Reader({ doc, open, onClose }: { doc: ReaderDoc | null; open: boolean; onClose: () => void }) {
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
          {href && doc?.link && (
            <p className="reader__actions">
              <a className="btn btn--accent" href={href} target="_blank" rel="noopener noreferrer">
                {doc.link.label}
                <Icon name="external" />
              </a>
            </p>
          )}
        </article>
      </div>
    </Sheet>
  );
}
