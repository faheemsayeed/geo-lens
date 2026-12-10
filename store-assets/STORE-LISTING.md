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

Built by a technical SEO for SEO practitioners, content teams and developers.

Privacy: everything runs in your browser. GEO Lens reads the current tab only when you click its icon, and fetches only that site's public robots.txt, llms.txt and sitemap files. No accounts, no tracking, no data sent anywhere.

**Screenshots** (1280×800, upload in this order): 01-score.png, 02-action-plan.png, 03-schema.png, 04-crawlers.png
**Small promo tile** (440×280): promo-small-440x280.png
**Marquee promo tile** (1400×560, optional): promo-marquee-1400x560.png
**Store icon** (128×128): store-icon-128.png

## Privacy practices tab

**Single purpose:**
Audits the current web page for visibility in AI search engines and shows a score with recommended fixes.

**Permission justifications:**
- activeTab: Reads the page the user is auditing, only after the user clicks the extension icon. No access to other tabs or to pages the user has not chosen to audit.
- scripting: Injects the extension's own bundled script into the active tab to read headings, text, links, meta tags and structured data for the audit.
- Host permissions: none requested. (The robots.txt, llms.txt and sitemap requests go to the audited site's own origin under the temporary activeTab grant.)

**Remote code:** No, I am not using remote code. All JavaScript is packaged in the extension.

**Data usage:** GEO Lens does not collect or transmit user data. Page content is processed locally in the popup and discarded when it closes. Leave all data-type boxes unticked. If a reviewer asks, the only category that applies is "Website content", read locally and never transmitted.

Tick all three certifications (no selling, no unrelated use, no creditworthiness use).

**Privacy policy URL:** https://faheemsayeed.github.io/geo-lens/privacy.html

**Homepage URL** (Store listing → Additional fields): https://faheemsayeed.github.io/geo-lens/
**Support URL:** https://github.com/faheemsayeed/geo-lens/issues

## Package

Upload `geo-lens-v1.0.0.zip`. It contains only manifest.json, background.js, content.js, icons/, modules/, popup/ and utils/ (no CLAUDE.md, docs, store assets or git files).
