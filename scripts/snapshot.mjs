// Refreshes content.json from the live API so the prerendered page and the worker
// seed match what is published. Run before a build: `npm run snapshot`.
import { writeFile } from "node:fs/promises";

const API = process.env.PUBLIC_API || "https://portfolio.louisablq.workers.dev";
const res = await fetch(`${API}/api/all`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
if (!res.ok) throw new Error(`GET /api/all returned ${res.status}`);
const data = await res.json();
if (!data || typeof data !== "object" || !data.profile || !Array.isArray(data.certs)) throw new Error("Unexpected /api/all shape");

const keep = ["profile", "projects", "certs", "posts"];
const out = Object.fromEntries(keep.map(k => [k, data[k] ?? (k === "profile" ? {} : [])]));
await writeFile(new URL("../content.json", import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
console.log(`content.json: ${out.certs.length} certs, ${out.projects.length} projects, ${out.posts.length} posts`);
