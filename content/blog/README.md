# Blog posts

One file per post. To publish, add one file to this folder and push to `main`. Nothing else needs editing: Vercel builds the page, the blog list, the homepage section, the sitemap and the RSS feed.

## File name

`YYYY-MM-DD-slug.mdx` (or `.md`). The date and slug must match the ones inside the file.

## Format

```
---
title: "Post title, under 60 characters"
description: "Meta description, 140 to 160 characters"
date: "2026-12-21"
slug: "url-friendly-slug"
keywords: ["main keyword", "secondary keyword"]
category: "Lead response"   # one of: Lead response, CRM, Automation, Follow-up, Revenue operations
readingTime: 5
draft: false
---

First paragraph, with the main keyword in it.

## First section
```

Optional lines:

- `updated: "2027-01-10"` when you edit a post later.
- `image: "/assets/img/blog/example.png"` for a custom share image (1200 x 630), with `image_alt: "What it shows"`. Without it, the site's share image is used.

## When a post shows

- `draft: true` never shows on the site.
- A future `date` does not show until that day (UTC). The site only updates when it is built, so a post dated ahead appears on the first deploy on or after its date. The simplest way is to add the file on the day it should go live.

## What you can write

`##`, `###` and `####` headings, paragraphs, bold, italic, links, images, bullet and numbered lists (nested too), quotes, tables and code blocks. See `2026-12-17-example-post.mdx`.

Posts are plain Markdown. HTML, imports and components are not supported, even in `.mdx` files.

## Checks

Run `node scripts/build-blog.js` to check a post before pushing.

These stop the build, so the live site stays as it was until they are fixed:

- a missing or wrong front matter line, or a file name that doesn't match
- an em dash, or a placeholder such as `TODO`
- a link or image on this site that doesn't exist, or a link to an unpublished post
- an image without alt text
- a `#` heading (the title is already the H1), HTML or components

These only print a warning: title, description and post length, number of links, skipped heading levels, and a main keyword missing from the title, description or first paragraph.

Problems in drafts and future posts never stop the build.

Writing rules are in `../BLOG-RULES.md`.
