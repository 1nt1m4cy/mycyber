import { useRef, useState } from "react";
import type { Post, Project } from "../lib/types";
import { formatDay, isExternal, readMinutes, safeUrl } from "../lib/format";
import { postPreview } from "../lib/preview";
import { highlight } from "../lib/highlight";
import { Icon } from "./Icon";
import { SectionHead } from "./Expertise";

export function Work({ projects, onOpen }: { projects: Project[]; onOpen: (p: Project) => void }) {
  return (
    <section className="section" id="work" aria-labelledby="work-title">
      <div className="wrap">
        <SectionHead id="work-title" title="Selected work" lede="Research and builds, documented well enough for someone else to reproduce." />
        <div className="cms">
          {projects.length === 0 ? (
            <p className="empty">Case studies are on their way.</p>
          ) : (
            <ol className="projects">
              {projects.map(p => (
                <li className="row" key={p.id}>
                  <p className="row__meta">
                    {p.year && <span className="mono">{p.year}</span>}
                    {p.tag && <span>{p.tag}</span>}
                  </p>
                  <div>
                    <h3 className="row__title">
                      <button className="row__link" type="button" onClick={() => onOpen(p)} aria-haspopup="dialog">
                        {p.title}
                      </button>
                    </h3>
                    {p.description && <p className="row__desc">{p.description}</p>}
                    {p.stack.length > 0 && (
                      <ul className="tags" aria-label="Stack">
                        {p.stack.map(t => (
                          <li key={t}>{t}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <span className="row__go row__go--arrow" aria-hidden="true">
                    <Icon name="arrow" />
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}

export function Writeups({ posts, onOpen }: { posts: Post[]; onOpen: (p: Post) => void }) {
  const [page, setPage] = useState(0);
  // Six fills the three-column desktop grid (and the two-column tablet grid) evenly.
  const pageSize = 6;
  const pageCount = Math.ceil(posts.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const visible = posts.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const list = useRef<HTMLOListElement>(null);
  // Controls sit under the list, so bring the new page's first card back into view
  // (on phones the list is a sideways rail, so rewind that too).
  const goToPage = (next: number) => {
    setPage(next);
    list.current?.scrollTo({ left: 0 });
    const section = document.getElementById("writeups");
    if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView({ block: "start" });
  };
  return (
    <section className="section" id="writeups" aria-labelledby="writeups-title">
      <div className="wrap">
        <SectionHead id="writeups-title" title="Writeups" lede="Machine walkthroughs and research notes, step by step." />
        <div className="cms">
          {posts.length === 0 ? (
            <p className="empty">The first writeup is being edited.</p>
          ) : (
            <>
              <ol className="posts" ref={list}>
                {visible.map(p => {
                  const external = safeUrl(p.externalUrl);
                  const minutes = p.minutes ?? (external ? 0 : readMinutes(p.content));
                  const preview = p.preview ?? postPreview(p);
                  const host = isExternal(external) ? new URL(external).hostname.replace(/^www\./, "") : "";
                  return (
                    <li className="row row--post" key={p.id}>
                      {preview.kind === "image" ? (
                        <span className="post-cover-frame">
                          <img className="post-cover" src={preview.src} alt="" loading="lazy" decoding="async" />
                        </span>
                      ) : (
                        <span className="post-cover-frame post-cover-frame--code" aria-hidden="true">
                          <span className="post-term">
                            <span className="post-term__bar">~/writeups/{p.slug || "notes"}</span>
                            <code className="post-term__code">
                              {highlight(preview.lines.join("\n")).lines.map((toks, i) => (
                                <span key={i}>
                                  {toks.length ? toks.map(([cls, text], j) => cls ? <span className={`t-${cls}`} key={j}>{text}</span> : text) : " "}
                                </span>
                              ))}
                            </code>
                          </span>
                        </span>
                      )}
                      <div className="post-body">
                        <p className="row__meta">
                          {p.date && (
                            <time className="mono" dateTime={p.date}>
                              {formatDay(p.date)}
                            </time>
                          )}
                          {minutes > 0 && <span>{minutes} min read</span>}
                          {host && <span>{host === "github.com" ? "On GitHub" : host}</span>}
                        </p>
                        <h3 className="row__title">
                          <button className="row__link" type="button" onClick={() => onOpen(p)} aria-haspopup="dialog">
                            {p.title}
                          </button>
                        </h3>
                        {p.excerpt && <p className="row__desc">{p.excerpt}</p>}
                        {p.tag && (
                          <ul className="tags" aria-label="Topic">
                            <li>{p.tag}</li>
                          </ul>
                        )}
                      </div>
                      <span className="row__go row__go--arrow" aria-hidden="true">
                        <Icon name="arrow" />
                      </span>
                    </li>
                  );
                })}
              </ol>
              {pageCount > 1 && (
                <nav className="posts-pagination" aria-label="Writeup pages">
                  <button className="btn btn--ghost btn--sm" type="button" disabled={currentPage === 0} onClick={() => goToPage(currentPage - 1)}>
                    Previous writeups
                  </button>
                  <p aria-live="polite">
                    Showing {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, posts.length)} of {posts.length}
                  </p>
                  <button className="btn btn--ghost btn--sm" type="button" disabled={currentPage >= pageCount - 1} onClick={() => goToPage(currentPage + 1)}>
                    Next writeups
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
