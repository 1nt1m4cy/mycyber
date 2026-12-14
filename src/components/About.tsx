import type { Profile } from "../lib/types";
import { paragraphs } from "../lib/format";
import { CvLink } from "./CvLink";

const EDUCATION = [
  {
    from: "2022",
    title: "BSc. Information Technology",
    where: "Ghana Communication Technology University",
    text: "Networking, software engineering, database systems, data analytics, cybersecurity and IT infrastructure.",
  },
  {
    from: "2021",
    title: "Self-directed security research",
    where: "Hack The Box, TryHackMe and CTF competitions",
    text: "Malware analysis, red teaming and OSINT, practised hands-on and written up.",
  },
];

const LANGUAGES = [
  { name: "Python", detail: "Exploit scripting, automation, Scapy, Impacket, data parsing" },
  { name: "C", detail: "Memory management, buffer overflows, systems programming" },
  { name: "C++", detail: "Compiled binaries, payload research, malware concepts" },
  { name: "Smali", detail: "Android reverse engineering, Dalvik bytecode, APK assessments" },
  { name: "x86 / x64", detail: "Disassembly, shellcode analysis, ROP chain research" },
  { name: "Data analytics", detail: "Log analysis, threat intelligence, pandas, network traffic" },
];

export function About({ profile }: { profile: Profile }) {
  const text = paragraphs(profile.about);
  return (
    <section className="section" id="about" aria-labelledby="about-title">
      <div className="wrap about">
        <div className="about__main">
          <h2 id="about-title">About</h2>
          {text.length > 0 && (
            <div className="prose about__text">
              {text.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          )}
          <CvLink profile={profile} className="btn btn--ghost btn--sm btn--dl about__cv" />

          <h3 className="about__sub">Education</h3>
          <ol className="timeline">
            {EDUCATION.map(e => (
              <li className="timeline__item" key={e.title}>
                <p className="timeline__when">
                  <time dateTime={e.from}>{e.from}</time> to present
                </p>
                <div>
                  <h4>{e.title}</h4>
                  <p className="timeline__where">{e.where}</p>
                  <p>{e.text}</p>
                </div>
              </li>
            ))}
          </ol>

          <h3 className="about__sub">Languages &amp; analysis</h3>
          <dl className="langs">
            {LANGUAGES.map(l => (
              <div className="langs__row" key={l.name}>
                <dt>{l.name}</dt>
                <dd className="langs__detail">{l.detail}</dd>
              </div>
            ))}
          </dl>
        </div>

        <aside className="about__side" aria-label="Online identity">
          <figure className="identity">
            <picture>
              <source srcSet="/assets/identity-1nt1m4cy-480-03e7797c2fdb.webp 480w, /assets/identity-1nt1m4cy-4d68ee2dc8e6.webp 1200w" sizes="(max-width: 47.99rem) 90vw, 400px" type="image/webp" />
              <img
                src="/assets/identity-1nt1m4cy-40d5e8c9bb54.jpg"
                width={1200}
                height={1200}
                alt="1nt1m4cy signature artwork: a hooded figure at a laptop above the words The Noob, 1nt1m4cy, one identity, one goal"
                loading="eager"
                decoding="async"
              />
            </picture>
            <figcaption>
              <span className="identity__handle">{profile.handle || "1nt1m4cy"}</span>
              <span>The name on my labs, repositories and writeups.</span>
            </figcaption>
          </figure>
        </aside>
      </div>
    </section>
  );
}
