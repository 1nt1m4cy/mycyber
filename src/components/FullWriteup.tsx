import { useEffect } from "react";
import type { Post } from "../lib/types";
import { formatDay, readMinutes, safeUrl } from "../lib/format";
import { readerCover } from "../lib/preview";
import { RichText } from "./RichText";

interface FullWriteupProps {
  post: Post;
  posts: Post[];
  author: string;
  onNavigate: (slug: string) => void;
}

export function FullWriteup({ post, posts, author, onNavigate }: FullWriteupProps) {
  const index = posts.findIndex(item => item.slug === post.slug);
  const previous = index > 0 ? posts[index - 1] : null;
  const next = index >= 0 && index < posts.length - 1 ? posts[index + 1] : null;
  const cover = readerCover(post);
  const original = safeUrl(post.externalUrl);
  const minutes = original ? 0 : readMinutes(post.content);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${post.title} · ${author}`;
    return () => { document.title = previousTitle; };
  }, [author, post.title]);

  return (
    <div className="full-writeup">
      <a className="skip" href="#writeup-content">Skip to writeup</a>
      <header className="full-writeup__top">
        <a className="full-writeup__back" href="/#writeups" aria-label="Back to portfolio writeups">
          <span aria-hidden="true">←</span> Portfolio
        </a>
        <p className="full-writeup__count">
          {index >= 0 ? `${String(index + 1).padStart(2, "0")} / ${String(posts.length).padStart(2, "0")}` : "WRITEUP"}
        </p>
        <span className="full-writeup__brand">{author}</span>
      </header>

      <main className="full-writeup__main" id="writeup-content">
        <article className="full-writeup__article">
          <p className="full-writeup__eyebrow">
            {post.tag && <span>{post.tag}</span>}
            {post.date && <time dateTime={post.date}>{formatDay(post.date)}</time>}
            {minutes > 0 && <span>{minutes} min read</span>}
          </p>
          <h1>{post.title}</h1>
          {post.excerpt && <p className="full-writeup__excerpt">{post.excerpt}</p>}
          {cover && (
            <figure className="full-writeup__cover">
              <img src={cover} alt={`${post.title} cover`} decoding="async" fetchPriority="high" />
            </figure>
          )}
          {post.content
            ? <RichText className="prose full-writeup__body" html={post.content} />
            : <p className="full-writeup__empty">{original ? "This writeup is hosted on the linked research page." : "The full writeup will be published here soon."}</p>}
          {original && (
            <p className="full-writeup__original">
              <a className="btn btn--accent" href={original} target="_blank" rel="noopener noreferrer">
                Read the original
                <span aria-hidden="true">↗</span>
              </a>
            </p>
          )}

          <nav className="writeup-navigation" aria-label="Previous and next writeups">
            <button
              className="writeup-navigation__item"
              type="button"
              disabled={!previous}
              onClick={() => previous?.slug && onNavigate(previous.slug)}
              aria-label={previous ? `Previous writeup: ${previous.title}` : "No previous writeup"}
            >
              <span className="writeup-navigation__label">← Previous writeup</span>
              <span className="writeup-navigation__title">{previous?.title || "You’re at the beginning"}</span>
            </button>
            <button
              className="writeup-navigation__item writeup-navigation__item--next"
              type="button"
              disabled={!next}
              onClick={() => next?.slug && onNavigate(next.slug)}
              aria-label={next ? `Next writeup: ${next.title}` : "No next writeup"}
            >
              <span className="writeup-navigation__label">Next writeup →</span>
              <span className="writeup-navigation__title">{next?.title || "You’re at the end"}</span>
            </button>
          </nav>
          <a className="full-writeup__back-bottom" href="/#writeups">Back to all writeups</a>
        </article>
      </main>
    </div>
  );
}

// The reading page's shape in placeholder bars, shown while the live content is on
// its way. The build also renders it into index.html, outside the app root, so a
// direct link paints this layout before any JavaScript has run.
export function FullWriteupSkeleton() {
  const bar = (cls: string, n = 1) => Array.from({ length: n }, (_, i) => <span className={`sk ${cls}`} key={i} />);
  return (
    <div className="full-writeup full-writeup--skeleton" aria-hidden="true">
      <div className="full-writeup__top">
        {bar("sk--back")}
        {bar("sk--count")}
        {bar("sk--brand")}
      </div>
      <div className="full-writeup__main">
        {bar("sk--eyebrow")}
        <div className="sk-title">{bar("sk--h1", 2)}</div>
        <div className="sk-text sk-text--lede">{bar("sk--line", 2)}</div>
        {bar("sk--cover")}
        <div className="sk-text">{bar("sk--line", 6)}</div>
      </div>
    </div>
  );
}

export function FullWriteupUnavailable({ loading = false }: { loading?: boolean }) {
  if (loading) {
    return (
      <main className="full-writeup-loading" aria-busy="true" aria-live="polite">
        <p className="sr-only">Loading writeup</p>
        <FullWriteupSkeleton />
      </main>
    );
  }
  return (
    <main className="full-writeup-state" aria-live="polite">
      <p className="full-writeup-state__code">404</p>
      <h1>Writeup not found</h1>
      <p>This writeup may have been unpublished or moved.</p>
      <a className="btn btn--accent" href="/#writeups">Back to all writeups</a>
    </main>
  );
}
