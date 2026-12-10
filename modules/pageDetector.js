// GEO Lens — Page Detector
// Auto-detect page type using URL patterns, DOM signals, schema, and content analysis.

/**
 * Confidence floor applied when the winning page type was decided by a
 * "strong" URL pattern — one whose keyword unambiguously names the page type
 * regardless of DOM state (e.g. /about-us/ cannot be a blog article).
 * Only /about*, /contact*, and /faq* patterns qualify; service and category
 * patterns are excluded because they can legitimately prefix deeper paths that
 * contain mixed content.
 */
const STRONG_URL_CONFIDENCE_FLOOR = 0.87;

/**
 * Regex that matches a URL path that consists of nothing more than an optional
 * language code or language-region code, with an optional trailing slash.
 *
 * Matches:  /        /en    /de    /fr
 *           /de-ch   /en-us /en-sg /fr-ch  (ISO 639-1 + ISO 3166-1 alpha-2)
 *           /de-CH   /EN-US  (case-insensitive)
 * Does NOT match: /en/blog/post  /english  /enterprise  /en-blog  /de-shop
 *
 * Region is capped at exactly 2 chars to avoid false positives on short slugs
 * like /en-blog or /de-shop.  Script subtags (zh-Hant) are intentionally
 * excluded — they are exceedingly rare in real e-commerce URL structures.
 */
const HOMEPAGE_PATH_RE = /^(\/([a-z]{2}(-[a-z]{2})?)?)?\/?$/i;

/**
 * Returns true when the pathname is a homepage-equivalent path:
 * root (/), bare locale (/en), or locale+region (/de-ch, /en-sg).
 */
function isHomepageEquivalentPath(pathname) {
  const p = (pathname || '').toLowerCase();
  // Explicit index variants
  if (p === '/index' || p === '/index.html' || p === '/index.php') return true;
  // Locale-only path (covers / as well because the lang group is optional)
  return HOMEPAGE_PATH_RE.test(p);
}

/**
 * Detect the type of page being audited.
 * @param {object} pageData - Extracted data from content.js
 * @returns {{ detectedType, confidence, signals, override }}
 */
export function detectPageType(pageData) {
  const { url, pathname, ogType, jsonLdBlocks, headings, semanticElements,
          wordCount, metaDescription, title, answerFormat, eeat } = pageData;

  const signals = [];
  const scores = {
    homepage: 0,
    blog_article: 0,
    product_page: 0,
    service_page: 0,
    faq_page: 0,
    about_page: 0,
    category_listing: 0,
    contact_page: 0,
    generic: 0
  };

  const pathLower = (pathname || '').toLowerCase();
  const titleLower = (title || '').toLowerCase();

  // Pre-compute the homepage-path flag once; used to gate several signals below.
  const homepagePath = isHomepageEquivalentPath(pathLower);

  // Tracks which page type was determined by a strong (unambiguous) URL keyword.
  // Used at the end to enforce the confidence floor.
  let strongUrlType = null;

  // ─── URL Pattern Signals ───────────────────────────────────────────────────
  // Weight: 40 — highest single URL signal, intentionally larger than any
  // single DOM signal so that a clear URL match dominates ambiguous DOM state.

  if (homepagePath) {
    scores.homepage += 40;
    const localeMatch = pathLower.match(/^\/([a-z]{2}(-[a-z]{2})?)\/?$/i);
    if (localeMatch) {
      signals.push(`URL is locale homepage path (${localeMatch[1]})`);
    } else {
      signals.push('URL is root path (homepage)');
    }
  }

  const blogUrlMatch = /\/(blog|posts?|articles?|news|insights?|journal|stories?)\//i.test(pathLower);
  if (blogUrlMatch) {
    scores.blog_article += 30;
    signals.push('URL contains blog/article path pattern');
  }

  // FIX 2 — Broadened product URL patterns.
  // Covers /products/, /product/, /shop/, /item/, /p/<id>, /store/, /goods/,
  // Shopify /collections/<cat>/<product>, and compound variants like /tm7-product/.
  const PRODUCT_URL_RES = [
    /\/products?\//i,               // /product/ or /products/
    /\/shop\//i,                    // /shop/
    /\/store\//i,                   // /store/
    /\/item\//i,                    // /item/
    /\/goods?\//i,                  // /good/ or /goods/
    /\/p\/[a-z0-9-]/i,             // /p/<id> (Amazon-style short URLs)
    /\/collections\/[^/]+\/[^/]+/i, // /collections/<cat>/<product> (Shopify)
    /-product\/?$/i,                // segment ending in -product (e.g. /tm7-product/)
    /\/product-[a-z0-9]/i          // segment starting with product- (legacy schemes)
  ];
  const productUrlMatch = PRODUCT_URL_RES.some(re => re.test(pathLower));
  if (productUrlMatch) {
    scores.product_page += 35;
    signals.push('URL contains product/shop path pattern');
  }

  // FAQ, About, Contact — strong URL signals (+50, not +35).
  // These keywords are semantically unambiguous: a page at /faq/ is a FAQ page,
  // /about-us/ is an about page, /contact/ is a contact page — regardless of
  // how many <article> tags or how many words the DOM contains.
  // The extra weight ensures they win over DOM heuristics, and strongUrlType
  // is set so the confidence floor is applied at the end.

  if (/\/(faq|faqs|frequently-asked|questions?)\b/i.test(pathLower)) {
    scores.faq_page += 50;
    strongUrlType = 'faq_page';
    signals.push('URL contains FAQ path pattern (strong signal)');
  }

  // FIX 6 — Expanded about/team URL patterns.
  // Adds team, leadership, founders, and compound team-page slugs.
  if (/\/(about(-us)?|our-story|our-team|meet-our-team|meet-the-team|team|company|who-we-are|leadership|founders?)\b/i.test(pathLower)) {
    scores.about_page += 50;
    strongUrlType = 'about_page';
    signals.push('URL contains about/team path pattern (strong signal)');
  }

  if (/\/(contact|contact-us|get-in-touch|reach-us)\b/i.test(pathLower)) {
    scores.contact_page += 50;
    strongUrlType = 'contact_page';
    signals.push('URL contains contact path pattern (strong signal)');
  }

  // FIX 5 — Expanded service/SaaS landing URL patterns.
  // Adds SaaS-specific paths (features, pricing, platform, how-it-works,
  // capabilities, use-cases) and consulting/legal patterns (practice-areas).
  // (?:\/|$) as boundary ensures we don't match mid-slug (e.g. /features-blog/).
  const SERVICE_URL_RES = [
    /\/(services?|solutions?|offerings?|what-we-do)/i,  // existing
    /\/features?(?:\/|$)/i,          // SaaS feature pages: /features, /feature/X
    /\/pricing(?:\/|$)/i,            // pricing pages
    /\/platform(?:\/|$)/i,           // platform overview
    /\/how-it-works(?:\/|$)/i,       // how-it-works pages
    /\/capabilities?(?:\/|$)/i,      // capabilities pages
    /\/use-cases?(?:\/|$)/i,         // use case pages
    /\/practice-areas?(?:\/|$)/i     // legal/consulting practice areas
  ];
  if (SERVICE_URL_RES.some(re => re.test(pathLower))) {
    scores.service_page += 30;
    signals.push('URL contains service/SaaS page pattern');
  }

  // Support pages: /support segment, or last path segment ending in -support.
  // Handles patterns like /support/, /after-sales-support, /tech-support.
  const lastPathSegment = pathLower.split('/').filter(Boolean).pop() || '';
  if (/\/support(?:\/|$)/i.test(pathLower) || lastPathSegment.endsWith('support')) {
    scores.service_page += 25;
    signals.push('URL indicates support/help page');
  }

  if (/\/(category|categories|tag|tags|archive|collections?\/[^/]+$)/i.test(pathLower)) {
    scores.category_listing += 30;
    signals.push('URL contains category/archive path pattern');
  }
  // Commerce taxonomy patterns: gender segments, shop/browse paths, merchandising buckets.
  // Catches Nike-style /men, /women, ASOS-style /c/<cat>, /browse/, /sale/, /clearance/, /new-arrivals/.
  if (/\/(men|women|kids|boys|girls|c|shop|browse|all|new(-arrivals)?|sale|clearance|outlet)(\/|$)/i.test(pathLower)) {
    scores.category_listing += 25;
    signals.push('URL contains commerce taxonomy pattern');
  }

  // ─── OpenGraph Type Signals ────────────────────────────────────────────────

  // FIX 1 — Reduced og:type=article weight.
  // Many CMS platforms (WordPress, Squarespace, Shopify content pages) set
  // og:type=article as a site-wide default, making it an unreliable solo signal.
  // Reduced from +25 to +15. Further damped to +5 when a strong URL pattern has
  // already fired for a competing type — the site owner's explicit URL slug is a
  // more reliable intent signal than a template-set meta tag.
  if (ogType === 'article') {
    const articleOgWeight = strongUrlType ? 5 : 15;
    scores.blog_article += articleOgWeight;
    signals.push(strongUrlType
      ? `og:type = article (+5, damped — ${strongUrlType} URL takes precedence)`
      : 'og:type = article (+15)');
  }
  if (ogType === 'product') {
    scores.product_page += 25;
    signals.push('og:type = product');
  }
  if (ogType === 'website') {
    scores.homepage += 10;
    signals.push('og:type = website');
  }

  // ─── JSON-LD Schema Signals ────────────────────────────────────────────────

  const schemaTypes = getAllSchemaTypes(jsonLdBlocks || []);

  // Local business schema off the homepage = a location / local service page.
  const LOCAL_TYPES = ['LocalBusiness', 'Plumber', 'HVACBusiness', 'Electrician', 'RoofingContractor', 'Locksmith',
    'GeneralContractor', 'HousePainter', 'MovingCompany', 'HomeAndConstructionBusiness', 'Dentist', 'Physician',
    'MedicalClinic', 'MedicalBusiness', 'Attorney', 'LegalService', 'ProfessionalService', 'AutoRepair',
    'BeautySalon', 'HairSalon', 'DaySpa', 'VeterinaryCare', 'AccountingService', 'InsuranceAgency', 'RealEstateAgent',
    'EmergencyService', 'ChildCare', 'Optician'];
  const hasLocalSchema = schemaTypes.some(t => LOCAL_TYPES.includes(t));
  const locationUrlMatch = /\/([a-z]+-)?(locations?|service-areas?|areas-we-serve|areas-served|offices?|clinics?)\/[^/]+/i.test(pathLower);
  // CMS plugins (Yoast, Rank Math) emit Article + og:type=article on every page.
  // On a local service/location page that is boilerplate, not a blog signal.
  const localServiceContext = !homepagePath && !blogUrlMatch && hasLocalSchema &&
    (schemaTypes.includes('Service') || locationUrlMatch);

  const articleTypes = ['Article', 'BlogPosting', 'NewsArticle', 'TechArticle', 'ScholarlyArticle',
    'AnalysisNewsArticle', 'AskPublicNewsArticle', 'BackgroundNewsArticle', 'OpinionNewsArticle',
    'ReportageNewsArticle', 'ReviewNewsArticle', 'LiveBlogPosting', 'Report', 'SatiricalArticle'];
  if (schemaTypes.some(t => articleTypes.includes(t))) {
    if (localServiceContext) {
      // og:type=article already added 15; the schema adds nothing more here.
      scores.blog_article += ogType === 'article' && !strongUrlType ? 0 : 10;
      signals.push('Article schema on a local service page (CMS default, damped)');
    } else {
      scores.blog_article += 30;
      signals.push('Article/BlogPosting schema detected');
    }
  }


  if (schemaTypes.includes('Product')) {
    // Service businesses often wrap review stars in a Product node. Without a
    // product URL or og:type=product, that is not a commerce signal.
    if (hasLocalSchema && !productUrlMatch && ogType !== 'product') {
      scores.product_page += 10;
      signals.push('Product schema next to LocalBusiness (likely review markup, +10)');
    } else {
      scores.product_page += 35;
      signals.push('Product schema detected');
    }
  }

  if (schemaTypes.includes('ProductGroup')) {
    scores.product_page += 35;
    signals.push('ProductGroup schema detected');
  }

  // FIX 3 — FAQPage and QAPage schema are "strong" FAQ signals that also
  // unlock the full weak-signal contribution in the FAQ consolidation section below.
  // FAQPage schema on a long page with no FAQ URL/title is almost always an
  // FAQ *section* on a landing, product or service page (e.g. a pricing or
  // feature page ending in "Frequently asked questions"). Count it as a weak
  // signal there so it cannot dominate classification on its own.
  let hasStrongFaqSchema = false;
  let faqSectionOnly = false;
  if (schemaTypes.includes('FAQPage')) {
    const faqUrlOrTitle = /\/(faq|faqs|frequently-asked|questions?)\b/i.test(pathLower) ||
      /\b(faq|frequently asked questions?)\b/i.test(titleLower);
    if (faqUrlOrTitle || (wordCount || 0) <= 1200) {
      scores.faq_page += 30;
      hasStrongFaqSchema = true;
      signals.push('FAQPage schema detected');
    } else {
      scores.faq_page += 12;
      faqSectionOnly = true;
      signals.push('FAQPage schema on a long page (treated as an FAQ section)');
    }
  }
  if (schemaTypes.includes('QAPage')) {
    scores.faq_page += 25;
    hasStrongFaqSchema = true;
    signals.push('QAPage schema detected');
  }

  if (!homepagePath && hasLocalSchema) {
    scores.service_page += 35;
    signals.push('LocalBusiness schema detected (local service / location page)');
  }
  if (locationUrlMatch) {
    scores.service_page += 20;
    signals.push('URL contains location / service-area pattern');
  } else if (/\/([a-z]+-)?(locations?|service-areas?|areas-we-serve|store-locator|find-a-[a-z-]+|offices)\/?$/i.test(pathLower)) {
    scores.category_listing += 30;
    signals.push('URL is a location finder / index');
  }

  if (schemaTypes.includes('Service')) {
    scores.service_page += 25;
    signals.push('Service schema detected');
  }

  // Org/WebSite schema now fires on *any* homepage-equivalent path, not just '/'.
  if (schemaTypes.some(t => ['Organization', 'WebSite'].includes(t)) && homepagePath) {
    scores.homepage += 20;
    signals.push('Organization/WebSite schema on homepage-equivalent path');
  }

  if (schemaTypes.includes('HowTo')) {
    scores.blog_article += 15;
    signals.push('HowTo schema detected');
  }

  if (schemaTypes.includes('ItemList') || schemaTypes.includes('CollectionPage')) {
    scores.category_listing += 25;
    signals.push('ItemList/CollectionPage schema detected');
  }

  // ─── DOM Structure Signals ─────────────────────────────────────────────────
  //
  // <article> count disambiguation:
  //   • 1 article AND not a homepage path  → likely a single blog post (+20)
  //   • 2 articles AND not a homepage path → weak blog/listing signal (+8)
  //   • 3+ articles                        → listing page or homepage with
  //                                          article cards; penalise blog_article
  //                                          and boost category_listing/homepage
  //
  // Rationale: multilingual homepages (and many e-commerce homepages) use
  // multiple <article> cards for featured posts/products. A single <article>
  // wrapping the whole body is the canonical blog-post pattern.

  if (semanticElements) {
    const articleCount = semanticElements.article || 0;

    // Product pages (especially multi-SKU PDPs) commonly render review carousels,
    // "You may also like" rails, and comparison tables using <article> elements.
    // Without this gate, 3+ <article> tags incorrectly boost category_listing/homepage
    // over an otherwise strong product_page signal.
    const hasStrongProductSignal = scores.product_page > 0 ||
      schemaTypes.includes('ProductGroup');

    if (articleCount >= 3) {
      if (!hasStrongProductSignal) {
        // Multiple article cards → listing or homepage pattern
        scores.category_listing += 15;
        if (homepagePath) scores.homepage += 10;
        signals.push(`${articleCount} <article> elements detected (listing/homepage pattern)`);
      }
      // else: article tags on a product page are review/recommendation carousels — silent
    } else if (articleCount === 2 && !homepagePath && !hasStrongProductSignal) {
      // Ambiguous: slight blog lean but not strong
      scores.blog_article += 8;
      signals.push('2 <article> elements (weak blog signal)');
    } else if (articleCount === 1 && !homepagePath && !hasStrongProductSignal) {
      // Classic single-article page (themes wrap local service pages in <article> too)
      scores.blog_article += localServiceContext ? 5 : 20;
      signals.push('<article> element present (single — blog article pattern)');
    }
    // articleCount === 1 on a homepagePath → no blog signal; the URL already won

    // Figure density as product-grid indicator. Gated to non-homepage paths
    // so figure-heavy homepages (e.g. agency sites with case studies) don't misclassify.
    // hasStrongProductSignal guard prevents PDPs with image carousels / recommended
    // product rails from accumulating category_listing score.
    const figureCount = semanticElements?.figure || 0;
    if (figureCount >= 10 && !homepagePath && !hasStrongProductSignal) {
      scores.category_listing += 10;
      signals.push(`Figure density: ${figureCount} <figure> element(s) (product grid pattern)`);
    }

    // FAQ weak signals (<details> elements and question-style headings) are now
    // handled in the consolidated FAQ section below, with strong-signal gating.
  }

  // ─── Headline-list signal ──────────────────────────────────────────────────
  // News section fronts, blog indexes and category pages are lists of linked
  // headlines. Many linked H2–H4s (and no Article schema) means a listing,
  // even when the page wraps everything in a single <article> element.
  const subHeadings = (headings || []).filter(h => h.level >= 2 && h.level <= 4);
  const linkedHeadings = subHeadings.filter(h => h.linked).length;
  const hasArticleSchema = schemaTypes.some(t => articleTypes.includes(t));
  if (!homepagePath && !hasArticleSchema && linkedHeadings >= 8 &&
      linkedHeadings / Math.max(subHeadings.length, 1) >= 0.4) {
    scores.category_listing += 40;
    signals.push(`${linkedHeadings} of ${subHeadings.length} subheadings are links (headline list pattern)`);
  }

  // ─── Content Signals ───────────────────────────────────────────────────────

  // Only apply article-length word-count bonus when NOT on a homepage-equivalent path
  if (wordCount > 800 && !homepagePath && (headings || []).filter(h => h.level === 1).length === 1) {
    scores.blog_article += 15;
    signals.push(`Word count: ${wordCount} (article-length content with single H1)`);
  }

  // Homepage word-count signal now covers locale paths too
  if (wordCount < 300 && homepagePath) {
    scores.homepage += 15;
    signals.push('Short word count on homepage-equivalent path (typical homepage)');
  }

  // Contact page: has email/phone form patterns
  if (pageData.eeat && pageData.eeat.siteLinks) {
    // If current page IS the about page
    if (/\/(about|team|company)/i.test(pathLower) && wordCount > 100) {
      scores.about_page += 20;
    }
  }

  // ─── Title / Meta Signals ──────────────────────────────────────────────────

  // Title FAQ keyword is handled in the FAQ consolidation section below.

  if (/\b(about us|our story|who we are)\b/i.test(titleLower)) {
    scores.about_page += 20;
    signals.push('Title contains "about" keywords');
  }

  if (/\b(contact|get in touch|reach us)\b/i.test(titleLower)) {
    scores.contact_page += 20;
    signals.push('Title contains contact keywords');
  }

  // ─── Schema-less local service signals ────────────────────────────────────
  // Most small service businesses ship no LocalBusiness/Service schema. A page
  // whose title or H1 names a service, with a click-to-call phone on the page,
  // is a service page, not an FAQ page because of an FAQ section at the bottom.
  const SERVICE_WORDS = /\b(repairs?|installations?|install|replacements?|maintenance|tune-?ups?|cleaning|removal|inspections?|services?|emergency|treatments?|implants?|whitening|braces|lawyers?|attorneys?|plumbers?|plumbing|electricians?|roofers?|roofing|contractors?|hvac|heating|cooling|dentists?|dentistry|orthodontics?|pest control|landscaping|movers?|locksmiths?)\b/i;
  const h1Text = ((headings || []).find(h => h.level === 1) || {}).text || '';
  const telCount = (pageData.telLinks || []).length;
  const phoneInTitle = /\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/.test(title || '');
  const articleLikeTitle = /^(how|what|why|when|where|which|who|can|do|does|is|are|should|\d+\s)/i.test((h1Text || title || '').trim()) || /\?/.test(h1Text);
  if (!homepagePath && !blogUrlMatch && !productUrlMatch && ogType !== 'product' && !articleLikeTitle && !strongUrlType &&
      (telCount > 0 || phoneInTitle) && (SERVICE_WORDS.test(titleLower) || SERVICE_WORDS.test(h1Text))) {
    scores.service_page += 25;
    signals.push('Service named in title/H1 with a click-to-call phone');
    const lastSeg = pathLower.replace(/\/+$/, '').split('/').pop() || '';
    if (SERVICE_WORDS.test(lastSeg.replace(/-/g, ' '))) {
      scores.service_page += 15;
      signals.push('URL slug names a service');
    }
  }

  // ─── FAQ Signal Consolidation ──────────────────────────────────────────────
  //
  // Strong signals (FAQPage/QAPage schema, /faq* URL) add their points above.
  // Weak signals — <details> accordion elements and question-style headings —
  // need strong-signal corroboration for a high-confidence faq_page result.
  //
  // Title FAQ keyword is a medium signal that contributes directly without cap.
  //
  // FIX 3 + FIX 4 implementation:
  //   • Without any strong signal: weak contributions capped at 25.
  //   • On root/locale paths (news homepages): ?-headlines are journalism hooks,
  //     not FAQ signals. Aggressively dampen weak contribution to ≤10.

  if (/\b(faq|frequently asked questions?)\b/i.test(titleLower)) {
    scores.faq_page += 20;
    signals.push('Title contains FAQ keywords');
  }

  const strongFaqFired = (strongUrlType === 'faq_page') || hasStrongFaqSchema;
  const detailsCount    = semanticElements?.details || 0;
  const faqHeadingCount = answerFormat?.faqHeadingsCount || 0;

  let weakFaqScore = 0;

  // Question headings are the authoritative FAQ signal.
  if (faqHeadingCount >= 5) weakFaqScore += 20;
  else if (faqHeadingCount >= 2) weakFaqScore += 10;

  // <details> reinforces an already-confirmed FAQ signal, but never fires alone.
  // This prevents e-commerce filter/accordion UIs from misclassifying as FAQ.
  if (faqHeadingCount >= 1 && detailsCount >= 3) weakFaqScore += 10;

  if (weakFaqScore > 0) {
    signals.push(`FAQ signals: ${faqHeadingCount} question heading(s), ${detailsCount} <details> element(s)`);
  }

  if (homepagePath && !strongFaqFired) {
    weakFaqScore = Math.min(weakFaqScore, 10);
  }

  // An FAQ section on a long landing/product page: its question headings and
  // accordions are already explained by the section, so cap their weight.
  if (faqSectionOnly && !strongFaqFired) {
    weakFaqScore = Math.min(weakFaqScore, 10);
  }

  scores.faq_page += strongFaqFired ? weakFaqScore : Math.min(weakFaqScore, 25);

  // ─── Determine Winner ──────────────────────────────────────────────────────

  // If no strong signal detected, fall back to generic
  scores.generic = 5;

  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [topType, topScore] = sorted[0];
  const [, secondScore] = sorted[1] || ['', 0];

  // Confidence: how clearly this type wins over the second
  const gap = topScore - secondScore;
  let confidence;
  if (topScore === 0) {
    confidence = 0.3;
  } else {
    confidence = Math.min(0.99, 0.4 + (gap / topScore) * 0.6);
    if (topScore < 20) confidence = Math.min(confidence, 0.5);
  }

  // For strong URL patterns, the URL keyword is more reliable evidence than
  // any combination of DOM signals.  If the winner matches the strong-URL type,
  // enforce a confidence floor so the UI doesn't show misleading low confidence
  // (e.g. "56%" for an unambiguous /about-us/ path).
  if (strongUrlType && topType === strongUrlType) {
    confidence = Math.max(confidence, STRONG_URL_CONFIDENCE_FLOOR);
  }

  return {
    detectedType: topType,
    confidence: Math.round(confidence * 100) / 100,
    signals: signals.slice(0, 8),
    scores, // expose all scores for debugging
    runnerUp: sorted[1] && sorted[1][1] > 0
      ? { type: sorted[1][0], score: sorted[1][1] }
      : null,
    override: null
  };
}

/**
 * Flatten all @type values from JSON-LD blocks (handles @graph, arrays, nested).
 */
function getAllSchemaTypes(jsonLdBlocks) {
  const types = [];

  function extract(obj) {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach(extract);
      return;
    }
    if (obj['@type']) {
      const t = obj['@type'];
      if (Array.isArray(t)) types.push(...t);
      else types.push(t);
    }
    if (obj['@graph']) extract(obj['@graph']);
    Object.values(obj).forEach(val => {
      if (val && typeof val === 'object') extract(val);
    });
  }

  jsonLdBlocks.forEach(extract);
  return [...new Set(types)];
}
