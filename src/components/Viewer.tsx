import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Sheet } from "./Sheet";
import { Icon } from "./Icon";
import type { Cert } from "../lib/types";
import { formatMonth, safeUrl } from "../lib/format";

interface ViewerProps {
  certs: Cert[];
  index: number;
  open: boolean;
  onClose: () => void;
  onIndex: (i: number) => void;
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Full-size certificate carousel: swipe on touch, arrow keys or buttons elsewhere.
// Images load for the current slide and its neighbours only.
export function Viewer({ certs, index, open, onClose, onIndex }: ViewerProps) {
  const track = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(index);
  const [loaded, setLoaded] = useState<Set<number>>(() => new Set());
  const total = certs.length;

  const markLoaded = useCallback((i: number) => {
    setLoaded(prev => {
      if ([i - 1, i, i + 1].every(n => n < 0 || n >= total || prev.has(n))) return prev;
      const next = new Set(prev);
      for (const n of [i - 1, i, i + 1]) if (n >= 0 && n < total) next.add(n);
      return next;
    });
  }, [total]);

  // Position the track once per opening; later index changes come from scrolling.
  useIso(() => {
    if (!open) return;
    setLoaded(new Set());
    setCurrent(index);
    markLoaded(index);
    const el = track.current;
    if (el) el.scrollTo({ left: index * el.clientWidth, behavior: "instant" });
  }, [open]);

  useEffect(() => {
    const el = track.current;
    if (!el || !open) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
        const clamped = Math.min(Math.max(i, 0), total - 1);
        setCurrent(clamped);
        markLoaded(clamped);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
    };
  }, [open, total, markLoaded]);

  useEffect(() => {
    if (open) onIndex(current);
  }, [current, open, onIndex]);

  const go = (i: number) => {
    const el = track.current;
    if (!el || i < 0 || i >= total) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "instant" : "smooth" });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      go(current + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(current - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      go(0);
    } else if (e.key === "End") {
      e.preventDefault();
      go(total - 1);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      labelledBy="viewer-title"
      className="sheet--viewer"
      onKeyDown={onKeyDown}
      meta={<span className="mono" aria-live="polite">{total ? `${current + 1} / ${total}` : ""}</span>}
    >
      <h2 className="sr-only" id="viewer-title">
        Certificate viewer
      </h2>
      <div className="viewer">
        <button className="icon-btn viewer__nav viewer__nav--prev" type="button" aria-label="Previous certificate" disabled={current <= 0} onClick={() => go(current - 1)}>
          <Icon name="prev" />
        </button>
        <ul className="viewer__track" ref={track} tabIndex={0} aria-label="Certificates. Swipe or use the arrow keys.">
          {certs.map((c, i) => {
            const image = safeUrl(c.imageUrl) || safeUrl(c.thumbUrl);
            const verify = safeUrl(c.verifyUrl);
            const sub = [c.issuer, formatMonth(c.date)].filter(Boolean).join(" · ");
            return (
              <li className="viewer__slide" key={c.id} aria-roledescription="slide" aria-label={`${i + 1} of ${total}: ${c.name}`} aria-hidden={i !== current}>
                <div className="viewer__media">
                  {image && loaded.has(i) && <img src={image} alt={`${c.name} certificate${c.issuer ? `, issued by ${c.issuer}` : ""}`} decoding="async" />}
                </div>
                <div className="viewer__info">
                  <div>
                    <h3 className="viewer__title">{c.name}</h3>
                    {sub && <p className="viewer__sub">{sub}</p>}
                  </div>
                  <div className="viewer__actions">
                    {verify && (
                      <a className="btn btn--accent btn--sm" href={verify} target="_blank" rel="noopener noreferrer" tabIndex={i === current ? 0 : -1}>
                        <Icon name="shield" />
                        Verify
                      </a>
                    )}
                    {image && (
                      <a className="btn btn--ghost btn--sm" href={image} target="_blank" rel="noopener noreferrer" tabIndex={i === current ? 0 : -1}>
                        Open original
                        <Icon name="external" />
                      </a>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <button className="icon-btn viewer__nav viewer__nav--next" type="button" aria-label="Next certificate" disabled={current >= total - 1} onClick={() => go(current + 1)}>
          <Icon name="next" />
        </button>
      </div>
    </Sheet>
  );
}
