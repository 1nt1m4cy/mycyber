import { useEffect, useMemo, useRef } from "react";
import { sanitize } from "../lib/sanitize";
import { LANG_LABEL, type Lang } from "../lib/highlight";

// The only place markup from the CMS is rendered. sanitize() returns TrustedHTML
// in the browser and a DOMPurify-cleaned string during prerendering. Code blocks
// arrive already highlighted (see installSanitizer). The copy buttons are added
// here with DOM APIs because <button> is never allowed through the sanitizer; they
// are absolutely positioned in the block's header so they never shift the layout.
export function RichText({ html, className }: { html: string; className?: string }) {
  const clean = useMemo(() => sanitize(html), [html]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const timers: number[] = [];
    const added: HTMLElement[] = [];
    root.querySelectorAll<HTMLPreElement>("pre.code").forEach(pre => {
      const code = pre.querySelector("code");
      if (!code) return;
      const lang = (/\bcode--(\w+)/.exec(pre.className)?.[1] ?? "text") as Lang;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "code-copy";
      button.textContent = "Copy";
      button.setAttribute("aria-label", `Copy ${LANG_LABEL[lang] ?? "code"} snippet`);
      button.addEventListener("click", async () => {
        const text = code.textContent ?? "";
        let ok = false;
        try { await navigator.clipboard.writeText(text); ok = true; } catch { /* fall back to selecting it */ }
        if (!ok) {
          const range = document.createRange();
          range.selectNodeContents(code);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
        button.textContent = ok ? "Copied" : "Press Ctrl+C";
        button.classList.toggle("is-done", ok);
        timers.push(window.setTimeout(() => { button.textContent = "Copy"; button.classList.remove("is-done"); }, 1600));
      });
      pre.append(button);
      added.push(button);
    });
    return () => {
      timers.forEach(t => clearTimeout(t));
      added.forEach(el => el.remove());
    };
  }, [clean]);

  return <div ref={ref} className={className} dangerouslySetInnerHTML={{ __html: clean as string }} />;
}
