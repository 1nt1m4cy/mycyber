import { useEffect, useState } from "react";

// Tracks which section sits under the reading line, 40% down the viewport.
export function useActiveSection(ids: readonly string[]): string {
  const [active, setActive] = useState("top");
  const key = ids.join();

  useEffect(() => {
    const list = key.split(",");
    const sections = list.map(id => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    if (!sections.length || !("IntersectionObserver" in window)) return;
    const visible = new Set<string>();
    const io = new IntersectionObserver(
      entries => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        const first = list.find(id => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "-40% 0px -59% 0px" },
    );
    for (const s of sections) io.observe(s);
    return () => io.disconnect();
  }, [key]);

  return active;
}

export function useScrolled(threshold = 8): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > threshold);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [threshold]);
  return scrolled;
}
