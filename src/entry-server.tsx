import DOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import snapshot from "../content.json";
import { EMPTY, normalize } from "./lib/content";
import { installSanitizer } from "./lib/sanitize";
import { App } from "./App";

// Build-time only: renders the page to static HTML so it is readable without
// JavaScript and paints immediately. The browser bundle then hydrates it.
installSanitizer(DOMPurify(new JSDOM("").window));

export function render(): string {
  const initial = normalize(snapshot) ?? EMPTY;
  return renderToString(
    <StrictMode>
      <App initial={initial} />
    </StrictMode>,
  );
}
