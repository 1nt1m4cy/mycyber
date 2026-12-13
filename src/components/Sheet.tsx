import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  meta: ReactNode;
  children: ReactNode;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDialogElement>) => void;
}

const DISMISS_PX = 120;
const DISMISS_VELOCITY = 0.6;
const PHONE = "(max-width: 47.99rem)";
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

// A native <dialog>: centred modal on larger screens, bottom sheet with a grab
// handle and swipe-to-dismiss on phones. Focus trapping, Escape and inertness of
// the page behind come from the platform.
export function Sheet({ open, onClose, labelledBy, className = "", meta, children, onKeyDown }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);

  useIso(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onDialogClose = () => {
      onClose();
      const el = opener.current;
      if (el instanceof HTMLElement && el.isConnected) el.focus({ preventScroll: true });
    };
    d.addEventListener("close", onDialogClose);
    return () => d.removeEventListener("close", onDialogClose);
  }, [onClose]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = ref.current;
    if (!d || e.button !== 0 || !matchMedia(PHONE).matches) return;
    if ((e.target as Element).closest("button, a")) return;
    const startY = e.clientY;
    const startT = performance.now();
    let dy = 0;
    const bar = e.currentTarget;
    bar.setPointerCapture(e.pointerId);
    d.classList.add("is-dragging");

    const move = (ev: PointerEvent) => {
      dy = Math.max(0, ev.clientY - startY);
      d.style.transform = `translateY(${dy}px)`;
    };
    const end = () => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", end);
      bar.removeEventListener("pointercancel", end);
      const velocity = dy / Math.max(1, performance.now() - startT);
      d.classList.remove("is-dragging");
      d.style.transform = "";
      if (dy > DISMISS_PX || (dy > 24 && velocity > DISMISS_VELOCITY)) d.close();
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
  };

  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`.trim()}
      aria-labelledby={labelledBy}
      onClick={e => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      onKeyDown={onKeyDown}
    >
      <div className="sheet__bar" onPointerDown={onPointerDown}>
        <span className="sheet__grab" aria-hidden="true" />
        <div className="sheet__meta">{meta}</div>
        <button className="icon-btn" type="button" aria-label="Close" onClick={() => ref.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
