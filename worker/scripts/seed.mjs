#!/usr/bin/env node
// Generates idempotent SQL that loads ../../content.json into D1.
// Usage: node scripts/seed.mjs > /tmp/seed.sql && npx wrangler d1 execute portfd1 --remote --file /tmp/seed.sql
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const content = JSON.parse(readFileSync(`${root}content.json`, "utf8"));
const now = new Date().toISOString();
const q = v => (v === null || v === undefined ? "''" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const out = [];

const p = content.profile;
const profile = {
  name: p.name, handle: p.handle, role: p.role, bio: p.bio, about: p.about,
  availability: p.availability, available: String(p.available !== false),
  email: p.email, github: p.github, linkedin: p.linkedin, twitter: p.twitter, cvUrl: p.cvUrl,
  stat_years: p.stats?.years, stat_projects: p.stats?.projects, stat_writeups: p.stats?.writeups,
};
for (const [k, v] of Object.entries(profile)) {
  out.push(`INSERT INTO profile (key, value) VALUES (${q(k)}, ${q(v ?? "")}) ON CONFLICT(key) DO UPDATE SET value = excluded.value;`);
}

for (const c of content.certs) {
  out.push(`INSERT OR REPLACE INTO certs (id, name, issuer, cert_date, image_url, thumb_url, verify_url, credential_id, category, description, in_progress, sort_order, created_at) VALUES (${[
    c.id, c.name, c.issuer, c.date, c.imageUrl, c.thumbUrl, c.verifyUrl, c.credentialId, c.category, c.description,
  ].map(q).join(", ")}, ${c.inProgress ? 1 : 0}, ${Number(c.order) || 0}, ${q(now)});`);
}

for (const pr of content.projects) {
  out.push(`INSERT OR REPLACE INTO projects (id, title, description, stack, tag, tag_color, link, accent_color, sort_order, year, body, created_at) VALUES (${[
    pr.id, pr.title, pr.description, JSON.stringify(pr.stack || []), pr.tag, "accent", pr.link, "accent",
  ].map(q).join(", ")}, ${Number(pr.order) || 0}, ${q(pr.year)}, ${q(pr.body)}, ${q(now)});`);
}

for (const po of content.posts) {
  out.push(`INSERT OR REPLACE INTO posts (id, title, slug, excerpt, content, cover_image, tag, tag_color, published, post_date, external_url, created_at, updated_at) VALUES (${[
    po.id, po.title, po.slug, po.excerpt, po.content, po.coverImage, po.tag, "accent",
  ].map(q).join(", ")}, ${po.published ? 1 : 0}, ${q(po.date)}, ${q(po.externalUrl)}, ${q(now)}, ${q(now)});`);
}

process.stdout.write(out.join("\n") + "\n");
