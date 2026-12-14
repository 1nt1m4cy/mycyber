import type { DOMPurify as Purifier, Config } from "dompurify";
import { paint } from "./highlight";

// Rich text (project bodies and writeups) is sanitised twice: by the API when it is
// written, and here before it reaches the DOM. In the browser the result is a
// TrustedHTML object, which is the only thing the page's Trusted Types policy accepts.

const CONFIG: Config = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select", "option", "iframe", "frame", "object", "embed", "svg", "math", "template", "base", "link", "meta"],
  FORBID_ATTR: ["style", "srcset", "action", "formaction", "id", "name"],
  ALLOW_DATA_ATTR: false,
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|\/(?!\/)|#)/i,
};

let purifier: Purifier | null = null;

export function installSanitizer(instance: Purifier) {
  // Code blocks are rebuilt from their text as highlighted spans. DOMPurify then
  // walks the new nodes like any others, so they are sanitised too.
  instance.addHook("afterSanitizeElements", node => {
    if (node.nodeName === "PRE") paint(node as Element);
  });
  instance.addHook("afterSanitizeAttributes", node => {
    if (node.nodeName === "A") {
      const href = node.getAttribute("href") || "";
      if (/^https?:/i.test(href)) {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      } else {
        node.removeAttribute("target");
      }
    }
    if (node.nodeName === "IMG") {
      node.setAttribute("loading", "lazy");
      node.setAttribute("decoding", "async");
      node.setAttribute("referrerpolicy", "no-referrer");
    }
  });
  purifier = instance;
}

export function sanitize(html: string): string | TrustedHTML {
  if (!purifier || !html) return "";
  if (typeof window !== "undefined" && "trustedTypes" in window) {
    return purifier.sanitize(html, { ...CONFIG, RETURN_TRUSTED_TYPE: true });
  }
  return purifier.sanitize(html, CONFIG);
}
