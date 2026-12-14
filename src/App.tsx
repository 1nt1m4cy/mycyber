import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Content, Post, Project } from "./lib/types";
import { fetchLive, normalize } from "./lib/content";
import { useActiveSection, useScrolled } from "./hooks/useActiveSection";
import { Footer, TabBar, Topbar } from "./components/Chrome";
import { Hero } from "./components/Hero";
import { Expertise } from "./components/Expertise";
import { Work, Writeups } from "./components/Rows";
import { Certifications } from "./components/Certifications";
import { About } from "./components/About";
import { Contact } from "./components/Contact";
import { Reader, postDoc, projectDoc, type ReaderDoc } from "./components/Reader";
import { FullWriteup, FullWriteupUnavailable } from "./components/FullWriteup";

const SECTIONS = ["top", "expertise", "work", "certifications", "writeups", "about", "contact"] as const;
const POST_PARAM = "post";
const READ_PARAM = "read";
// How long CMS-driven sections wait for the live API before the build snapshot is shown.
const LIVE_WAIT_MS = 2500;

function setPostParam(slug: string) {
  const url = new URL(location.href);
  if (slug) url.searchParams.set(POST_PARAM, slug);
  else url.searchParams.delete(POST_PARAM);
  if (url.href !== location.href) history.replaceState(history.state, "", url);
}

export function App({ initial }: { initial: Content }) {
  const [data, setData] = useState(initial);
  const [reader, setReader] = useState<{ doc: ReaderDoc | null; open: boolean }>({ doc: null, open: false });
  const [fullPageSlug, setFullPageSlug] = useState<string | null>(null);
  const active = useActiveSection(SECTIONS);
  const scrolled = useScrolled();
  const deepLink = useRef<string | null>(null);
  // False until the live API answers (or the fallback snapshot is ready). Until then
  // CMS-driven sections stay hidden, so deleted or edited items never flash on load.
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    deepLink.current = new URLSearchParams(location.search).get(POST_PARAM);
    let active: AbortController | undefined;
    let live = false;
    let fallback: Promise<void> | undefined;
    // The bundled snapshot has card summaries only; the full one loads on demand.
    const showSnapshot = () =>
      (fallback ??= import("../content.json")
        .then(m => {
          const full = normalize(m.default);
          if (full && !live) setData(full);
        })
        .catch(() => {})
        .finally(() => setFresh(true)));
    const timer = setTimeout(showSnapshot, LIVE_WAIT_MS);
    const refresh = async () => {
      active?.abort();
      const ctrl = new AbortController();
      active = ctrl;
      try {
        const next = await fetchLive(ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (next) {
          live = true;
          clearTimeout(timer);
          setData(next);
          setFresh(true);
        } else if (!live) void showSnapshot();
      } catch {
        // Keep the last published content if the API cannot be reached.
        if (!ctrl.signal.aborted && !live) void showSnapshot();
      }
    };
    const onVisible = () => { if (!document.hidden) void refresh(); };
    void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      active?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initial]);

  useEffect(() => {
    const syncReadRoute = () => setFullPageSlug(new URLSearchParams(location.search).get(READ_PARAM));
    syncReadRoute();
    window.addEventListener("popstate", syncReadRoute);
    return () => window.removeEventListener("popstate", syncReadRoute);
  }, []);

  // The boot script hides the prerendered home page on ?read= links; reveal the
  // page once the route state matches the address, before the browser paints.
  useLayoutEffect(() => {
    if (new URLSearchParams(location.search).get(READ_PARAM) === fullPageSlug) document.documentElement.classList.remove("js-read");
  }, [fullPageSlug]);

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

  const navigateRead = useCallback((slug: string) => {
    const url = new URL(location.href);
    url.searchParams.delete(POST_PARAM);
    url.searchParams.set(READ_PARAM, slug);
    history.pushState(history.state, "", url);
    setFullPageSlug(slug);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  useEffect(() => {
    const slug = deepLink.current;
    if (!slug || !fresh) return;
    deepLink.current = null;
    const post = data.posts.find(p => p.slug === slug);
    if (post) openPost(post);
    else setPostParam("");
  }, [data, fresh, openPost]);

  if (fullPageSlug !== null) {
    if (!fresh) return <FullWriteupUnavailable loading />;
    const post = data.posts.find(item => item.slug === fullPageSlug);
    if (!post) return <FullWriteupUnavailable />;
    return <FullWriteup post={post} posts={data.posts} author={data.profile.name} onNavigate={navigateRead} />;
  }

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Topbar active={active} scrolled={scrolled} />
      <main id="main" data-pending={fresh ? undefined : ""}>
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
      <Reader doc={reader.doc} open={reader.open} onClose={closeReader} showFullPageLink />
    </>
  );
}
