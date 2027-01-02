# Thrivebuild.co - Revenue Systems

Marketing website for Thrivebuild, founded by Sam Adebayo, Revenue Systems Architect. Thrivebuild designs revenue systems: the CRM, automations and follow-up that make sure every lead is answered, every deal is tracked and nothing slips through. The message: stop losing money between the ad click and the closed deal. Visitors are turned into booked 20-minute "Workflow Map" calls.

## Services

- **Lead Response System:** fast first reply, booking link, automatic follow-up, every lead in one list.
- **CRM Build or Rebuild:** a pipeline the team actually uses (monday.com or GoHighLevel).
- **Automations and Integrations:** forms, ads, inbox, e-signature, accounting and CRM connected (Make.com).
- **Monthly Systems Partner:** ongoing improvements and support.

Public pricing is one line: "Projects start from $1,500. Monthly support available."

## Hidden pages

`solar.html`, `remodelers.html` and the three `*-for-remodelers.html` pages are kept but hidden: noindex, not in the navigation and not in the sitemap.

Zero build step required. Deploy instantly by dragging this folder onto Netlify.

---

## File Structure & What Each File Does

- `index.html`: Homepage copy and markup.
- `assets/styles.css`: The brand palette and fonts (`:root`), focus rings, and accordion animation rules.
- `assets/brand.js`: Tailwind theme. Maps class names such as `bg-ink` and `text-brand-deep` to the variables in `styles.css`.
- `assets/brand/`: Logo, ribbon symbol, favicons and the share image.
- `assets/main.js`: Mobile drawer navigation, single-open FAQ accordion enhancement, and Calendly embed manager with fallback handling.
- `assets/img/`: Case study demo boards and older proof images.
- `netlify.toml`: Netlify deployment configuration and production security headers.

---

## Placeholder Replacement Guide

Search for `[` or `EXAMPLE COPY` in `index.html` to find every customizable slot.

| Placeholder | Location in `index.html` | Purpose / Description |
| :--- | :--- | :--- |
| `[YOUR-ID]` | Line ~67 | Google Analytics 4 (GA4) measurement ID (e.g. `G-XXXXXXXXXX`). |
| *(Active)* | `assets/main.js` (`CONFIG.CALENDLY_URL`) | Connected to `https://calendly.com/samthriver/workflow`. |
| *(Active)* | `assets/main.js` (`CONFIG.CONTACT_EMAIL`) | Contact email connected to `sam@thrivebuild.co`. |
| *(Active)* | `index.html` line 976 | LinkedIn profile connected to `https://www.linkedin.com/in/sam-adebayo`. |
| *(Active)* | `index.html` proof section | Client case studies and testimonial. |
| *(Active)* | `assets/main.js` (`CONFIG.FOOTER_LOCATION`) | Location set to `Remote · Working with teams in the US, UK, Canada and Australia`. |
| *(Active)* | `assets/main.js` (`CONFIG.LINKEDIN_URL`) | Company LinkedIn connected to `https://www.linkedin.com/company/thrivebuild-co`. |

---

## Centralized Configuration (`assets/main.js`)

All dynamic links and contact defaults are now governed by the `CONFIG` object at the top of `assets/main.js`:

```javascript
const CONFIG = {
  SITE_URL: "https://thrivebuild.co",
  CALENDLY_URL: "https://calendly.com/samthriver/workflow",
  CONTACT_EMAIL: "sam@thrivebuild.co",
  FORM_URL: "#intake",
  FOOTER_LOCATION: "Remote · Working with teams in the US, UK, Canada and Australia",
  LINKEDIN_URL: "https://www.linkedin.com/company/thrivebuild-co",
};
```

> **When Connecting a Custom Domain (`thrivebuild.co`):**
> 1. Update `SITE_URL` in `assets/main.js`.
> 2. Update `<link rel="canonical">`, `<meta property="og:url">`, `<meta property="og:image">`, and `<meta name="twitter:image">` inside `<head>` of `index.html`. Social crawlers (LinkedIn, Facebook, X) do not run JavaScript, so these tags must be synced manually.

---

## Colours and fonts

All brand colours are set once, in `:root` at the top of `assets/styles.css`, as `R G B` values:

| Variable | Hex | Use |
| :--- | :--- | :--- |
| `--navy` | `#0B1B33` | Dark sections, main text on light |
| `--teal` | `#00C2A8` | Buttons (with navy text), highlights, icons on navy |
| `--teal-deep` | `#008C7A` | Teal text and links on light |
| `--ice` | `#E8F6F4` | Light tint for pills, icons and cards |
| `--off-white` | `#F4F7FA` | Alternate section background |
| `--slate` | `#64748B` | Secondary text and borders on light |
| `--slate-soft` | `#B7C3D4` | Secondary text on navy |
| `--navy-line` | `#2A3C5A` | Borders on navy |

Some places cannot read CSS variables, so update these by hand if the palette changes: the `theme-color` meta tags, the Calendly colours in `assets/main.js` and the pages, and the SVG demo boards.

Headings use Plus Jakarta Sans (700 to 800). Body text uses Inter (400 to 600). Both load from Google Fonts.

---

## Deploy to Netlify (Zero Build Step)

1. Log into [app.netlify.com](https://app.netlify.com).
2. Go to **Sites** and drag-and-drop the entire `Thrivebuild.co` folder into the upload zone.
3. In Site Settings, navigate to **Domain Management** and click **Add custom domain**.
4. Enter `thrivebuild.co`.
5. Point your DNS records at your domain registrar:
   - **Apex (`thrivebuild.co`)**: `A` record pointing to Netlify's load balancer IP (`75.2.60.5`).
   - **Subdomain (`www.thrivebuild.co`)**: `CNAME` record pointing to your Netlify site URL (e.g., `your-site-name.netlify.app`).

---

## Deploy to Vercel (Zero Build Step)

### Option A: Via Vercel CLI
1. In your terminal inside `C:\Users\USER\Thrivebuild.co`, run:
   ```bash
   npx vercel
   ```
2. Accept the default prompts (it automatically detects a static site with `vercel.json`).
3. Run `npx vercel --prod` when ready to deploy to your production domain.

### Option B: Via GitHub & Vercel Dashboard
1. Push this folder to a GitHub repository.
2. In your [Vercel Dashboard](https://vercel.com/new), select **Add New Project** and import your repository.
3. Keep default settings (Framework Preset: **Other**, Root Directory: `./`).
4. Click **Deploy**. Vercel will serve `index.html` statically and apply the security headers in `vercel.json`.

---

## Optional: Freeze Tailwind CSS for Maximum Lighthouse Score (99+)

The site currently compiles Tailwind classes on-the-fly in the browser via Tailwind's Play CDN script (~120 KB). This enables editing without any build tools.

If you later want an instant 99+ Lighthouse performance score:
1. Run this one-time command in your terminal:
   ```bash
   npx -y tailwindcss -i assets/styles.css -o assets/dist.css --minify
   ```
2. In `index.html`, remove `<script src="https://cdn.tailwindcss.com"></script>` and `<script src="/assets/brand.js"></script>` (move its theme into a Tailwind config first).
3. Update the stylesheet link to point to `<link rel="stylesheet" href="assets/dist.css">`.

## Contact forms and spam protection

Both forms post to `/api/contact` (`api/contact.js`), a Vercel function that checks the submission and then forwards it to FormSubmit, which emails sam@thrivebuild.co with a copy to aythriver@gmail.com. It runs on Vercel only, not on Netlify.

A submission is stopped, with a message the visitor can act on, when:

- the hidden trap field has a value
- it arrives less than 3 seconds after the page loaded
- the notes contain a link, or the name looks machine-made (for example "ThomasFum")
- Cloudflare Turnstile says it is a bot

Settings go in Vercel > Settings > Environment Variables, and in a local `.env` (copy `.env.example`):

| Name | What it is |
|---|---|
| `TURNSTILE_SITE_KEY` | Turnstile site key |
| `TURNSTILE_SECRET_KEY` | Turnstile secret key. Never commit it |
| `FORMSUBMIT_ID` | Optional. A new FormSubmit address ID |

Redeploy after changing them. Until both Turnstile keys are set, Turnstile is skipped and the other checks still run. Blocked and failed submissions are noted in the Vercel function logs, without personal details.

For local testing, use Cloudflare's public test keys: https://developers.cloudflare.com/turnstile/troubleshooting/testing/

## Blog

Posts are Markdown files in `content/blog/YYYY-MM-DD-slug.mdx` (or `.md`). To publish, add one file and push. Vercel runs `node scripts/build-blog.js` on every deploy (see `vercel.json`), which builds:

- `blog/<slug>.html` and `blog/index.html`
- `blog/rss.xml`
- the blog entries in `sitemap.xml`
- the "Latest from the blog" section on the homepage

Run the same command locally before committing, and commit the generated files too, so the site still works if the build step is skipped. The script has no dependencies.

- Post format: `content/blog/README.md`. Posts with `draft: true` or a future date are left out.
- `/content/*` redirects to `/blog` on the live site, so drafts can't be opened by link.
- Writing rules: `content/BLOG-RULES.md`. The build checks the rules it can and stops on errors.
- Topic backlog: `content/blog-topics.md`. Mark a topic `[x]` when its post is published.
