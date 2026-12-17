#!/usr/bin/env node
/**
 * Thrivebuild blog builder. No dependencies, Node 18+.
 *
 *   node scripts/build-blog.js
 *
 * Reads content/blog/YYYY-MM-DD-slug.mdx (or .md) and writes:
 *   blog/<slug>.html     one page per post (served at /blog/<slug>)
 *   blog/index.html      the blog index, newest first (served at /blog)
 *   blog/rss.xml         RSS 2.0 feed
 *   sitemap.xml          the block between <!-- blog:start --> and <!-- blog:end -->
 *   index.html           the block between <!-- blog-latest:start --> and <!-- blog-latest:end -->
 *
 * The site header, footer and booking section are copied from case-studies.html,
 * so the blog always matches the live nav and footer.
 *
 * Posts with "draft: true" or a future date are left out of all of these.
 *
 * Post format: content/blog/README.md. Writing rules: content/BLOG-RULES.md.
 * Rule checks: errors stop the build (so a broken
 * post never deploys), warnings are printed but do not.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const POSTS_DIR = path.join(ROOT, "content", "blog");
const OUT_DIR = path.join(ROOT, "blog");
const SITE = "https://thrivebuild.co";
const THUMB = `${SITE}/assets/brand/og-image.png`;
const AUTHOR_LINE = "Sam Adebayo, Revenue Systems Architect at Thrivebuild";
const REQUIRED = ["title", "description", "date", "slug", "keywords", "category"];
const CATEGORIES = ["Lead response", "CRM", "Automation", "Follow-up", "Revenue operations"];
const INTERNAL_TARGETS = /^\/(pricing|case-studies|blog\/[a-z0-9-]+)\/?(#.*)?$/;

const errors = [];
const warnings = [];
const skipped = [];
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const eol = (text) => (text.includes("\r\n") ? "\r\n" : "\n");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const escHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const escXml = escHtml;
const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const niceDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const rfc822 = (iso) => new Date(`${iso}T09:00:00Z`).toUTCString();

// ---------------------------------------------------------------------------
// Front matter: simple "key: value" lines. Values can be quoted, lists are
// [a, "b, c"] or "- item" lines, and a # comment after a value is ignored.
// ---------------------------------------------------------------------------
function parseFrontMatter(raw, problem) {
  const m = raw.replace(/^\uFEFF/, "").match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/);
  if (!m) { problem("missing front matter (--- block at the top)"); return null; }
  const data = {};
  let listKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && listKey) { data[listKey].push(scalar(item[1])); continue; }
    const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (!kv) { problem(`can't read front matter line "${line}"`); continue; }
    const key = kv[1];
    const val = kv[2].trim();
    listKey = null;
    if (val === "" || val.startsWith("#")) { data[key] = []; listKey = key; continue; }
    const list = val.match(/^\[(.*)\]\s*(?:#.*)?$/);
    data[key] = list
      ? (list[1].match(/"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^,]+/g) || []).map((s) => scalar(s)).filter(Boolean)
      : scalar(val);
  }
  return { data, body: m[2] || "" };
}
function scalar(text) {
  const s = text.trim();
  let m;
  if ((m = s.match(/^"((?:\\.|[^"\\])*)"\s*(?:#.*)?$/))) return m[1].replace(/\\(["\\])/g, "$1");
  if ((m = s.match(/^'((?:''|[^'])*)'\s*(?:#.*)?$/))) return m[1].replace(/''/g, "'");
  return s.replace(/\s+#.*$/, "");
}

// ---------------------------------------------------------------------------
// Markdown to HTML (the subset posts need)
// Blocks: ## to #### headings, paragraphs, nested - and 1. lists, > quotes,
//         | tables, ``` code blocks, ---
// Inline: **bold**, *italic*, `code`, [text](url), ![alt text](image)
// ---------------------------------------------------------------------------
function inline(text) {
  const held = [];
  const hold = (html) => { held.push(html); return `\u0000${held.length - 1}\u0000`; };
  let s = text.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${escHtml(c)}</code>`));
  s = escHtml(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;.*?&quot;)?\)/g, (_, alt, src) => hold(`<img src="${src}" alt="${alt}"${imageSize(src)} loading="lazy" decoding="async">`));
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;.*?&quot;)?\)/g, (_, label, url) => {
    const ext = /^https?:\/\//.test(url) && !url.startsWith(SITE);
    return `${hold(ext ? `<a href="${url}" target="_blank" rel="noopener noreferrer">` : `<a href="${url}">`)}${label}</a>`;
  });
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  while (/\u0000\d+\u0000/.test(s)) s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => held[+i]);
  return s;
}

// width and height for local PNG and JPEG images, so the page doesn't jump as they load
function imageSize(src) {
  const file = path.join(ROOT, src.split(/[?#]/)[0]);
  if (!src.startsWith("/") || !/\.(png|jpe?g)$/i.test(file) || !fs.existsSync(file)) return "";
  const b = fs.readFileSync(file);
  const attrs = (w, h) => ` width="${w}" height="${h}"`;
  if (b.length > 24 && b.toString("latin1", 1, 4) === "PNG") return attrs(b.readUInt32BE(16), b.readUInt32BE(20));
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return attrs(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
  }
  return "";
}

const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const FENCE = /^\s*(```+|~~~+)\s*([\w-]*)/;
const indentOf = (l) => l.match(/^\s*/)[0].length;

function markdown(md, problem, warn) {
  const toc = [];
  const ids = new Set();
  let lastLevel = 1;
  const isBlockStart = (l) => /^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~|---+\s*$)/.test(l);

  function blocks(lines) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      let m;
      if ((m = line.match(FENCE))) {
        const code = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(m[1])) code.push(lines[i++]);
        if (i >= lines.length) problem(`code block is never closed (${m[1]})`);
        i++;
        out.push(`<pre tabindex="0"><code${m[2] ? ` class="language-${m[2]}"` : ""}>${escHtml(code.join("\n"))}</code></pre>`);
      } else if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*$/))) {
        const level = m[1].length;
        i++;
        if (level === 1) { problem("use ## or ### in the post body; the template adds the H1 from the title"); continue; }
        if (level > lastLevel + 1) warn(`heading "${m[2]}" skips a level (use ## before ###)`);
        lastLevel = level;
        const base = slugify(m[2]) || "section";
        let id = base;
        for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
        ids.add(id);
        if (level === 2) toc.push({ id, text: m[2] });
        out.push(`<h${level} id="${id}">${inline(m[2])}</h${level}>`);
      } else if (/^---+\s*$/.test(line)) {
        out.push("<hr>"); i++;
      } else if ((m = line.match(ITEM))) {
        i = list(lines, i, out);
      } else if (/^>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
        out.push(`<blockquote>\n${blocks(buf).join("\n")}\n</blockquote>`);
      } else if (/^\|/.test(line)) {
        const rows = [];
        while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
        const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        const headRow = cells(rows[0]);
        const body = rows.slice(/^\|?\s*:?-{3,}/.test(rows[1] || "") ? 2 : 1).map(cells);
        out.push(`<div class="table-wrap" tabindex="0"><table>\n  <thead><tr>${headRow.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead>\n  <tbody>\n${body.map((r) => `    <tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("\n")}\n  </tbody>\n</table></div>`);
      } else {
        const buf = [lines[i++].trim()];
        while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) buf.push(lines[i++].trim());
        out.push(`<p>${inline(buf.join(" "))}</p>`);
      }
    }
    return out;
  }

  // One list from line i. Indented lines belong to the item above, so lists can
  // nest, and blank lines between items do not restart the numbering.
  function list(lines, i, out) {
    const first = lines[i].match(ITEM);
    const base = first[1].length;
    const ordered = /\d/.test(first[2]);
    const start = ordered ? parseInt(first[2], 10) : 1;
    const items = [];
    while (i < lines.length) {
      const m = lines[i].match(ITEM);
      if (m && m[1].length <= base + 1 && /\d/.test(m[2]) === ordered) { items.push([m[3]]); i++; continue; }
      if (!lines[i].trim()) {
        let n = i;
        while (n < lines.length && !lines[n].trim()) n++;
        const next = n < lines.length ? lines[n].match(ITEM) : null;
        const more = n < lines.length && (indentOf(lines[n]) > base + 1 || (next && indentOf(lines[n]) <= base + 1 && /\d/.test(next[2]) === ordered));
        if (!more) break;
        items[items.length - 1].push("");
        i = n;
        continue;
      }
      if (indentOf(lines[i]) > base + 1) { items[items.length - 1].push(lines[i]); i++; continue; }
      if (m || isBlockStart(lines[i])) break;
      items[items.length - 1].push(lines[i].trim()); i++; // wrapped line of the same item
    }
    const html = items.map((item) => {
      const rest = item.slice(1);
      const pad = Math.min(...rest.filter((l) => indentOf(l) > 0).map(indentOf), Infinity);
      const body = [item[0], ...rest.map((l) => (pad === Infinity ? l : l.slice(Math.min(pad, indentOf(l)))))];
      const parts = blocks(body);
      if (parts.length && parts[0].startsWith("<p>")) parts[0] = parts[0].replace(/^<p>([\s\S]*)<\/p>$/, "$1");
      return `  <li>${parts.join("\n")}</li>`;
    });
    const tag = ordered ? "ol" : "ul";
    out.push(`<${tag}${start > 1 ? ` start="${start}"` : ""}>\n${html.join("\n")}\n</${tag}>`);
    return i;
  }

  return { html: blocks(md.replace(/\r\n/g, "\n").replace(/\t/g, "    ").split("\n")).join("\n"), toc };
}

// ---------------------------------------------------------------------------
// Load and check posts. Drafts and posts with a future date are left out of the
// site, and problems in them are only printed, so they never block a deploy.
// ---------------------------------------------------------------------------
function loadPosts() {
  if (!fs.existsSync(POSTS_DIR)) return [];
  const today = new Date().toISOString().slice(0, 10);
  const found = [];
  for (const file of fs.readdirSync(POSTS_DIR).filter((f) => /\.mdx?$/.test(f) && f.toLowerCase() !== "readme.md").sort()) {
    const rel = `content/blog/${file}`;
    const problems = [];
    const notes = [];
    const problem = (t) => problems.push(`${rel}: ${t}`);
    const warn = (t) => notes.push(`${rel}: ${t}`);
    const fm = parseFrontMatter(fs.readFileSync(path.join(POSTS_DIR, file), "utf8"), problem);
    const p = fm ? fm.data : {};
    const draft = String(p.draft === undefined ? false : p.draft).toLowerCase();
    if (fm && !["true", "false"].includes(draft)) problem(`draft must be true or false, not "${p.draft}"`);
    const hidden = draft === "true" ? "draft" : /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.date > today ? `scheduled for ${p.date}` : "";
    if (fm) {
      for (const k of REQUIRED) if (p[k] === undefined || p[k] === "" || (Array.isArray(p[k]) && !p[k].length)) problem(`front matter "${k}" is missing`);
    }
    const post = problems.length ? null : checkPost(p, fm.body, file, problem, warn);
    found.push({ rel, hidden, problems, notes, post });
  }
  const live = found.filter((f) => !f.hidden);
  const seen = new Set();
  for (const f of live) {
    if (!f.post) continue;
    if (seen.has(f.post.slug)) f.problems.push(`${f.rel}: slug "${f.post.slug}" is used twice`);
    seen.add(f.post.slug);
  }
  for (const f of found) {
    if (f.post) for (const u of f.post.localUrls) if (!targetExists(u, seen)) f.problems.push(`${f.rel}: ${u} goes nowhere (missing, or a post that is not published yet)`);
    if (f.hidden) {
      skipped.push(`${f.rel} (${f.hidden})`);
      warnings.push(...f.problems.map((t) => `${t} [fix before publishing]`));
    } else errors.push(...f.problems);
    if (!f.hidden) warnings.push(...f.notes);
  }
  return live.filter((f) => f.post).map((f) => f.post).sort((a, b) => (a.date === b.date ? a.slug.localeCompare(b.slug) : b.date.localeCompare(a.date)));
}

function targetExists(url, liveSlugs) {
  const target = url.split(/[?#]/)[0].replace(/\/$/, "");
  if (!target || target === "/blog") return true;
  const post = target.match(/^\/blog\/([a-z0-9-]+)$/);
  if (post) return liveSlugs.has(post[1]);
  return [target, `${target}.html`, `${target}/index.html`].some((c) => { const f = path.join(ROOT, c); return fs.existsSync(f) && fs.statSync(f).isFile(); });
}

function checkPost(p, body, file, problem, warn) {
  for (const k of ["title", "description", "date", "slug", "category"]) if (Array.isArray(p[k])) { problem(`front matter "${k}" must be text, not a list`); return null; }
  if (!Array.isArray(p.keywords)) p.keywords = [p.keywords];
  const name = file.match(/^(\d{4}-\d{2}-\d{2})-([a-z0-9-]+)\.mdx?$/);
  if (!name) problem("file name must be YYYY-MM-DD-slug.mdx (or .md)");
  else {
    if (name[1] !== p.date) problem(`date "${p.date}" does not match the file name`);
    if (name[2] !== p.slug) problem(`slug "${p.slug}" does not match the file name`);
  }
  const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d));
  if (!isDate(p.date)) { problem("date must be YYYY-MM-DD"); return null; }
  if (p.updated !== undefined && !isDate(p.updated)) problem("updated must be YYYY-MM-DD");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) problem("slug must be lowercase words joined by hyphens");
  const category = CATEGORIES.find((c) => c.toLowerCase() === p.category.toLowerCase());
  if (!category) problem(`category "${p.category}" is not one of: ${CATEGORIES.join(", ")}`);
  if (p.title.length >= 60) warn(`title is ${p.title.length} characters (aim for under 60)`);
  if (p.description.length < 140 || p.description.length > 160) warn(`description is ${p.description.length} characters (aim for 140 to 160)`);

  // Links, images and wording are checked outside code blocks and `code`
  const text = body.replace(/^\s*(```+|~~~+)[\s\S]*?^\s*\1\s*$/gm, "").replace(/`[^`\n]*`/g, "");
  const everything = `${p.title}\n${p.description}\n${p.keywords.join("\n")}\n${p.image_alt || ""}\n${body}`;
  if (/\u2014|&mdash;/.test(everything)) problem("contains an em dash (use a comma, a full stop or brackets)");
  if (/\[(CONFIRM|TODO)/i.test(text) || /\bTODO\b|XX%/.test(text)) problem("contains a placeholder ([CONFIRM], TODO or XX%)");
  if (/^\s*(import|export)\s.*(from\s|=|['"])/m.test(text) || /<\/?[A-Za-z][\w.]*(\s[^<>]*)?\/?>/.test(text) || /\{\/\*/.test(text)) problem("contains HTML, JSX or an import. Posts are plain Markdown, so use Markdown or put it in a code block");

  const { html, toc } = markdown(body, problem, warn);
  const images = [...text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)/g)];
  for (const [, alt, src] of images) if (!alt.trim()) problem(`image ${src} has no alt text`);
  const links = [...text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").matchAll(/\]\(([^)\s]+)/g)].map((x) => x[1]);
  const localUrls = [...links, ...images.map((x) => x[2]), ...(p.image ? [p.image] : [])].map((u) => (u.startsWith(`${SITE}/`) ? u.slice(SITE.length) : u)).filter((u) => u.startsWith("/"));
  for (const u of [...links, ...images.map((x) => x[2]), ...(p.image ? [p.image] : [])]) if (!/^(https?:\/\/|mailto:|tel:|\/|#)/.test(u)) problem(`link "${u}" must start with / or https://`);

  const plain = text.replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1").replace(/[#>*|_-]/g, " ");
  const words = plain.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
  if (words < 900 || words > 1400) warn(`${words} words (BLOG-RULES: 900 to 1,400)`);
  const internal = links.filter((u) => INTERNAL_TARGETS.test(u)).length;
  const external = links.filter((u) => /^https?:\/\//.test(u) && !u.startsWith(SITE)).length;
  if (internal < 2) warn(`${internal} internal links to /pricing, /case-studies or a post (need at least 2)`);
  if (external < 1 || external > 2) warn(`${external} outside links (BLOG-RULES: 1 to 2)`);
  const main = p.keywords[0].toLowerCase();
  const firstPara = (text.split(/\n\s*\n/).find((b) => b.trim() && !/^\s*(#|!\[)/.test(b)) || "").toLowerCase().replace(/\s+/g, " ");
  for (const [where, t] of [["title", p.title], ["description", p.description], ["first paragraph", firstPara]]) {
    if (!t.toLowerCase().includes(main)) warn(`main keyword "${p.keywords[0]}" is not in the ${where}`);
  }
  const minutes = parseInt(p.readingTime, 10) || Math.max(1, Math.round(words / 230));
  return { ...p, category, html, toc, words, localUrls, readingLabel: `${minutes} min read`, minutes };
}

// ---------------------------------------------------------------------------
// Site chrome copied from case-studies.html
// ---------------------------------------------------------------------------
function chrome() {
  const src = read("case-studies.html").replace(/\r\n/g, "\n");
  const pick = (re, name) => { const m = src.match(re); if (!m) throw new Error(`case-studies.html: could not find the ${name}`); return m[0]; };
  return {
    headAssets: pick(/  <!-- Typography: Inter font preconnect -->[\s\S]*?<link rel="stylesheet" href="\/assets\/styles\.css">/, "head assets"),
    header: pick(/<body[\s\S]*?<\/header>\n/, "header"),
    book: pick(/    <!-- =+\n         9\. FINAL CTA SECTION[\s\S]*?<section id="book"[\s\S]*?\n    <\/section>\n/, "booking section"),
    footer: pick(/\n  <!-- =+\n       FOOTER[\s\S]*$/, "footer"),
  };
}

function head({ title, description, url, type, jsonld, post }) {
  const custom = post && post.image;
  const image = postImage(post);
  const imageAlt = custom ? post.image_alt || post.title : "Thrivebuild logo on a navy background";
  return `<!DOCTYPE html>
<html lang="en" class="scroll-smooth">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">

  <!-- Generated by scripts/build-blog.js. Edit the Markdown in content/blog, not this file. -->
  <title>${escHtml(title)}</title>
  <meta name="title" content="${escHtml(title)}">
  <meta name="description" content="${escHtml(description)}">
  <meta name="author" content="Sam Adebayo">
  <link rel="canonical" href="${url}">
  <link rel="alternate" type="application/rss+xml" title="Thrivebuild blog" href="${SITE}/blog/rss.xml">
  <meta name="theme-color" content="#0B1B33">

  <!-- Open Graph / Facebook -->
  <meta property="og:type" content="${type}">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${escHtml(title)}">
  <meta property="og:description" content="${escHtml(description)}">
  <meta property="og:image" content="${escHtml(image)}">${custom ? "" : `
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">`}
  <meta property="og:image:alt" content="${escHtml(imageAlt)}">
  <meta property="og:site_name" content="Thrivebuild">${post ? `
  <meta property="article:published_time" content="${post.date}">
  <meta property="article:modified_time" content="${post.updated || post.date}">
  <meta property="article:author" content="Sam Adebayo">
  <meta property="article:section" content="${escHtml(post.category)}">` : ""}

  <!-- Twitter -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:url" content="${url}">
  <meta name="twitter:title" content="${escHtml(title)}">
  <meta name="twitter:description" content="${escHtml(description)}">
  <meta name="twitter:image" content="${escHtml(image)}">
  <meta name="twitter:image:alt" content="${escHtml(imageAlt)}">

  <!-- Favicons -->
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/brand/favicon-32.png">
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/brand/favicon-192.png">
  <link rel="icon" type="image/png" sizes="512x512" href="/assets/brand/favicon-512.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/brand/favicon-180.png">

  <!-- Structured Data -->
  <script type="application/ld+json">
${JSON.stringify(jsonld, null, 2).replace(/</g, "\\u003c")}
  </script>

${CHROME.headAssets}
</head>
`;
}

const postImage = (p) => (p && p.image ? (p.image.startsWith("/") ? SITE + p.image : p.image) : THUMB);
const pill = (p) => `<span class="inline-flex px-2.5 py-1 rounded-full bg-ice border border-brand/40 text-brand-deep text-[11px] font-semibold tracking-wide uppercase">${escHtml(p.category)}</span>`;

function postCard(p) {
  return `
          <article class="group rounded-2xl border border-line bg-surface p-6 shadow-sm hover:shadow-md hover:border-brand/40 transition-all flex flex-col">
            <div class="flex flex-wrap gap-2 mb-4">${pill(p)}</div>
            <h3 class="text-lg font-bold text-ink leading-snug mb-2">
              <a href="/blog/${p.slug}" class="hover:text-brand-deep transition-colors">${escHtml(p.title)}</a>
            </h3>
            <p class="text-sm text-body leading-relaxed mb-5">${escHtml(p.description)}</p>
            <p class="mt-auto text-xs text-body"><time datetime="${p.date}">${niceDate(p.date)}</time> · ${p.readingLabel}</p>
          </article>`;
}

const ORG = { "@type": "Organization", "@id": `${SITE}/#organization`, name: "Thrivebuild", url: SITE, logo: { "@type": "ImageObject", url: `${SITE}/assets/brand/favicon-512.png`, width: 512, height: 512 } };
const PERSON = { "@type": "Person", "@id": `${SITE}/about#sam`, name: "Sam Adebayo", jobTitle: "Revenue Systems Architect", url: `${SITE}/about` };

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------
function renderPost(p, all) {
  const url = `${SITE}/blog/${p.slug}`;
  // Same category first, then the newest other posts until there are three
  const rest = all.filter((o) => o.slug !== p.slug);
  const related = [...rest.filter((o) => o.category === p.category), ...rest.filter((o) => o.category !== p.category)].slice(0, 3);
  const jsonld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#post`,
        headline: p.title,
        description: p.description,
        image: [postImage(p)],
        datePublished: p.date,
        dateModified: p.updated || p.date,
        author: PERSON,
        publisher: ORG,
        mainEntityOfPage: url,
        keywords: p.keywords.join(", "),
        articleSection: p.category,
        wordCount: p.words,
        inLanguage: "en",
      },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Blog", item: `${SITE}/blog` },
        { "@type": "ListItem", position: 2, name: p.title, item: url },
      ] },
    ],
  };
  return head({ title: `${p.title} | Thrivebuild`, description: p.description, url, type: "article", jsonld, post: p }) + CHROME.header + `
  <main id="main">

    <article class="pt-8 pb-12 md:pt-10 md:pb-16" aria-labelledby="post-title">
      <div class="max-w-[784px] mx-auto px-5 sm:px-8">
        <nav aria-label="Breadcrumb" class="mb-8">
          <ol class="flex flex-wrap items-center gap-2 text-sm text-body">
            <li><a href="/blog" class="hover:text-brand-deep font-medium">Blog</a></li>
            <li aria-hidden="true" class="text-soft">›</li>
            <li aria-current="page" class="text-ink font-medium">${escHtml(p.title)}</li>
          </ol>
        </nav>

        <div class="mb-10">
          <div class="flex flex-wrap gap-2 mb-5">${pill(p)}</div>
          <h1 id="post-title" class="text-3xl sm:text-4xl lg:text-[44px] font-bold text-ink tracking-tight leading-[1.15] mb-5" style="text-wrap: balance;">${escHtml(p.title)}</h1>
          <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-body">
            <time datetime="${p.date}">${niceDate(p.date)}</time>
            <span class="text-soft" aria-hidden="true">·</span>
            <span>${p.readingLabel}</span>
          </p>
          <p class="mt-3 text-sm text-body">By <a href="/about" class="font-semibold text-ink hover:text-brand-deep">${AUTHOR_LINE}</a></p>
        </div>

        <div class="post-body">
${p.html}
        </div>

        <!-- Author -->
        <div class="mt-14 flex items-center gap-4 rounded-2xl border border-line bg-surface-alt p-5 sm:p-6">
          <span class="shrink-0 w-12 h-12 rounded-full bg-ink text-brand flex items-center justify-center text-base font-bold" aria-hidden="true">SA</span>
          <div>
            <p class="text-base font-bold text-ink"><a href="/about" class="hover:text-brand-deep">Sam Adebayo</a></p>
            <p class="text-sm text-body">Revenue Systems Architect at Thrivebuild</p>
          </div>
        </div>

        <!-- End-of-post CTA -->
        <aside class="mt-6 rounded-2xl bg-ink text-white p-7 sm:p-10 relative overflow-hidden" aria-labelledby="post-cta-heading">
          <h2 id="post-cta-heading" class="text-2xl sm:text-3xl font-bold tracking-tight mb-3">Want to see where your deals are leaking?</h2>
          <p class="text-base text-soft leading-relaxed mb-6 max-w-xl">Book a free 20-minute Workflow Map call. We look at how your leads, follow-ups and deals move today and show you where deals get lost.</p>
          <a href="#book"
            class="inline-flex items-center justify-center px-6 py-3.5 rounded-lg bg-brand hover:bg-brand/85 text-ink text-base font-semibold transition-all shadow-md hover:shadow-lg active:scale-[0.98]">
            Book a 20-Min Workflow Map
          </a>
        </aside>
      </div>
    </article>
${related.length ? `
    <section class="py-14 md:py-16 bg-surface-alt border-y border-line" aria-labelledby="related-heading">
      <div class="max-w-6xl mx-auto px-5 sm:px-8">
        <h2 id="related-heading" class="text-xl sm:text-2xl font-bold text-ink tracking-tight mb-6">Related posts</h2>
        <div class="grid md:grid-cols-3 gap-6">${related.map(postCard).join("")}
        </div>
      </div>
    </section>
` : ""}
${CHROME.book}
  </main>
` + CHROME.footer;
}

function renderIndex(posts) {
  const url = `${SITE}/blog`;
  const desc = "Practical guides for businesses that run on leads: faster replies, steadier follow-up and a pipeline you can trust.";
  const jsonld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Blog",
        "@id": `${url}#blog`,
        url,
        name: "Thrivebuild blog",
        description: desc,
        publisher: ORG,
        blogPost: posts.map((p) => ({ "@type": "BlogPosting", headline: p.title, url: `${SITE}/blog/${p.slug}`, datePublished: p.date, author: PERSON })),
      },
    ],
  };
  const used = CATEGORIES.filter((c) => posts.some((p) => p.category === c));
  const chip = (label, value, on) => `
          <button type="button" data-category="${escHtml(value)}" aria-pressed="${on}" class="px-4 py-2 rounded-full border border-line text-sm font-semibold text-body hover:border-brand-deep hover:text-brand-deep transition-colors aria-pressed:bg-ink aria-pressed:border-ink aria-pressed:text-white">${escHtml(label)}</button>`;
  // Shown by the script below, so there are no dead buttons without JavaScript
  const filter = used.length < 2 ? "" : `
        <div id="blog-filter" class="flex flex-wrap gap-2 mb-10" role="group" aria-label="Filter posts by category" hidden>${chip("All", "", true)}${used.map((c) => chip(c, c, false)).join("")}
        </div>
        <p id="blog-filter-status" class="sr-only" role="status"></p>`;
  const filterScript = !filter ? "" : `
    <script>
      (function () {
        var bar = document.getElementById("blog-filter");
        var posts = [].slice.call(document.querySelectorAll("article[data-category]"));
        bar.hidden = false;
        bar.addEventListener("click", function (e) {
          var btn = e.target.closest("button");
          if (!btn) return;
          var pick = btn.dataset.category;
          var count = 0;
          [].forEach.call(bar.children, function (b) { b.setAttribute("aria-pressed", b === btn); });
          posts.forEach(function (p) { p.hidden = !!pick && p.dataset.category !== pick; if (!p.hidden) count++; });
          document.getElementById("blog-filter-status").textContent = count + (count === 1 ? " post shown" : " posts shown");
        });
      })();
    </script>`;
  const list = posts.map((p) => `
          <article data-category="${escHtml(p.category)}" class="py-8 first:pt-0 border-b border-line last:border-0">
            <p class="text-sm text-body mb-2"><time datetime="${p.date}">${niceDate(p.date)}</time> · ${p.readingLabel}</p>
            <h2 class="text-xl sm:text-2xl font-bold text-ink tracking-tight leading-snug mb-3">
              <a href="/blog/${p.slug}" class="hover:text-brand-deep transition-colors">${escHtml(p.title)}</a>
            </h2>
            <p class="text-base text-body leading-relaxed mb-4">${escHtml(p.description)}</p>
            <div class="flex flex-wrap items-center gap-2">${pill(p)}
              <a href="/blog/${p.slug}" class="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-brand-deep hover:text-ink">Read post <span aria-hidden="true">→</span></a>
            </div>
          </article>`).join("");
  return head({ title: "Blog | Thrivebuild", description: desc, url, type: "website", jsonld }) + CHROME.header + `
  <main id="main">

    <section class="bg-ink text-white relative overflow-hidden py-16 md:py-20" aria-labelledby="blog-heading">
      <div class="max-w-3xl mx-auto px-5 sm:px-8">
        <p class="inline-flex items-center px-3.5 py-1.5 rounded-full bg-white/5 border border-brand/40 text-xs sm:text-[13px] font-semibold text-brand tracking-wide mb-6">Blog</p>
        <h1 id="blog-heading" class="text-3xl sm:text-4xl lg:text-[48px] font-bold text-white tracking-tight leading-[1.1] mb-5" style="text-wrap: balance;">
          Notes on turning more leads into <span class="text-brand">closed deals.</span>
        </h1>
        <p class="text-base sm:text-lg text-soft leading-relaxed">${desc}</p>
        <p class="mt-4 text-sm"><a href="/blog/rss.xml" class="font-semibold text-brand hover:text-white">RSS feed</a></p>
      </div>
    </section>

    <section class="py-12 md:py-16 bg-surface" aria-label="All posts">
      <div class="max-w-3xl mx-auto px-5 sm:px-8">${filter}${posts.length ? list : `
        <p class="text-base text-body">No posts yet.</p>`}
      </div>
    </section>${filterScript}
${CHROME.book}
  </main>
` + CHROME.footer;
}

function renderLatest(posts) {
  if (!posts.length) return "";
  const latest = posts.slice(0, 3);
  return `
    <!-- ==========================================================================
         LATEST FROM THE BLOG (generated by scripts/build-blog.js)
         ========================================================================== -->
    <section id="blog-latest" class="py-16 md:py-24 bg-surface-alt border-t border-line" aria-labelledby="blog-latest-heading">
      <div class="max-w-6xl mx-auto px-5 sm:px-8">
        <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10">
          <div>
            <p class="text-xs font-semibold text-brand-deep tracking-widest uppercase mb-2">Blog</p>
            <h2 id="blog-latest-heading" class="text-2xl sm:text-3xl lg:text-4xl font-bold text-ink tracking-tight">Latest from the blog</h2>
          </div>
          <a href="/blog" class="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-deep hover:text-ink">All posts <span aria-hidden="true">→</span></a>
        </div>
        <div class="grid md:grid-cols-3 gap-6">${latest.map(postCard).join("")}
        </div>
      </div>
    </section>
`;
}

function renderRss(posts) {
  const items = posts.map((p) => `
    <item>
      <title>${escXml(p.title)}</title>
      <link>${SITE}/blog/${p.slug}</link>
      <guid isPermaLink="true">${SITE}/blog/${p.slug}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <description>${escXml(p.description)}</description>
      <author>sam@thrivebuild.co (Sam Adebayo)</author>
      <category>${escXml(p.category)}</category>
    </item>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Thrivebuild blog</title>
    <link>${SITE}/blog</link>
    <description>Practical guides for businesses that run on leads.</description>
    <language>en</language>
    <atom:link href="${SITE}/blog/rss.xml" rel="self" type="application/rss+xml"/>${posts.length ? `
    <lastBuildDate>${rfc822(posts[0].date)}</lastBuildDate>` : ""}${items}
  </channel>
</rss>
`;
}

// Replace the text between two marker comments, keeping the markers
function between(file, startRe, endMarker, inner) {
  const full = path.join(ROOT, file);
  const text = fs.readFileSync(full, "utf8");
  const nl = eol(text);
  const s = text.search(startRe);
  const e = text.indexOf(endMarker);
  if (s < 0 || e < 0 || e < s) { errors.push(`${file}: blog markers not found`); return; }
  const startLineEnd = text.indexOf("\n", s) + 1;
  const lineStart = text.lastIndexOf("\n", e) + 1;
  const updated = text.slice(0, startLineEnd) + inner.replace(/\r?\n/g, nl) + text.slice(lineStart);
  if (updated !== text) fs.writeFileSync(full, updated);
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
const CHROME = chrome();
const posts = loadPosts();
if (errors.length) {
  console.error("Blog build stopped:\n  " + errors.join("\n  "));
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const keep = new Set(["index.html", "rss.xml", ...posts.map((p) => `${p.slug}.html`)]);
for (const f of fs.readdirSync(OUT_DIR)) if (f.endsWith(".html") && !keep.has(f)) fs.unlinkSync(path.join(OUT_DIR, f)); // drop pages for deleted posts
for (const p of posts) fs.writeFileSync(path.join(OUT_DIR, `${p.slug}.html`), renderPost(p, posts));
fs.writeFileSync(path.join(OUT_DIR, "index.html"), renderIndex(posts));
fs.writeFileSync(path.join(OUT_DIR, "rss.xml"), renderRss(posts));

const sitemapEntries = [{ loc: `${SITE}/blog`, lastmod: posts[0] ? posts[0].date : null }, ...posts.map((p) => ({ loc: `${SITE}/blog/${p.slug}`, lastmod: p.updated || p.date }))]
  .map((u) => `  <url>\n    <loc>${u.loc}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ""}\n  </url>\n`).join("");
between("sitemap.xml", /<!-- blog:start/, "<!-- blog:end -->", sitemapEntries);
between("index.html", /<!-- blog-latest:start/, "<!-- blog-latest:end -->", renderLatest(posts));

if (errors.length) { console.error("Blog build stopped:\n  " + errors.join("\n  ")); process.exit(1); }
console.log(`Blog built: ${posts.length} post${posts.length === 1 ? "" : "s"}`);
for (const p of posts) console.log(`  /blog/${p.slug}  (${p.date}, ${p.words} words, ${p.readingLabel})`);
if (skipped.length) console.log("Not published:\n  " + skipped.join("\n  "));
if (warnings.length) console.log("Warnings (BLOG-RULES):\n  " + warnings.join("\n  "));
else console.log("No rule warnings.");
