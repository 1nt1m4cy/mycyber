import type { Profile } from "../lib/types";
import { isExternal, safeUrl } from "../lib/format";
import { Icon } from "./Icon";

// Same-site files download directly. A CV hosted elsewhere can't be forced to
// download from another origin, so that one opens in a new tab instead.
export function CvLink({ profile, className, plate = false }: { profile: Profile; className: string; plate?: boolean }) {
  const href = safeUrl(profile.cvUrl);
  if (!href) return null;
  const file = href.split(/[?#]/)[0].split("/").pop() || "CV.pdf";
  return (
    <a
      className={className}
      href={href}
      {...(isExternal(href) ? { target: "_blank", rel: "noopener noreferrer" } : { download: file })}
    >
      {plate ? (
        <span className="plate">
          <Icon name="download" />
        </span>
      ) : (
        <Icon name="download" />
      )}
      Download CV
    </a>
  );
}
