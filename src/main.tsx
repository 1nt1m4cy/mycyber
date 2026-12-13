import "./styles.css";
import DOMPurify from "dompurify";
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import snapshot from "../content.json";
import { EMPTY, normalize } from "./lib/content";
import { installSanitizer } from "./lib/sanitize";
import { App } from "./App";

installSanitizer(DOMPurify);

const initial = normalize(snapshot) ?? EMPTY;
const root = document.getElementById("root");

if (root) {
  const app = (
    <StrictMode>
      <App initial={initial} />
    </StrictMode>
  );
  if (root.firstElementChild) hydrateRoot(root, app);
  else createRoot(root).render(app);
}
