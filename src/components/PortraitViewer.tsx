import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Icon } from "./Icon";

interface PortraitViewerProps {
  open: boolean;
  name: string;
  role: string;
  origin: RefObject<HTMLElement | null>;
  onClose: () => void;
}

const OPEN_MS = 460;
const CLOSE_MS = 300;
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.75, 0)";
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Keyframes that grow the frame out of the hero portrait: translate and scale so
// the frame's top edge sits on the portrait, clipped to the portrait's own shape
// (a circle on phones), then settle into the full rounded frame.
function morph(from: DOMRect, round: boolean, frame: HTMLElement): Keyframe[] {
  const to = frame.getBoundingClientRect();
  const s = from.width / to.width;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top - to.top;
  const visible = Math.min(to.height, (from.height / from.width) * to.width);
  const radius = round ? to.width / 2 : 0;
  const end = parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0;
  return [
    { transform: `translate(${dx}px, ${dy}px) scale(${s})`, clipPath: `inset(0 0 ${to.height - visible}px 0 round ${radius}px)`, opacity: 0, offset: 0 },
    { opacity: 1, offset: 0.2 },
    { transform: "none", clipPath: `inset(0 0 0 0 round ${end}px)`, opacity: 1, offset: 1 },
  ];
}

// Mounted only once the visitor reaches for the portrait, so the large image is
// never fetched up front. A native modal <dialog> brings focus trapping, Escape
// and an inert page; the frame grows out of the portrait and shrinks back into it.
export function PortraitViewer({ open, name, role, origin, onClose }: PortraitViewerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const [ready, setReady] = useState(false);

  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const source = () => {
    const el = origin.current;
    if (!el || !el.isConnected) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || rect.bottom < 0 || rect.top > innerHeight) return null;
    return { rect, round: parseFloat(getComputedStyle(el).borderTopLeftRadius) >= rect.width / 2 - 1 };
  };

  useIso(() => {
    const d = ref.current;
    const f = frame.current;
    if (!d || !f || !open || d.open) return;
    closing.current = false;
    d.classList.remove("is-closing");
    f.getAnimations().forEach(a => a.cancel());
    d.showModal();
    if (reduced()) return;
    const from = source();
    const keys = from ? morph(from.rect, from.round, f) : [{ opacity: 0, transform: "scale(0.96)" }, { opacity: 1, transform: "none" }];
    f.animate(keys, { duration: OPEN_MS, easing: EASE_OUT });
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onDialogClose = () => {
      onClose();
      const el = origin.current;
      if (el && el.isConnected) el.focus({ preventScroll: true });
    };
    d.addEventListener("close", onDialogClose);
    return () => d.removeEventListener("close", onDialogClose);
  }, [onClose, origin]);

  useEffect(() => {
    const img = frame.current?.querySelector("img");
    if (img?.complete && img.naturalWidth) setReady(true);
  }, []);

  const dismiss = () => {
    const d = ref.current;
    const f = frame.current;
    if (!d || !d.open || closing.current) return;
    closing.current = true;
    d.classList.add("is-closing");
    const from = source();
    const done = () => {
      d.close();
      d.classList.remove("is-closing");
    };
    if (!f || reduced()) return done();
    let keys: Keyframe[] = [{ opacity: 1 }, { opacity: 0, transform: "scale(0.96)" }];
    if (from) {
      keys = morph(from.rect, from.round, f).reverse().map(k => ({ ...k, offset: 1 - (k.offset as number) }));
      keys[1].offset = 0.85;
    }
    f.animate(keys, { duration: CLOSE_MS, easing: EASE_IN, fill: "forwards" }).finished.then(done, done);
  };

  return (
    <dialog
      ref={ref}
      className="portrait-box"
      aria-label={`Portrait of ${name}`}
      onClick={e => {
        if (e.target === e.currentTarget) dismiss();
      }}
      onCancel={e => {
        e.preventDefault();
        dismiss();
      }}
    >
      <button className="portrait-box__close" type="button" aria-label="Close portrait" onClick={dismiss}>
        <Icon name="close" />
      </button>
      <figure className="portrait-box__figure">
        <div className={`portrait-box__frame${ready ? " is-ready" : ""}`} ref={frame}>
          <img
            src="/assets/profile-640-ca4b5926c131.webp"
            srcSet="/assets/profile-640-ca4b5926c131.webp 640w, /assets/profile-6a0873e9f2d9.webp 1240w"
            sizes="min(86vw, 28rem)"
            width={640}
            height={800}
            alt={name}
            decoding="async"
            onLoad={() => setReady(true)}
          />
        </div>
        <figcaption className="portrait-box__caption">
          <strong>{name}</strong>
          {role && <span>{role}</span>}
        </figcaption>
      </figure>
    </dialog>
  );
}
