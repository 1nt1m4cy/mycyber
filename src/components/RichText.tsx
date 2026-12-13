import { useMemo } from "react";
import { sanitize } from "../lib/sanitize";

// The only place markup from the CMS is rendered. sanitize() returns TrustedHTML
// in the browser and a DOMPurify-cleaned string during prerendering.
export function RichText({ html, className }: { html: string; className?: string }) {
  const clean = useMemo(() => sanitize(html), [html]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: clean as string }} />;
}
