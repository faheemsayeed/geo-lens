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

## Design

- Vanilla JS, no build step, no dependencies, ~350 KB.
- Client-side only: no servers, analytics or remote code. Permissions are `activeTab` and `scripting` only.
- `content.js` extracts a serializable snapshot of the DOM; `modules/` are pure functions over that snapshot, so each analyzer can be tested in isolation.
- `background.js` fetches robots.txt / llms.txt / sitemaps with timeouts and byte caps, follows sitemap indexes, and treats HTML soft-404s as missing.

```
background.js        service worker: site file fetches + sitemap discovery
content.js           DOM extraction (injected on click)
popup/               UI and audit orchestration
modules/             pageDetector, crawlerChecker, schemaAnalyzer, contentScorer,
                     eeatAnalyzer, answerFormatChecker, scoreEngine, actionPlan, llmstxtParser
utils/               constants (crawler list, weights, schema maps), helpers, schema templates
```

## Install

[GEO Lens on the Chrome Web Store](https://chromewebstore.google.com/detail/daknidkkpjfmodekbopoheboobgihelj)

## Install for development

1. `chrome://extensions` → enable Developer mode
2. Load unpacked → select this folder
3. Open any web page and click the GEO Lens icon

## Privacy

See the [privacy policy](https://faheemsayeed.github.io/geo-lens/privacy.html). Nothing leaves the browser.

## Release

`scripts/package.sh` builds `geo-lens-v<version>.zip` (runtime files only) for the Chrome Web Store. CI runs a syntax check, validates manifest limits, and uploads the zip as a build artifact on every push.

## License

[MIT](LICENSE). The license covers the code; the GEO Lens name and icon are not licensed for use by forks.
