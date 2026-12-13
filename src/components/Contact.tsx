import { useRef, useState } from "react";
import type { Profile } from "../lib/types";
import { API_BASE } from "../lib/content";
import { mailto, safeUrl } from "../lib/format";
import { Icon } from "./Icon";
import { socialLinks } from "./Hero";
import { CvLink } from "./CvLink";

type Field = "name" | "email" | "message";
type Errors = Partial<Record<Field, string>>;
type Status = { state: "" | "sending" | "success" | "error"; text: string };

const TOPICS = ["Penetration test", "Security research collaboration", "Training or speaking", "Something else"];
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;

function validate(v: Record<string, string>): Errors {
  const e: Errors = {};
  if (v.name.length > 120) e.name = "Keep your name under 120 characters.";
  if (!v.email) e.email = "Enter your email so I can reply.";
  else if (v.email.length > 254 || !EMAIL.test(v.email)) e.email = "That email address doesn't look right.";
  if (v.message.length < 10) e.message = "Add a little more detail (at least 10 characters).";
  else if (v.message.length > 5000) e.message = "Keep the message under 5,000 characters.";
  return e;
}

export function Contact({ profile }: { profile: Profile }) {
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>({ state: "", text: "" });
  const form = useRef<HTMLFormElement>(null);
  const email = mailto(profile.email);
  const cv = safeUrl(profile.cvUrl);
  const links = socialLinks(profile).filter(l => l.key === "github" || l.key === "linkedin");

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status.state === "sending") return;
    const data = new FormData(e.currentTarget);
    const values = Object.fromEntries(["name", "email", "topic", "message", "website"].map(k => [k, String(data.get(k) ?? "").trim()]));
    const found = validate(values);
    setErrors(found);
    const first = (Object.keys(found) as Field[])[0];
    if (first) {
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      setStatus({ state: "", text: "" });
      return;
    }

    setStatus({ state: "sending", text: "Sending…" });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(`${API_BASE}/api/contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
        credentials: "omit",
        mode: "cors",
        referrerPolicy: "no-referrer",
        signal: ctrl.signal,
      });
      if (res.status === 201) {
        form.current?.reset();
        setStatus({ state: "success", text: "Thanks, your message is in. I'll reply by email." });
        return;
      }
      let message = "";
      try {
        const body: unknown = await res.json();
        if (body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string") message = (body as { error: string }).error.slice(0, 200);
      } catch {
        /* non-JSON error body */
      }
      if (res.status === 429) message = "Too many messages from this connection. Please try again later or email me directly.";
      setStatus({ state: "error", text: message || "Something went wrong. Please try again or email me directly." });
    } catch {
      setStatus({ state: "error", text: "Couldn't reach the server. Check your connection, or email me directly." });
    } finally {
      clearTimeout(timer);
    }
  };

  const clear = (f: Field) => () => errors[f] && setErrors(({ [f]: _, ...rest }) => rest);
  const fieldProps = (f: Field) => ({
    disabled: status.state === "sending",
    "aria-invalid": errors[f] ? (true as const) : undefined,
    "aria-describedby": errors[f] ? `c-${f}-err` : undefined,
    onInput: clear(f),
  });

  return (
    <section className="section section--contact" id="contact" aria-labelledby="contact-title">
      <div className="wrap contact">
        <div className="contact__intro">
          <h2 id="contact-title">Let’s talk</h2>
          {profile.available && profile.availability && <p className="contact__lede">{profile.availability}</p>}
          {email && (
            <a className="contact__email" href={email}>
              <span>{profile.email}</span>
              <Icon name="arrow" />
            </a>
          )}
          {(links.length > 0 || cv) && (
            <ul className="contact__links">
              {links.map(l => (
                <li key={l.key}>
                  <a data-brand={l.key} href={l.href} target="_blank" rel="me noopener noreferrer">
                    <span className="plate">
                      <Icon name={l.icon} />
                    </span>
                    {l.label}
                  </a>
                </li>
              ))}
              {cv && (
                <li>
                  <CvLink profile={profile} className="contact__cv" plate />
                </li>
              )}
            </ul>
          )}
        </div>

        <form
          className="form"
          ref={form}
          onSubmit={onSubmit}
          onChange={() => {
            if (status.state === "success" || status.state === "error") setStatus({ state: "", text: "" });
          }}
          noValidate
        >
          <div className="form__row">
            <div className="field">
              <label htmlFor="c-name">Name</label>
              <input id="c-name" name="name" type="text" autoComplete="name" maxLength={120} {...fieldProps("name")} />
              {errors.name && (
                <p className="field__error" id="c-name-err">
                  {errors.name}
                </p>
              )}
            </div>
            <div className="field">
              <label htmlFor="c-email">Email</label>
              <input id="c-email" name="email" type="email" autoComplete="email" inputMode="email" maxLength={254} required {...fieldProps("email")} />
              {errors.email && (
                <p className="field__error" id="c-email-err">
                  {errors.email}
                </p>
              )}
            </div>
          </div>
          <div className="field">
            <label htmlFor="c-topic">What is it about?</label>
            <select id="c-topic" name="topic" defaultValue={TOPICS[0]} disabled={status.state === "sending"}>
              {TOPICS.map(t => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="c-message">Message</label>
            <textarea id="c-message" name="message" rows={6} maxLength={5000} required {...fieldProps("message")} />
            {errors.message && (
              <p className="field__error" id="c-message-err">
                {errors.message}
              </p>
            )}
          </div>
          <div className="hp" aria-hidden="true">
            <label htmlFor="c-website">Website</label>
            <input id="c-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
          </div>
          <div className="form__foot">
            <button className="btn btn--accent" type="submit" disabled={status.state === "sending"}>
              {status.state === "sending" ? "Sending…" : "Send message"}
              <Icon name="arrow" />
            </button>
            <p className="form__status" role="status" aria-live="polite" data-state={status.state || undefined}>
              {status.state === "success" && <Icon name="check" />}
              {status.state !== "sending" && status.text}
            </p>
          </div>
        </form>
      </div>
    </section>
  );
}
