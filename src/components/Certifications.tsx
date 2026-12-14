import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Cert, CertCategory } from "../lib/types";
import { CATEGORIES } from "../lib/content";
import { formatMonth, safeUrl } from "../lib/format";
import { Icon } from "./Icon";
import { SectionHead } from "./Expertise";
import { Viewer } from "./Viewer";

type Filter = "all" | CertCategory;
const PHONE = "(max-width: 47.99rem)";

function CopyButton({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), 1800);
    } catch {
      setDone(false);
    }
  };
  return (
    <>
      <button className={`copy-btn${done ? " is-done" : ""}`} type="button" onClick={copy} aria-label={done ? "Copied" : "Copy credential ID"} title={done ? "Copied" : "Copy"}>
        <Icon name={done ? "check" : "copy"} />
      </button>
      <span className="sr-only" role="status">
        {done ? "Credential ID copied" : ""}
      </span>
    </>
  );
}

function Detail({ cert, onOpen }: { cert: Cert; onOpen: () => void }) {
  const image = safeUrl(cert.thumbUrl) || safeUrl(cert.imageUrl);
  const full = safeUrl(cert.imageUrl) || image;
  const verify = safeUrl(cert.verifyUrl);
  const issued = cert.inProgress ? "In progress" : formatMonth(cert.date);
  return (
    <article className="cert-detail" aria-labelledby="cert-detail-title">
      {image && (
        <button className="cert-detail__media" type="button" onClick={onOpen} aria-label={`View ${cert.name} full size`}>
          <img key={image} src={image} alt="" loading="lazy" decoding="async" />
          <span className="cert-detail__zoom" aria-hidden="true">
            <Icon name="expand" />
            Full size
          </span>
        </button>
      )}
      <div className="cert-detail__body">
        <div>
          <h3 className="cert-detail__title" id="cert-detail-title">
            {cert.name}
          </h3>
          {cert.issuer && <p className="cert-detail__issuer">{cert.issuer}</p>}
        </div>
        {cert.description && <p className="cert-detail__desc">{cert.description}</p>}
        <dl className="cert-facts">
          {issued && (
            <div>
              <dt>{cert.inProgress ? "Status" : "Issued"}</dt>
              <dd>{issued}</dd>
            </div>
          )}
          {cert.credentialId && (
            <div>
              <dt>Credential ID</dt>
              <dd>
                <span className="mono">{cert.credentialId}</span>
                <CopyButton value={cert.credentialId} />
              </dd>
            </div>
          )}
          <div>
            <dt>Area</dt>
            <dd>{CATEGORIES[cert.category]}</dd>
          </div>
        </dl>
        {(verify || full) && (
          <div className="cert-detail__actions">
            {verify && (
              <a className="btn btn--accent btn--sm" href={verify} target="_blank" rel="noopener noreferrer">
                <Icon name="shield" />
                Verify credential
              </a>
            )}
            {full && (
              <button className="btn btn--ghost btn--sm" type="button" onClick={onOpen}>
                <Icon name="expand" />
                View full size
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export function Certifications({ certs }: { certs: Cert[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState(certs[0]?.id ?? "");
  const [viewer, setViewer] = useState({ open: false, index: 0 });
  const list = useRef<HTMLUListElement>(null);

  const counts = useMemo(() => {
    const m = new Map<CertCategory, number>();
    for (const c of certs) m.set(c.category, (m.get(c.category) ?? 0) + 1);
    return m;
  }, [certs]);
  const chips = (Object.keys(CATEGORIES) as CertCategory[]).filter(k => counts.get(k));
  const active: Filter = filter !== "all" && !counts.get(filter) ? "all" : filter;

  const visible = useMemo(() => (active === "all" ? certs : certs.filter(c => c.category === active)), [certs, active]);
  const selectedIndex = Math.max(0, visible.findIndex(c => c.id === selectedId));
  const selected = visible[selectedIndex];

  const focusItem = (i: number) => {
    const el = list.current?.querySelectorAll<HTMLButtonElement>(".cert-item")[i];
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const choose = (i: number) => {
    const c = visible[i];
    if (!c) return;
    if (matchMedia(PHONE).matches || c.id === selected?.id) {
      setSelectedId(c.id);
      setViewer({ open: true, index: i });
    } else {
      setSelectedId(c.id);
    }
  };

  const onListKey = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const last = visible.length - 1;
    const phone = matchMedia(PHONE).matches;
    const keys: Record<string, number> = phone
      ? { ArrowRight: selectedIndex + 1, ArrowLeft: selectedIndex - 1, Home: 0, End: last }
      : { ArrowDown: selectedIndex + 1, ArrowUp: selectedIndex - 1, Home: 0, End: last };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = Math.min(Math.max(keys[e.key], 0), last);
    setSelectedId(visible[next].id);
    focusItem(next);
  };

  const onIndex = useCallback(
    (i: number) => {
      const c = visible[i];
      if (c) setSelectedId(c.id);
    },
    [visible],
  );

  const total = certs.length;

  return (
    <section className="section" id="certifications" aria-labelledby="certs-title">
      <div className="wrap">
        <SectionHead
          id="certs-title"
          title="Certifications"
          lede={
            <>
              <span className="cms cms-num">{total}</span> credential{total === 1 ? "" : "s"} across exams, courses, labs and CTFs.
            </>
          }
        />
        <div className="cms">
          {total === 0 ? (
            <p className="empty">Certifications will appear here.</p>
          ) : (
            <>
              {chips.length > 1 && (
                <div className="filters" role="group" aria-label="Filter certifications">
                  <button className="chip" type="button" aria-pressed={active === "all"} onClick={() => setFilter("all")}>
                    All <span className="chip__n">{total}</span>
                  </button>
                  {chips.map(k => (
                    <button className="chip" type="button" key={k} aria-pressed={active === k} onClick={() => setFilter(k)}>
                      {CATEGORIES[k]} <span className="chip__n">{counts.get(k)}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="certs">
                <ul className="cert-list" ref={list} aria-label="Certifications" onKeyDown={onListKey}>
                  {visible.map((c, i) => {
                    const thumb = safeUrl(c.thumbUrl) || safeUrl(c.imageUrl);
                    const current = c.id === selected?.id;
                    return (
                      <li key={c.id}>
                        <button
                          className="cert-item"
                          type="button"
                          aria-current={current ? "true" : undefined}
                          tabIndex={current ? 0 : -1}
                          onClick={() => choose(i)}
                        >
                          <span className="cert-item__thumb">{thumb && <img src={thumb} alt="" loading="lazy" decoding="async" />}</span>
                          <span className="cert-item__text">
                            <span className="cert-item__name">{c.name}</span>
                            <span className="cert-item__meta">
                              {c.issuer && <span>{c.issuer}</span>}
                              {c.inProgress ? <span>In progress</span> : c.date && <span className="mono">{formatMonth(c.date)}</span>}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {selected && <Detail cert={selected} onOpen={() => setViewer({ open: true, index: selectedIndex })} />}
              </div>
              <p className="cert-hint">Tap a certificate to open it full size.</p>
              <Viewer certs={visible} index={viewer.index} open={viewer.open} onIndex={onIndex} onClose={() => setViewer(v => ({ ...v, open: false }))} />
            </>
          )}
        </div>
      </div>
    </section>
  );
}
