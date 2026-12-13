import type { ReactNode } from "react";

export function SectionHead({ id, title, lede }: { id: string; title: string; lede: ReactNode }) {
  return (
    <div className="section__head">
      <h2 id={id}>{title}</h2>
      <p>{lede}</p>
    </div>
  );
}

const SKILLS = [
  {
    title: "Web exploitation",
    text: "Finding and chaining web vulnerabilities in production applications.",
    tools: ["Burp Suite", "OWASP Top 10", "Caido", "ffuf", "nuclei"],
  },
  {
    title: "Penetration testing",
    text: "Full-scope offensive security across networks, applications, and infrastructure.",
    tools: ["Metasploit", "Nmap", "BloodHound", "Cobalt Strike", "AD attacks"],
  },
  {
    title: "Reverse engineering",
    text: "Binary analysis, malware dissection, and exploit development.",
    tools: ["Ghidra", "IDA Pro", "Radare2", "x86 & x64 ASM", "GDB"],
  },
  {
    title: "Malware analysis",
    text: "Static and dynamic analysis of malicious binaries, unpacking, and behavioural profiling.",
    tools: ["IDA Pro", "Ghidra", "x64dbg", "YARA", "Cuckoo"],
  },
  {
    title: "Network forensics",
    text: "Traffic analysis, incident response, and threat hunting across live environments.",
    tools: ["Wireshark", "Zeek", "Suricata", "tcpdump"],
  },
  {
    title: "Scripting & automation",
    text: "Custom tooling, exploit scripts, and automation pipelines for security workflows.",
    tools: ["Python", "Bash", "C", "C++", "Smali"],
  },
];

export function Expertise() {
  return (
    <section className="section" id="expertise" aria-labelledby="expertise-title">
      <div className="wrap">
        <SectionHead id="expertise-title" title="Expertise" lede="Where I spend my time, and the tools I reach for when I do." />
        <ul className="skills">
          {SKILLS.map(s => (
            <li className="skill" key={s.title}>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              <ul className="tags" aria-label="Tools">
                {s.tools.map(t => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
