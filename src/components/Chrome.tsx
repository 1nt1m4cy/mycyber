import { useEffect, useState } from "react";
import { Icon, type IconName } from "./Icon";

const NAV = [
  { id: "expertise", label: "Expertise" },
  { id: "work", label: "Work" },
  { id: "certifications", label: "Certifications" },
  { id: "writeups", label: "Writeups" },
  { id: "about", label: "About" },
];

const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: "top", label: "Home", icon: "home" },
  { id: "work", label: "Work", icon: "work" },
  { id: "certifications", label: "Certs", icon: "cert" },
  { id: "writeups", label: "Writeups", icon: "notes" },
  { id: "about", label: "About", icon: "user" },
];

const TAB_FOR: Record<string, string> = { expertise: "top", contact: "about" };

export function Topbar({ active, scrolled }: { active: string; scrolled: boolean }) {
  return (
    <header className={`topbar${scrolled ? " is-scrolled" : ""}`}>
      <div className="topbar__inner">
        <a className="wordmark" href="#top" aria-label="Osman Mohammed Abutazure, back to top">
          Osman Abutazure
        </a>
        <nav className="topnav" aria-label="Primary">
          {NAV.map(n => (
            <a key={n.id} href={`#${n.id}`} aria-current={active === n.id ? "true" : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
        <a className="btn btn--accent btn--sm topbar__cta" href="#contact">
          Contact
        </a>
      </div>
    </header>
  );
}

export function TabBar({ active }: { active: string }) {
  const current = TAB_FOR[active] ?? active;
  return (
    <nav className="tabbar" aria-label="Sections">
      {TABS.map(t => (
        <a key={t.id} href={`#${t.id}`} aria-current={current === t.id ? "true" : undefined}>
          <Icon name={t.icon} />
          <span>{t.label}</span>
        </a>
      ))}
    </nav>
  );
}

declare const __BUILD_YEAR__: number;

export function Footer({ name, handle }: { name: string; handle: string }) {
  const [year, setYear] = useState(__BUILD_YEAR__);
  useEffect(() => setYear(new Date().getFullYear()), []);
  return (
    <footer className="footer">
      <div className="wrap footer__inner">
        <p>
          © {year} {name}
        </p>
        <p className="footer__meta">
          {handle && <span className="mono">{handle}</span>}
          <a href="#top">Back to top</a>
        </p>
      </div>
    </footer>
  );
}
