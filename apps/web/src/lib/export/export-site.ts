import { db } from '@/lib/storage/db';
import { parseFrontmatter } from '@/lib/markdown/frontmatter';
import { expandTransclusions, extractSection, findTransclusionTarget } from '@/lib/markdown/transclude';
import { triggerDownload, renderMarkdownForExport, escapeHtmlText, katexCssLink, uniqueEntryName } from './export-utils';

/**
 * Export a workspace as a self-contained static HTML site with navigation sidebar.
 * Generates an HTML file per markdown file + index.html with sidebar, packaged as .zip.
 */
export async function downloadAsStaticSite(
  workspaceId: string,
  title: string,
  theme: 'dark' | 'light'
): Promise<void> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  const files = await db.files
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();

  if (files.length === 0) return;

  const isDark = theme === 'dark';
  const colors = isDark
    ? { bg: '#0d1117', sidebar: '#161b22', text: '#e6edf3', muted: '#8b949e', border: '#30363d', link: '#58a6ff', active: 'rgba(88,166,255,0.1)', code: '#161b22' }
    : { bg: '#ffffff', sidebar: '#f6f8fa', text: '#1f2328', muted: '#656d76', border: '#d0d7de', link: '#0969da', active: 'rgba(9,105,218,0.08)', code: '#f6f8fa' };

  const siteFolder = zip.folder(title) || zip;

  // Generate HTML for each file
  const pages: { filename: string; htmlFilename: string; content: string }[] = [];
  // Duplicate filenames would silently overwrite each other in the zip;
  // 'index.html' is reserved for the redirect page below.
  const usedNames = new Set<string>(['index.html']);
  for (const file of files) {
    // Strip YAML frontmatter like the viewer does — a leading `---` block
    // otherwise renders as a stray <hr> + garbled heading.
    const body = parseFrontmatter(file.content).content;
    // Match the viewer: expand `![[note]]` transclusions from workspace files
    // before rendering each page.
    const expanded = await expandTransclusions(body, async (name, heading) => {
      const match = findTransclusionTarget(files, name);
      if (!match) return null;
      return heading ? extractSection(match.content, heading) : match.content;
    });
    const html = await renderMarkdownForExport(expanded);
    const htmlFilename = uniqueEntryName(usedNames, file.filename.replace(/\.(?:md|markdown)$/i, '.html'));
    pages.push({ filename: file.filename, htmlFilename, content: html });
  }

  // CSS
  const css = buildSiteCss(colors);
  siteFolder.file('style.css', css);

  // Build each page
  const pageBySource = new Map(pages.map((p) => [p.filename.toLowerCase(), p.htmlFilename]));
  const pageByBasename = new Map(pages.map((p) => [p.filename.split('/').pop()!.toLowerCase(), p.htmlFilename]));
  for (const page of pages) {
    const sidebar = buildSidebar(pages, page.htmlFilename);
    const content = rewriteInternalMarkdownLinks(page.content, page.htmlFilename, pageBySource, pageByBasename);
    const fullHtml = buildPageHtml(
      page.filename.replace(/\.(?:md|markdown)$/i, ''),
      content,
      sidebar,
      title,
      page.htmlFilename,
    );
    siteFolder.file(page.htmlFilename, fullHtml);
  }

  // Index.html → redirect to first file (page names never collide with
  // it — 'index.html' is pre-reserved in usedNames above).
  if (pages.length > 0) {
    const indexHtml = `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${relativeSiteUrl('index.html', pages[0].htmlFilename)}"></head><body></body></html>`;
    siteFolder.file('index.html', indexHtml);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${title}-site.zip`);
}

function encodeSitePath(filename: string): string {
  // Keep folder separators, but encode URL delimiters in each filename.
  return filename.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

function rewriteInternalMarkdownLinks(
  html: string,
  fromPage: string,
  pageBySource: Map<string, string>,
  pageByBasename: Map<string, string>
): string {
  // The app navigates internal markdown links by basename; exported static
  // pages have no client-side router, so rewrite .md/.markdown hrefs to the
  // matching exported HTML page (relative to the current page) and preserve
  // any #fragment. External/scheme links and non-markdown hrefs are untouched.
  return html.replace(/href="([^"]*?\.(?:md|markdown))(#[^"]*)?"/gi, (match, hrefPath: string, hash: string | undefined) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(hrefPath)) return match;
    const key = hrefPath.replace(/\\/g, '/').toLowerCase();
    const basename = key.split('/').pop()!;
    const target = pageBySource.get(key) ?? pageByBasename.get(basename);
    if (!target) return match;
    return `href="${relativeSiteUrl(fromPage, target)}${hash ?? ''}"`;
  });
}

/**
 * Resolve `toPage` (e.g. 'docs/sub/deep.html' or 'style.css') relative to
 * `fromPage`'s folder (e.g. 'docs/sub/page.html'). Exported pages can live in
 * nested folders, so links and the stylesheet must climb back to the site
 * root with `../` instead of assuming every page sits beside style.css.
 */
function relativeSiteUrl(fromPage: string, toPage: string): string {
  const fromDir = fromPage.split('/').slice(0, -1);
  const toParts = toPage.split('/');
  const toDir = toParts.slice(0, -1);
  let common = 0;
  while (common < fromDir.length && common < toDir.length && fromDir[common] === toDir[common]) {
    common += 1;
  }
  const up = Array(fromDir.length - common).fill('..');
  return encodeSitePath([...up, ...toParts.slice(common)].join('/'));
}

function buildSidebar(
  pages: { filename: string; htmlFilename: string }[],
  currentPage: string
): string {
  return pages
    .map((p) => {
      const isActive = p.htmlFilename === currentPage;
      const name = p.filename.replace(/\.(?:md|markdown)$/i, '');
      return `<a href="${relativeSiteUrl(currentPage, p.htmlFilename)}" class="nav-item${isActive ? ' active' : ''}">${escapeHtmlText(name)}</a>`;
    })
    .join('\n');
}

function buildPageHtml(
  pageTitle: string,
  bodyHtml: string,
  sidebarHtml: string,
  siteTitle: string,
  pageHtmlFilename: string
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtmlText(pageTitle)} — ${escapeHtmlText(siteTitle)}</title>
<link rel="stylesheet" href="${relativeSiteUrl(pageHtmlFilename, 'style.css')}">
${katexCssLink(bodyHtml)}
</head>
<body>
<aside class="sidebar">
  <div class="sidebar-title">${escapeHtmlText(siteTitle)}</div>
  <nav>${sidebarHtml}</nav>
</aside>
<main class="content">
  ${bodyHtml}
</main>
</body>
</html>`;
}

function buildSiteCss(c: Record<string, string>): string {
  return `
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  background: ${c.bg}; color: ${c.text}; display: flex; min-height: 100vh;
}
.sidebar {
  width: 260px; background: ${c.sidebar}; border-right: 1px solid ${c.border};
  padding: 20px 16px; position: fixed; top: 0; left: 0; bottom: 0; overflow-y: auto;
}
.sidebar-title {
  font-size: 14px; font-weight: 700; color: ${c.text}; margin-bottom: 16px;
  padding-bottom: 12px; border-bottom: 1px solid ${c.border};
}
.nav-item {
  display: block; padding: 6px 12px; margin: 2px 0; border-radius: 6px;
  font-size: 13px; color: ${c.muted}; text-decoration: none; transition: all 0.15s;
}
.nav-item:hover { background: ${c.active}; color: ${c.text}; }
.nav-item.active { background: ${c.active}; color: ${c.link}; font-weight: 600; }
.content {
  margin-left: 260px; padding: 40px 48px; max-width: 840px; flex: 1;
  font-size: 16px; line-height: 1.7;
}
h1, h2, h3, h4, h5, h6 { margin-top: 1.5em; margin-bottom: 0.6em; font-weight: 600; }
h1 { font-size: 2em; border-bottom: 1px solid ${c.border}; padding-bottom: 0.3em; }
h2 { font-size: 1.5em; border-bottom: 1px solid ${c.border}; padding-bottom: 0.3em; }
a { color: ${c.link}; text-decoration: none; }
a:hover { text-decoration: underline; }
code { font-family: 'JetBrains Mono', monospace; font-size: 0.875em; background: ${c.code}; padding: 0.15em 0.4em; border-radius: 4px; }
pre { padding: 16px 20px; background: ${c.code}; border: 1px solid ${c.border}; border-radius: 12px; overflow-x: auto; margin: 1em 0; }
pre code { background: none; padding: 0; }
table { width: 100%; border-collapse: collapse; margin: 1em 0; }
th, td { padding: 10px 16px; border: 1px solid ${c.border}; text-align: left; }
th { background: ${c.sidebar}; font-weight: 600; }
blockquote { border-left: 4px solid ${c.border}; padding: 8px 16px; margin: 1em 0; color: ${c.muted}; }
ul, ol { padding-left: 2em; margin-bottom: 1em; }
li { margin-bottom: 0.35em; }
img { max-width: 100%; border-radius: 8px; }
hr { border: none; border-top: 1px solid ${c.border}; margin: 2em 0; }
@media (max-width: 768px) {
  .sidebar { display: none; }
  .content { margin-left: 0; padding: 20px; }
}
`;
}

