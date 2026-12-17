# Thrivebuild blog rules

Every post must follow these rules, whether a person or an AI writes it. The build script (`scripts/build-blog.js`) checks the rules marked **[checked]**. If a post breaks one of those, the build stops and the site does not deploy.

## Who you are writing for

The owner of a small or mid-size business that runs on leads, especially one running paid ads, in the US, UK or another English-speaking market. They are busy and they read on their phone.

## Length and style

- 900 to 1,400 words in the body. **[checked, warning]**
- Plain English. Short paragraphs of 1 to 3 sentences. Short sentences.
- Practical: every post gives the reader steps they can take this week.
- Use `##` and `###` for sections. Never use `#` in the body, because the template adds the H1 from the title. **[checked]**
- Don't use em dashes. Use a comma, a full stop or brackets instead. **[checked]**
- US or UK spelling is fine. Keep it consistent within a post.

## Honesty

- Write it yourself. Never copy or lightly reword text from other sites.
- Don't make up statistics. Any number about the market, buyers or results must link to a real, reputable source (a government body, a regulator, a trade body or a peer-reviewed study). If you can't find a source, describe the point without a number.
- No client names, no client quotes and no promised results ("double your sales", "save 10 hours a week").
- No placeholders: `[CONFIRM`, `TODO` or `XX%`. **[checked]**

## Positioning

- Write about getting from the ad click to the closed deal: answering leads, CRM, automation, follow-up and keeping sales and operations in step.
- Examples from one industry are fine. Keep the advice useful to other businesses that run on leads.
- Never mention "pay after it works", free trials or discounts.

## SEO

- Pick **one** search phrase per post (`content/blog-topics.md` has ideas).
- Put it in the title, the first paragraph and the meta description. Set it as the first item in `keywords` so the build can check it. **[checked, warning]**
- The H1 is the title, so it carries the phrase automatically.
- Add at least 2 internal links to `/pricing`, `/case-studies` or another post (`/blog/<slug>`). **[checked, warning]** Every internal link must point to a page that exists. **[checked]**
- Add 1 to 2 links to authoritative outside sources. **[checked, warning]**
- Keep the title under 60 characters and the meta description between 140 and 160. **[checked, warning]**
- Give every image alt text. **[checked]**

## Ending

- Finish with a short wrap-up. Don't write your own call to action: the template adds the "Want to see where your deals are leaking?" box and the booking button.

## File format

See `content/blog/README.md`. Save the post as `content/blog/YYYY-MM-DD-slug.mdx`. The author is always Sam Adebayo and is added by the template.

## Publishing

1. Write the post following the rules above.
2. Run `node scripts/build-blog.js` and fix any errors or warnings.
3. If the topic came from `content/blog-topics.md`, mark it `[x]`.
4. Commit the post and the generated files (`blog/`, `sitemap.xml`, `index.html`). Vercel also runs the build on every deploy, so a new post file on its own is enough to publish.
