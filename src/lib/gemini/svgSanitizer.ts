const DANGEROUS_ELEMENTS = [
  "script",
  "foreignObject",
  "iframe",
  "object",
  "embed",
  "applet",
  "frame",
  "frameset",
  "meta",
  "link",
  "base",
  "form",
  "input",
  "textarea",
  "button",
  "select",
  "audio",
  "video",
  "canvas",
  "style",
];

/**
 * Strictly sanitizes generated inline SVG markup so only declarative vector graphics
 * remain (no scripts, foreignObject, embedded media, event handlers, or active/external URLs).
 */
export function sanitizeSvg(svgRaw?: string | null): string | undefined {
  if (!svgRaw || typeof svgRaw !== "string") return undefined;

  const svgStart = svgRaw.search(/<svg[\s>]/i);
  if (svgStart === -1) return undefined;

  let cleaned = svgRaw.slice(svgStart);
  const svgEnd = cleaned.search(/<\/svg>/i);
  if (svgEnd !== -1) {
    cleaned = cleaned.slice(0, svgEnd + 6);
  } else {
    return undefined;
  }

  // Strip comments, CDATA, XML processing instructions, DOCTYPE/ENTITY declarations
  cleaned = cleaned
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/gi, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST)[\s\S]*?>/gi, "");

  // Strip dangerous container elements and self-closing variants
  for (const tag of DANGEROUS_ELEMENTS) {
    const pairRegex = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, "gi");
    const selfRegex = new RegExp(`<${tag}\\b[^>]*\\/?>`, "gi");
    cleaned = cleaned.replace(pairRegex, "").replace(selfRegex, "");
  }

  // Strip animation elements that mutate href/xlink:href/src or event attributes
  cleaned = cleaned.replace(
    /<(?:animate|animateTransform|animateMotion|set)\b[^>]*(?:attributeName\s*=\s*(['"]?)(?:href|xlink:href|src|on[a-z]+)\1)[^>]*\/?>(?:[\s\S]*?<\/(?:animate|animateTransform|animateMotion|set)\s*>)?/gi,
    ""
  );

  // Strip all inline event handlers (on*=..., regardless of quote style or newlines)
  cleaned = cleaned
    .replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+formaction\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // Strip dangerous or external URIs in href, xlink:href, src, action
  // Only permit internal SVG fragment refs (#...) for markers/gradients/clipPaths
  cleaned = cleaned.replace(
    /\s+(?:xlink:)?(?:href|src|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (_full, d1?: string, d2?: string, d3?: string) => {
      const val = (d1 ?? d2 ?? d3 ?? "").trim();
      const decoded = val.replace(/&#x?[0-9a-f]+;?/gi, "").replace(/\s+/g, "").toLowerCase();
      if (val.startsWith("#") && !decoded.includes("javascript:") && !decoded.includes("vbscript:")) {
        return ` href="${val}"`;
      }
      return "";
    }
  );

  // Strip unsafe CSS properties inside inline style attributes (expression, javascript:, external url)
  cleaned = cleaned.replace(
    /\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_full, d1?: string, d2?: string) => {
      const styleVal = (d1 ?? d2 ?? "").trim();
      const lower = styleVal.toLowerCase();
      if (
        lower.includes("javascript:") ||
        lower.includes("vbscript:") ||
        lower.includes("expression(") ||
        lower.includes("-moz-binding") ||
        /url\s*\(\s*['"]?\s*(?!#)/i.test(styleVal)
      ) {
        return "";
      }
      return ` style="${styleVal.replace(/"/g, "'")}"`;
    }
  );

  // Final check: ensure root is still a valid <svg>...</svg>
  if (!/^<svg\b[^>]*>[\s\S]*<\/svg>$/i.test(cleaned.trim())) {
    return undefined;
  }

  return cleaned.trim();
}
