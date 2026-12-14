import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import raw from "./content.json";
import { normalize } from "./src/lib/content";

// The page is prerendered from content.json and hydrated from the same data.
// Cards only need each post's summary (preview and reading time are derived
// here), so post bodies stay out of the main bundle. The reader gets bodies from
// the API, or from the full snapshot chunk loaded only when the API is unreachable.
function snapshot(): Plugin {
  const id = "virtual:snapshot";
  return {
    name: "portfolio-snapshot",
    resolveId: source => (source === id ? `\0${id}` : null),
    load(source) {
      if (source !== `\0${id}`) return null;
      const data = normalize(raw);
      if (!data) throw new Error("content.json is not a valid content snapshot");
      return `export default ${JSON.stringify({ ...data, posts: data.posts.map(p => ({ ...p, content: "" })) })};`;
    },
  };
}

export default defineConfig({
  plugins: [react(), snapshot()],
  define: {
    __BUILD_YEAR__: JSON.stringify(new Date().getUTCFullYear()),
  },
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    sourcemap: false,
    reportCompressedSize: false,
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1" },
});
