import DOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import snapshot from "virtual:snapshot";
import { installSanitizer } from "./lib/sanitize";
import { App } from "./App";
import { FullWriteupSkeleton } from "./components/FullWriteup";

// Build-time only: renders the page to static HTML so it is readable without
// JavaScript and paints immediately. The browser bundle then hydrates it.
installSanitizer(DOMPurify(new JSDOM("").window));

export function render(): string {
  return renderToString(
    <StrictMode>
      <App initial={snapshot} />
    </StrictMode>,
  );
}

// Painted on direct writeup links (?read=) until the app replaces it.
export function renderReadSkeleton(): string {
  return renderToString(<FullWriteupSkeleton />);
}
