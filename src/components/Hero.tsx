import { useCallback, useRef, useState } from "react";
import type { Content } from "../lib/types";
import { mailto, safeUrl } from "../lib/format";
import { stats } from "../lib/content";
import { CvLink } from "./CvLink";
import { Icon, type IconName } from "./Icon";
import { PortraitViewer } from "./PortraitViewer";

export function socialLinks(profile: Content["profile"]) {
  const links: { key: string; label: string; icon: IconName; href: string; external: boolean }[] = [];
  const email = mailto(profile.email);
  if (email) links.push({ key: "email", label: "Email", icon: "mail", href: email, external: false });
  const gh = safeUrl(profile.github);
  if (gh) links.push({ key: "github", label: "GitHub", icon: "github", href: gh, external: true });
  const li = safeUrl(profile.linkedin);
  if (li) links.push({ key: "linkedin", label: "LinkedIn", icon: "linkedin", href: li, external: true });
  const x = safeUrl(profile.twitter);
  if (x) links.push({ key: "twitter", label: "Twitter", icon: "x", href: x, external: true });
  return links;
}

export function Hero({ data }: { data: Content }) {
  const { profile } = data;
  const words = profile.name.split(/\s+/).filter(Boolean);
  const s = stats(data);
  const facts = [
    { key: "years", label: "Years of hands-on practice", value: s.years },
    { key: "certs", label: "Certifications", value: s.certs },
    { key: "projects", label: "Case studies", value: s.projects },
    { key: "writeups", label: "Published writeups", value: s.writeups },
  ].filter(f => f.value);
  // 0: nothing loaded, 1: viewer mounted (the touch began, so the image starts early), 2: open.
  const [viewer, setViewer] = useState<0 | 1 | 2>(0);
  const portrait = useRef<HTMLButtonElement>(null);
  const closeViewer = useCallback(() => setViewer(1), []);

  return (
    <section className="hero" id="top" aria-labelledby="hero-name">
      <div className="wrap hero__grid">
        <div className="hero__copy">
          <h1 className="hero__name" id="hero-name">
            {words.map((w, i) => (
              <span key={`${w}-${i}`}>
                {w}
                {i < words.length - 1 ? " " : ""}
              </span>
            ))}
          </h1>
          {profile.role && <p className="hero__role">{profile.role}</p>}
          {profile.bio && <p className="hero__bio">{profile.bio}</p>}
          <div className="hero__actions">
            <a className="btn btn--accent" href="#work">
              See the work
              <Icon name="arrow" />
            </a>
            <a className="btn btn--ghost" href="#contact">
              Start a conversation
            </a>
            <CvLink profile={profile} className="btn btn--ghost btn--dl" />
          </div>
          <ul className="quick" aria-label="Elsewhere">
            {socialLinks(profile).map(l => (
              <li key={l.key}>
                <a
                  className="quick__btn"
                  data-brand={l.key}
                  href={l.href}
                  aria-label={l.label}
                  {...(l.external ? { target: "_blank", rel: "me noopener noreferrer" } : {})}
                >
                  <span className="quick__icon">
                    <Icon name={l.icon} />
                  </span>
                  <span className="quick__label" aria-hidden="true">
                    {l.label}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <figure className="hero__portrait">
          <button
            ref={portrait}
            className="hero__portrait-btn"
            type="button"
            aria-haspopup="dialog"
            aria-label={`View portrait of ${profile.name}`}
            onPointerDown={() => setViewer(v => v || 1)}
            onClick={() => setViewer(2)}
          >
            <picture>
              <source media="(max-width: 47.99rem)" srcSet="/assets/avatar-1nt1m4cy-222686e18717.webp" width={360} height={360} />
              <img
                src="/assets/profile-6a0873e9f2d9.webp"
                srcSet="/assets/profile-640-ca4b5926c131.webp 640w, /assets/profile-6a0873e9f2d9.webp 1240w"
                sizes="(min-width: 144rem) 620px, (min-width: 112.5rem) 558px, (min-width: 82rem) 496px, 42vw"
                width={1240}
                height={1550}
                alt={`Portrait of ${profile.name}`}
                fetchPriority="high"
                decoding="async"
              />
            </picture>
          </button>
        </figure>
      </div>
      {facts.length > 0 && (
        <div className="wrap">
          <dl className="facts" aria-label="At a glance">
            {facts.map(f => (
              <div className="facts__item" key={f.key}>
                <dt>{f.label}</dt>
                <dd className="cms">{f.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {viewer > 0 && <PortraitViewer open={viewer === 2} name={profile.name} role={profile.role} origin={portrait} onClose={closeViewer} />}
    </section>
  );
}
