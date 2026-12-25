// SPDX-License-Identifier: Apache-2.0
//
// Shared head-metadata rewriter for the prerender scripts.
//
// The built index.html already carries the homepage's title, description,
// canonical, OG/Twitter cards and JSON-LD. Prerendered pages are copies of
// that shell, so every page-specific value must REPLACE the homepage value in
// place. Appending a second block (what the scripts used to do) left two
// canonicals, two og:urls and the homepage SoftwareApplication JSON-LD on
// every inner page. Each replace below asserts the template had exactly one
// match so a change to index.html fails the build loudly instead of silently
// reintroducing duplicates.

export const ORIGIN = "https://markview.ai";

export const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function replaceOnce(html, re, replacement, label) {
  const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
  const count = (html.match(new RegExp(re.source, flags)) || []).length;
  if (count !== 1) {
    throw new Error(`seo-head: expected exactly 1 ${label} in template, found ${count}`);
  }
  return html.replace(re, replacement);
}

const META_NAMES = {
  description: /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
  robots: /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
};
const OG_PROPERTIES = {
  "og:type": /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
  "og:site_name": /<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i,
  "og:title": /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
  "og:description": /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
  "og:url": /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
  "og:image": /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
  "og:image:width": /<meta\s+property="og:image:width"\s+content="[^"]*"\s*\/?>/i,
  "og:image:height": /<meta\s+property="og:image:height"\s+content="[^"]*"\s*\/?>/i,
};
const TWITTER_NAMES = {
  "twitter:card": /<meta\s+name="twitter:card"\s+content="[^"]*"\s*\/?>/i,
  "twitter:title": /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
  "twitter:description": /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
  "twitter:image": /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
};

/**
 * Rewrite the copied homepage shell's head for one page, in place.
 *
 * @param {string} html Built index.html shell.
 * @param {object} page
 * @param {string} page.title
 * @param {string} page.description
 * @param {string} page.canonical Absolute canonical URL (trailing slash for directory pages).
 * @param {string} [page.ogType]
 * @param {string} [page.ogImage]
 * @param {string} [page.ogSiteName]
 * @param {string} [page.robots]
 * @param {object} page.jsonLd JSON-LD object for this page.
 * @returns {string}
 */
export function applyPageHead(html, page) {
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const canonical = escapeHtml(page.canonical);
  const ogType = escapeHtml(page.ogType ?? "website");
  const ogTitle = escapeHtml(page.ogTitle ?? page.title);
  const ogDescription = escapeHtml(page.ogDescription ?? page.description);
  const ogImage = escapeHtml(page.ogImage ?? `${ORIGIN}/og-image.png`);
  const ogSiteName = escapeHtml(page.ogSiteName ?? "MarkView");
  const twitterTitle = escapeHtml(page.twitterTitle ?? page.ogTitle ?? page.title);
  const twitterDescription = escapeHtml(page.twitterDescription ?? page.ogDescription ?? page.description);

  let out = html;
  out = replaceOnce(out, /<title>[^<]*<\/title>/i, `<title>${title}</title>`, "<title>");
  out = replaceOnce(out, META_NAMES.description, `<meta name="description" content="${description}" />`, "meta description");
  out = replaceOnce(
    out,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${canonical}" />`,
    "canonical link",
  );
  out = replaceOnce(out, OG_PROPERTIES["og:type"], `<meta property="og:type" content="${ogType}" />`, "og:type");
  out = replaceOnce(
    out,
    OG_PROPERTIES["og:site_name"],
    `<meta property="og:site_name" content="${ogSiteName}" />`,
    "og:site_name",
  );
  out = replaceOnce(out, OG_PROPERTIES["og:title"], `<meta property="og:title" content="${ogTitle}" />`, "og:title");
  out = replaceOnce(
    out,
    OG_PROPERTIES["og:description"],
    `<meta property="og:description" content="${ogDescription}" />`,
    "og:description",
  );
  out = replaceOnce(out, OG_PROPERTIES["og:url"], `<meta property="og:url" content="${canonical}" />`, "og:url");
  out = replaceOnce(out, OG_PROPERTIES["og:image"], `<meta property="og:image" content="${ogImage}" />`, "og:image");
  out = replaceOnce(
    out,
    OG_PROPERTIES["og:image:width"],
    `<meta property="og:image:width" content="${page.ogImageWidth ?? 1200}" />`,
    "og:image:width",
  );
  out = replaceOnce(
    out,
    OG_PROPERTIES["og:image:height"],
    `<meta property="og:image:height" content="${page.ogImageHeight ?? 630}" />`,
    "og:image:height",
  );
  out = replaceOnce(
    out,
    TWITTER_NAMES["twitter:card"],
    `<meta name="twitter:card" content="${escapeHtml(page.twitterCard ?? "summary_large_image")}" />`,
    "twitter:card",
  );
  out = replaceOnce(
    out,
    TWITTER_NAMES["twitter:title"],
    `<meta name="twitter:title" content="${twitterTitle}" />`,
    "twitter:title",
  );
  out = replaceOnce(
    out,
    TWITTER_NAMES["twitter:description"],
    `<meta name="twitter:description" content="${twitterDescription}" />`,
    "twitter:description",
  );
  out = replaceOnce(
    out,
    TWITTER_NAMES["twitter:image"],
    `<meta name="twitter:image" content="${ogImage}" />`,
    "twitter:image",
  );

  // JSON-LD: swap the homepage block for this page's structured data.
  const jsonLd = JSON.stringify(page.jsonLd, null, 2)
    .split("\n")
    .map((line, i) => (i === 0 ? line : `      ${line}`))
    .join("\n");
  out = replaceOnce(
    out,
    /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">\n      ${jsonLd}\n    </script>`,
    "JSON-LD block",
  );

  // robots: pages that opt in get exactly one tag; home keeps whatever the
  // shell has (none) rather than churning the homepage.
  const robotsTag = page.robots ? `<meta name="robots" content="${escapeHtml(page.robots)}" />` : "";
  if (META_NAMES.robots.test(out)) {
    out = replaceOnce(out, META_NAMES.robots, robotsTag, "meta robots");
  } else if (robotsTag) {
    out = replaceOnce(out, /<\/head>/i, `    ${robotsTag}\n  </head>`, "</head>");
  }

  return out;
}

/** Trim a plain-text description for meta tags. */
export function metaDescription(text, fallback = "") {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean || String(fallback ?? "").trim();
}
