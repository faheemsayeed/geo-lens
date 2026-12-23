# GEO Lens

Chrome extension (Manifest V3) that audits a web page for AI search visibility: whether ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews can crawl, understand and cite it.

![GEO Lens score view](store-assets/01-score.png)

## What it checks

GEO Lens detects the page type (homepage, blog article, product, service, FAQ, about, contact, category/listing) and scores five dimensions with weights tuned per type:

| Dimension | What it looks at |
|---|---|
| Crawler access | robots.txt rules for 14 AI crawlers, meta robots / `noai`, llms.txt (parsed), XML sitemap discovery incl. sitemap indexes and `.gz` children |
| Schema readiness | JSON-LD + Microdata, three-tier status (rich-ready / incomplete / invalid), page-type appropriateness, `@id` graph integrity, data plausibility |
| Content extractability | heading hierarchy, direct-answer opening, word count vs. page-type benchmark, semantic HTML, alt text, internal links |
| E-E-A-T | author, dates, organization, trust pages |
| Answer format | FAQ, how-to steps, tables, summaries, definitions |

Output: a 0–100 GEO score and grade, a prioritized action plan with estimated point impact, JSON-LD templates for missing schema, and a full JSON export.

## Citation Gap and Pro

Click the icon on a ChatGPT, Perplexity, Claude, Gemini, Copilot or Google AI Mode answer and GEO Lens lists the pages it links to. Citation Gap then fetches the HTML of those pages and of yours, and reports the traits and topics most of them share that your page lacks. Gaps are ordered by the odds in a [published citation study](https://tjrobertson.com/ai-citation-study/); they are associations, not guarantees.

The page audit is free. Citation Gap includes three free comparisons. Pro adds unlimited comparisons, saved runs with what changed since last time, and branded PDF reports.

## Design

- Vanilla JS, no build step, no dependencies, ~350 KB.
- Client-side only: no developer servers, analytics or remote code. Permissions are `activeTab`, `scripting` and `storage`; site access for Citation Gap is optional, asked for per comparison and given back afterwards.
- `content.js` extracts a serializable snapshot of the DOM; `modules/` are pure functions over that snapshot, so each analyzer can be tested in isolation.
- `background.js` fetches robots.txt / llms.txt / sitemaps with timeouts and byte caps, follows sitemap indexes, and treats HTML soft-404s as missing.

```
background.js        service worker: site file fetches + sitemap discovery
content.js           DOM extraction (injected on click)
popup/               UI and audit orchestration
modules/             pageDetector, crawlerChecker, schemaAnalyzer, contentScorer,
                     eeatAnalyzer, answerFormatChecker, scoreEngine, actionPlan, llmstxtParser
pro/                 Citation Gap page, trait reader, gap analysis, licence check
tests/               node --test tests/*.test.mjs
utils/               constants (crawler list, weights, schema maps), helpers, schema templates
```

## Install

[GEO Lens on the Chrome Web Store](https://chromewebstore.google.com/detail/daknidkkpjfmodekbopoheboobgihelj)

## Install for development

1. `chrome://extensions` → enable Developer mode
2. Load unpacked → select this folder
3. Open any web page and click the GEO Lens icon

## Privacy

See the [privacy policy](https://faheemsayeed.github.io/geo-lens/privacy.html). Page content never leaves the browser. Pro sends its licence key to Gumroad.

## Release

`scripts/package.sh` builds `geo-lens-v<version>.zip` (runtime files only) for the Chrome Web Store. Until `pro/config.js` holds the Gumroad product ID and checkout link, the zip is named `NOT-FOR-STORE`. CI runs a syntax check, validates manifest limits, and uploads the zip as a build artifact on every push.

## License

[MIT](LICENSE) for everything except `pro/`, which is source-available under [its own licence](pro/LICENSE). The licences cover the code; the GEO Lens name and icon are not licensed for use by forks.
