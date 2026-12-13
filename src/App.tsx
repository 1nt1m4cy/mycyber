import { useCallback, useEffect, useRef, useState } from "react";
import type { Content, Post, Project } from "./lib/types";
import { fetchLive } from "./lib/content";
import { formatDay, readMinutes, safeUrl } from "./lib/format";
import { useActiveSection, useScrolled } from "./hooks/useActiveSection";
import { Footer, TabBar, Topbar } from "./components/Chrome";
import { Hero } from "./components/Hero";
import { Expertise } from "./components/Expertise";
import { Work, Writeups } from "./components/Rows";
import { Certifications } from "./components/Certifications";
import { About } from "./components/About";
import { Contact } from "./components/Contact";
import { Reader, type ReaderDoc } from "./components/Reader";

const SECTIONS = ["top", "expertise", "work", "certifications", "writeups", "about", "contact"] as const;
const POST_PARAM = "post";

const projectDoc = (p: Project): ReaderDoc => ({
  key: `project:${p.id}`,
  title: p.title,
  meta: [p.tag, p.year],
  tags: p.stack,
  html: p.body,
  fallback: p.description,
  link: p.link ? { href: p.link, label: /github\.com/i.test(p.link) ? "View on GitHub" : "Open project" } : undefined,
});

const postDoc = (p: Post): ReaderDoc => {
  const external = safeUrl(p.externalUrl);
  const minutes = external ? 0 : readMinutes(p.content);
  return {
    key: `post:${p.id}`,
    title: p.title,
    meta: [formatDay(p.date), minutes ? `${minutes} min read` : ""],
    tags: p.tag ? [p.tag] : [],
    html: external ? "" : p.content,
    fallback: p.excerpt,
    link: external ? { href: external, label: "Read the original" } : undefined,
  };
};

function setPostParam(slug: string) {
  const url = new URL(location.href);
  if (slug) url.searchParams.set(POST_PARAM, slug);
  else url.searchParams.delete(POST_PARAM);
  if (url.href !== location.href) history.replaceState(history.state, "", url);
}

export function App({ initial }: { initial: Content }) {
  const [data, setData] = useState(initial);
  const [reader, setReader] = useState<{ doc: ReaderDoc | null; open: boolean }>({ doc: null, open: false });
  const active = useActiveSection(SECTIONS);
  const scrolled = useScrolled();
  const deepLink = useRef<string | null>(null);
  const [liveDone, setLiveDone] = useState(false);

  useEffect(() => {
    deepLink.current = new URLSearchParams(location.search).get(POST_PARAM);
    let active: AbortController | undefined;
    const refresh = async () => {
      active?.abort();
      const ctrl = new AbortController();
      active = ctrl;
      try {
        const live = await fetchLive(ctrl.signal);
        if (live && !ctrl.signal.aborted) setData(live);
      } catch {
        // Keep the last published content if the API cannot be reached.
      } finally {
        if (!ctrl.signal.aborted) setLiveDone(true);
      }
    };
    const onVisible = () => { if (!document.hidden) void refresh(); };
    void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initial]);

  const openPost = useCallback((p: Post) => {
    setReader({ doc: postDoc(p), open: true });
    if (p.slug) setPostParam(p.slug);
  }, []);

  const openProject = useCallback((p: Project) => {
    setReader({ doc: projectDoc(p), open: true });
  }, []);

  const closeReader = useCallback(() => {
    setReader(r => (r.open ? { ...r, open: false } : r));
    setPostParam("");
  }, []);

  useEffect(() => {
    const slug = deepLink.current;
    if (!slug) return;
    const post = data.posts.find(p => p.slug === slug);
    if (post) {
      deepLink.current = null;
      openPost(post);
    } else if (liveDone) {
      deepLink.current = null;
      setPostParam("");
    }
  }, [data, liveDone, openPost]);

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Topbar active={active} scrolled={scrolled} />
      <main id="main">
        <Hero data={data} />
        <Expertise />
        <Work projects={data.projects} onOpen={openProject} />
        <Certifications certs={data.certs} />
        <Writeups posts={data.posts} onOpen={openPost} />
        <About profile={data.profile} />
        <Contact profile={data.profile} />
      </main>
      <Footer name={data.profile.name} handle={data.profile.handle} />
      <TabBar active={active} />
      <Reader doc={reader.doc} open={reader.open} onClose={closeReader} />
    </>
  );
}
