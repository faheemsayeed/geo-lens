# GEO Lens — Project Instructions for Claude

Claude Code, read this file at the start of every session.

## About

GEO Lens is a Chrome extension (Manifest V3) that audits webpages for AI search 
engine visibility (ChatGPT, Perplexity, Gemini, Google AI Overviews). Vanilla JS, 
client-side only, no backend in v1.

## Tech stack

- Manifest V3 Chrome extension
- Vanilla JavaScript (no framework)
- No external runtime dependencies
- Client-side only — no backend API calls
- Single HTML popup UI at 480px width
- Service worker for cross-origin fetches (background.js)
- Content script for DOM extraction (content.js, __geoLens_ namespace)

## Folder structure
geo-lens/
├── manifest.json          MV3 config, minimal permissions
├── background.js          Service worker — cross-origin fetches
├── content.js             DOM extraction
├── popup/
│   ├── popup.html, popup.js, popup.css
├── modules/               Analyzer modules
│   ├── pageDetector.js, crawlerChecker.js, schemaAnalyzer.js,
│   ├── contentScorer.js, eeatAnalyzer.js, answerFormatChecker.js,
│   ├── scoreEngine.js, actionPlan.js, llmstxtParser.js
├── pro/                   Citation Gap + Pro licence (own LICENSE, not MIT)
│   ├── config.js (Gumroad IDs, price), engines.js, answerSources.js (injected),
│   ├── pageTraits.js, gapAnalysis.js, text.js, license.js, gap.html/js/css
├── tests/                 node --test tests/*.test.mjs
├── utils/                 Shared helpers
│   ├── domHelpers.js, fetchHelpers.js, schemaTemplates.js, constants.js
├── icons/                 16, 48, 128 px
└── CLAUDE.md              This file

## Development workflow rules

### Two-fail rule
If the same fix has failed across two Claude Code prompts, stop patching. Run a 
read-only diagnostic prompt first: show current code for affected functions, grep 
for related strings, trace data flow. Only patch after seeing actual code paths.

Examples where this saved hours: the sameAs cross-domain check (fixed in one shot 
after diagnostic, following three failed attempts); the scope field bug (one-line 
fix after diagnostic showed field-pick map); the first-person check (diagnosis 
revealed rec-layer gating was insufficient).

### Check gating pattern (belt-and-suspenders)
Every check governed by CHECK_APPLICABILITY must be gated at TWO layers:

1. The check function itself must early-return when inapplicable, so it doesn't 
   contribute issues to the result object or affect the dimension score.
2. The rec generator should also consult CHECK_APPLICABILITY as a safety net.

Gating only at the rec layer leaves issues accumulating in results with no 
user-visible rec — making JSON exports and score explanations misleading. Gating 
only at the check layer works but is brittle if future rec generators read from 
different sources.

Reference: the first-person check fix (Fix A, April 2026) initially gated only at 
the rec layer, causing issues to be recorded but recs to be suppressed.

### Prefer spread operators over explicit field-pick maps
When re-mapping objects for export, serialization, or transformation, use spread 
syntax `{...obj}` instead of explicit field lists. Explicit picks silently drop 
future fields.

Reference: the scope field bug (April 2026) took three rounds to diagnose because 
an 11-field explicit pick map in buildAuditExport was silently stripping `scope` 
and `siteResource` from the JSON export.

### Enumerate update locations explicitly
When a fix requires updates to multiple locations that all have to match (whitelists, 
configs, rec generators for the same rec title), explicitly list each location in 
the prompt with a per-location acceptance test. "Update all three" is too loose; 
"location 1 must show X, location 2 must show Y" forces verification of each.

### Invariant checks over trust
When extending a system, ask for an invariant check that fires if the extension is 
incomplete. Example: the defensive console.warn for unmapped issue types in 
actionPlan.js catches silent gaps between detection and rec generation.

### Schema rec generators must declare pageTypes
Every "Add missing/recommended [X] schema" rec must have a pageTypes filter set
to the page types where that schema is actually appropriate. Schema recommendations
that aren't gated to relevant page types produce false positives on unrelated pages.

When adding a new schema recommendation generator:
1. Set pageTypes to the explicit list of types where the schema makes sense
   (never default to ['all'] for schema-specific recs).
2. If the schema rec is driven by content signals (e.g. FAQ headings detected),
   also gate the source — the schemaAnalyzer detectMissingSchemas block — to the
   same page type allowlist, not just the rec layer.

Reference: FAQPage recs fired on BBC homepage (news ?-headlines counted as FAQ
headings) and Bernina support page (service_page had FAQPage in recommended list)
before being gated to ['faq_page'] only (April 2026).

### Verify scoring arithmetic explicitly before declaring done
When patching scoring logic, weight maps, or threshold rules, walk through each 
acceptance test's math using the NEW values before finishing. Don't just confirm 
"code looks right" — confirm the end behavior produces the expected classifications 
or scores. Concretely: write out the signal contributions for each test case, sum 
them, and check the winner and confidence against the spec thresholds.

This applies to: pageDetector.js score maps, EEAT_WEIGHTS, WORD_COUNT_BENCHMARKS, 
scoreEngine.js dimension weights, and any CHECK_APPLICABILITY change that affects 
which checks fire on a given page type.

Reference: the page detector rebalance (April 2026) — an explicit walk-through 
caught that the BBC homepage fix required a root-path dampen cap of ≤10 (not just 
the weak-signal cap at 25) because faq_page at 25 still beat homepage at 50 after 
the first version of the fix.

### E-E-A-T rec aggregation
Individual E-E-A-T sub-checks (author, dates, organization, trust, experience) don't 
surface as individual recs when 3+ issues exist — they aggregate into "Improve 
E-E-A-T signals (N issues found)". When validating whether a specific E-E-A-T 
check is firing, inspect `d.eeat.<dimension>.issues` at the source level, not just 
`d.actionPlan`.

## Model selection

### Sonnet 4.6 (default)
- Executing specs you or the user designed
- Targeted bug fixes with clear reproduction
- UI/CSS iteration, popup tweaks, styling
- Writing copy, docs, marketing content
- Test fixtures and regression tests

### Opus 4.7 (escalate when)
- Initial architecture where design space is open
- Sonnet has failed twice WITH good context (diagnostic done, targeted prompt)
- Security/compliance review before Web Store submission
- Pro-tier backend scaffolding
- Cross-cutting refactors touching 10+ files with subtle invariants

Note: most "Sonnet failures" are actually bad-context failures (prompt pointed at 
wrong file). Diagnose before escalating.

## Page types and applicability

Currently recognized page types: homepage, blog_article, product_page, 
category_listing, about_page, contact_page, service_page, faq_page. All check 
gating decisions in CHECK_APPLICABILITY use these exact strings.

### Not yet first-class page types (v1.1 candidates)
- news_article — currently detected via NewsArticle schema presence inside 
  blog_article, but should eventually be its own type with its own 
  CHECK_APPLICABILITY profile
- checkout, pricing, comparison, documentation — all currently fall back to 
  generic handling

## Scope-based recs

Recs have a `scope` field: 'page' (default) or 'site'. Site-scoped recs represent 
fixes that apply to the whole domain (llms.txt, robots.txt, sitemap.xml, 
Organization schema template). The UI renders a "🌐 Site-wide" chip on these recs.

If a new crawler or site-wide schema rec is added, set `scope: 'site'` on the 
generator. Spread-operator pattern in exports will automatically propagate new 
fields.

## Known v1.1 post-launch enhancements

- news_article as first-class page type (NewsArticle schema + URL /news/ signals)
- Commerce homepage detection via internal link structure (/products/, /cart, 
  /checkout) for firing commerce E-E-A-T checks on homepages
- Content depth calibration per page type (news briefs legitimately 400-800 words)
- "No Contact page link" detector improvement (currently misses footer links, 
  "talk to us", "get in touch")

## Pro tier rules

- The single-page audit stays free. Never move an existing free check behind Pro.
- Citation Gap states evidence, not promises: every trait in TRAITS (pro/gapAnalysis.js)
  carries a figure from the cited study. Do not add a trait without one.
- Site access stays optional and per comparison. A required host permission would
  disable the extension for existing users until they accept a new warning.

## Out of scope for v1

- Schema auto-generation (Pro tier)
- Multi-page batch audits (Pro tier)
- Cloud sync / sharing links (Pro tier)
- HTML client-shareable report (Pro tier)
