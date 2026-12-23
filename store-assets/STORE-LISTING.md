# Chrome Web Store listing: GEO Lens

## Store listing tab

**Name** (from manifest): GEO Lens — AI Search Visibility Checker

**Summary** (from manifest, 119 of 132 chars):
Check if AI search (ChatGPT, Perplexity, Google AI Overviews) can cite your page. Page-type-aware GEO audit with fixes.

**Category:** Developer Tools
**Language:** English

**Description:**

GEO Lens audits the page you are on for AI search visibility and tells you what to fix first.

It detects the page type (homepage, article, product, service, FAQ, about, contact, category) and scores the page on five dimensions, weighted for that type:

• Crawler access: robots.txt rules for 14 AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended and more), llms.txt, and your XML sitemap, including sitemap indexes
• Schema readiness: JSON-LD and Microdata rated valid, incomplete or invalid for AI citation, not just syntax. Flags schema on the wrong page type, broken @id references and missing rich-result properties
• Content extractability: heading structure, direct-answer openings, word count for the page type, semantic HTML, alt text, internal links
• E-E-A-T signals: authors, dates, organization details, trust pages
• Answer format: FAQs, steps, tables, summaries and definitions

The action plan ranks every fix by estimated impact and explains how to make it. For missing schema it generates a JSON-LD template from the page's own content.

Citation Gap: open an AI answer in ChatGPT, Perplexity, Claude, Gemini, Copilot or Google AI Mode, click the icon, and compare the pages it cites with yours. You get the traits and topics most of them share that your page lacks.

Free: the full page audit, and three Citation Gap comparisons.
Pro (paid, $9 a month or $79 a year): unlimited comparisons, saved runs with what changed, and PDF reports with your logo. Sold by the developer through Gumroad.

Built by a technical SEO for SEO practitioners, content teams and developers.

Privacy: everything runs in your browser. GEO Lens reads the current tab only when you click its icon. An audit fetches only that site's public robots.txt, llms.txt and sitemap files. Citation Gap asks before reading the pages you choose. No tracking. Page content is never sent anywhere; a Pro licence key is checked with Gumroad.

**Screenshots** (1280×800, upload in this order): 01-score.png, 02-action-plan.png, 03-schema.png, 04-crawlers.png
**Small promo tile** (440×280): promo-small-440x280.png
**Marquee promo tile** (1400×560, optional): promo-marquee-1400x560.png
**Store icon** (128×128): store-icon-128.png

## Privacy practices tab

**Single purpose:**
Audits a web page for visibility in AI search engines, on its own or against the pages an AI answer cited, and recommends fixes.

**Permission justifications:**
- activeTab: Reads the page the user is auditing, only after the user clicks the extension icon. No access to other tabs or to pages the user has not chosen to audit.
- scripting: Injects the extension's own bundled script into the active tab to read headings, text, links, meta tags and structured data for the audit.
- storage: Keeps the free comparison count, Pro licence key, saved comparisons and report branding in the user's browser.
- Optional host permissions (https://*/*): Citation Gap compares the user's page with pages an AI answer cited. Those can be on any site, so they cannot be listed in advance. Access is requested only for the sites in one comparison, after the user clicks Compare pages, and removed when it ends. api.gumroad.com is requested when the user activates Pro. The page audit needs none of this.

**Remote code:** No, I am not using remote code. All JavaScript is packaged in the extension.

**Data usage:** Page content is processed locally and never transmitted. From 1.1.0 the Pro licence key is sent to Gumroad for checking, so tick "Authentication information". Tick "Website content" too: it is read locally, and Pro saves findings in the browser.

Tick all three certifications (no selling, no unrelated use, no creditworthiness use).

**Privacy policy URL:** https://faheemsayeed.github.io/geo-lens/privacy.html

**Homepage URL** (Store listing → Additional fields): https://faheemsayeed.github.io/geo-lens/
**Support URL:** https://github.com/faheemsayeed/geo-lens/issues

## Package

Upload `geo-lens-v1.1.0.zip` (the build is named `NOT-FOR-STORE` until pro/config.js is filled in). It contains only manifest.json, background.js, content.js, icons/, modules/, popup/, pro/ and utils/ (no CLAUDE.md, docs, store assets or git files).

## Before releasing 1.1.0

1. Gumroad: create a membership product with monthly and yearly prices and "Generate a unique license key per sale" on. State the refund policy on it.
2. Put its product ID and link in `pro/config.js`. Buy it once as a test and activate the key.
3. Run Citation Gap on a real answer from each engine in `pro/engines.js`.
4. Landing page: update the permissions table and the "What does it cost?" and "paid version?" answers when 1.1.0 is live.
