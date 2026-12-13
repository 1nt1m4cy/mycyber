import type { Post, Project } from "../lib/types";
import { formatDay, isExternal, readMinutes, safeUrl } from "../lib/format";
import { Icon } from "./Icon";
import { SectionHead } from "./Expertise";

export function Work({ projects, onOpen }: { projects: Project[]; onOpen: (p: Project) => void }) {
  return (
    <section className="section" id="work" aria-labelledby="work-title">
      <div className="wrap">
        <SectionHead id="work-title" title="Selected work" lede="Research and builds, documented well enough for someone else to reproduce." />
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
    </section>
  );
}

export function Writeups({ posts, onOpen }: { posts: Post[]; onOpen: (p: Post) => void }) {
  return (
    <section className="section" id="writeups" aria-labelledby="writeups-title">
      <div className="wrap">
        <SectionHead id="writeups-title" title="Writeups" lede="Machine walkthroughs and research notes, step by step." />
        {posts.length === 0 ? (
          <p className="empty">The first writeup is being edited.</p>
        ) : (
          <ol className="posts">
            {posts.map(p => {
              const external = safeUrl(p.externalUrl);
              const cover = safeUrl(p.coverImage);
              const minutes = external ? 0 : readMinutes(p.content);
              const host = isExternal(external) ? new URL(external).hostname.replace(/^www\./, "") : "";
              return (
                <li className="row row--post" key={p.id}>
                  <div>
                    {cover && <img className="post-cover" src={cover} alt="" width={160} height={90} loading="lazy" decoding="async" />}
                    <p className="row__meta">
                      {p.date && (
                        <time className="mono" dateTime={p.date}>
                          {formatDay(p.date)}
                        </time>
                      )}
                      {minutes > 0 && <span>{minutes} min read</span>}
                      {host && <span>{host === "github.com" ? "On GitHub" : host}</span>}
                    </p>
                  </div>
                  <div>
                    <h3 className="row__title">
                      {external ? (
                        <a className="row__link" href={external} target="_blank" rel="noopener noreferrer">
                          {p.title}
                        </a>
                      ) : (
                        <button className="row__link" type="button" onClick={() => onOpen(p)} aria-haspopup="dialog">
                          {p.title}
                        </button>
                      )}
                    </h3>
                    {p.excerpt && <p className="row__desc">{p.excerpt}</p>}
                    {p.tag && (
                      <ul className="tags" aria-label="Topic">
                        <li>{p.tag}</li>
                      </ul>
                    )}
                  </div>
                  <span className={`row__go${external ? "" : " row__go--arrow"}`} aria-hidden="true">
                    <Icon name={external ? "external" : "arrow"} />
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
