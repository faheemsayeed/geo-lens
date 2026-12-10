// GEO Lens — E-E-A-T Analyzer
// Detect Experience, Expertise, Authoritativeness, and Trustworthiness signals.
// Scoring is page-type-aware: article signals (byline, dates, citations) are
// skipped as N/A on product/category/homepage pages, and commerce-specific
// checks (brand schema, aggregate rating, return policy, trust badges) are
// only evaluated where they are meaningful.

import { hasSchemaOfType } from './schemaAnalyzer.js';

// ─── Page-type weight maps ────────────────────────────────────────────────────
// Weights must sum to 1.0 for each type.
// N/A dimensions are given a weight of 0 and a neutral score of 50 so they
// neither inflate nor deflate the overall score.

const EEAT_WEIGHTS = {
  // Default: general informational pages
  default: { author: 0.25, dates: 0.20, organization: 0.20, trust: 0.20, experience: 0.15 },

  blog_article: { author: 0.28, dates: 0.22, organization: 0.18, trust: 0.18, experience: 0.14 },

  // Product pages: commerce trust signals dominate; byline/dates irrelevant
  product_page: { author: 0, dates: 0, organization: 0.30, trust: 0.40, experience: 0.30 },

  // Category/listing pages: org identity and trust; no author/dates
  category_listing: { author: 0, dates: 0, organization: 0.40, trust: 0.35, experience: 0.25 },

  // Homepage: org and trust; no author/dates; experience signals for brand credibility
  homepage: { author: 0, dates: 0, organization: 0.40, trust: 0.35, experience: 0.25 },

  // Service page: some experience context useful; no byline/dates
  service_page: { author: 0, dates: 0, organization: 0.35, trust: 0.40, experience: 0.25 },

  // About page: author/org are very relevant; dates less so
  about_page: { author: 0.20, dates: 0.10, organization: 0.35, trust: 0.25, experience: 0.10 },

  // Contact page: org and trust are what matters
  contact_page: { author: 0, dates: 0, organization: 0.50, trust: 0.50, experience: 0 },

  // FAQ page: trust and org most relevant; some author/experience context helps
  faq_page: { author: 0.10, dates: 0.10, organization: 0.35, trust: 0.30, experience: 0.15 }
};

// Page types where byline/author is a meaningful signal
const AUTHOR_APPLICABLE = new Set(['blog_article', 'about_page', 'faq_page']);
// Page types where datePublished/dateModified matter
const DATES_APPLICABLE = new Set(['blog_article', 'faq_page', 'about_page']);

// Commerce context: only product and category pages get commerce-specific checks.
// Homepages and service pages look indistinguishable from SaaS homepages/service
// pages when only schema and copy are available — false positives hurt trust more
// than missed recs, so they are excluded as an acceptable v1 trade-off.
function hasCommerceContext(pageType) {
  return pageType === 'product_page' || pageType === 'category_listing';
}

// News pages: professional news content should not be penalised for lacking
// first-person experience language or an opening definition sentence.
function isNewsPage(schemaBlocks) {
  return (schemaBlocks || []).some(b =>
    b.type === 'NewsArticle' || b.type === 'NewsMediaOrganization'
  );
}

/**
 * Analyze E-E-A-T signals on the page.
 * @param {object} pageData - From content.js
 * @param {object} schemaResults - From schemaAnalyzer.js
 * @param {string} [pageType] - Detected/overridden page type
 * @returns {object} E-E-A-T analysis results
 */
export function analyzeEEAT(pageData, schemaResults, pageType) {
  const eeat = pageData.eeat || {};
  const pt = pageType || 'generic';

  const authorResult    = AUTHOR_APPLICABLE.has(pt)
    ? analyzeAuthor(eeat.author || {}, schemaResults)
    : { score: 50, notApplicable: true, issues: [] };

  const datesResult     = DATES_APPLICABLE.has(pt)
    ? analyzeDates(eeat.dates || {})
    : { score: 50, notApplicable: true, issues: [] };

  const newsPage = isNewsPage(schemaResults?.found || []);

  const organizationResult = analyzeOrganization(eeat.siteLinks || {}, schemaResults, pageData);

  // Trust analysis is page-type-aware: articles check citations;
  // commerce pages check return policy, trust badges, support contact.
  const trustResult     = analyzeTrust(pageData, pt, schemaResults);

  // Experience signals: explicit commerce pages use brand schema, aggregate
  // rating, and original images; all other pages use editorial experience
  // heuristics with a news-aware first-person gate.
  const experienceResult = hasCommerceContext(pt)
    ? analyzeCommerceExperience(pageData, schemaResults, pt)
    : analyzeExperience(pageData, newsPage, pt);

  // Pick weight map; fall through to default for unmapped types
  const weights = EEAT_WEIGHTS[pt] || EEAT_WEIGHTS.default;

  const overallScore = Math.round(
    authorResult.score       * weights.author       +
    datesResult.score        * weights.dates         +
    organizationResult.score * weights.organization  +
    trustResult.score        * weights.trust         +
    experienceResult.score   * weights.experience
  );

  return {
    author:       authorResult,
    dates:        datesResult,
    organization: organizationResult,
    trust:        trustResult,
    experience:   experienceResult,
    overallScore: Math.max(0, Math.min(100, overallScore))
  };
}

// ─── Author Signals ───────────────────────────────────────────────────────────

function analyzeAuthor(authorData, schemaResults) {
  const { found, name, hasLink, hasBio } = authorData;

  // Check for author schema (Person)
  const hasAuthorSchema = schemaResults?.found?.some(s =>
    s.type === 'Person' ||
    (s.raw && s.raw.author && typeof s.raw.author === 'object') ||
    (s.raw && s.raw['@type'] === 'Person')
  ) || false;

  let score = 20; // baseline
  const issues = [];

  if (found) {
    score += 25;
  } else {
    issues.push('No author byline detected — add a visible author name to establish expertise');
  }

  if (name && found) {
    score += 10;
  }

  if (hasLink) {
    score += 15;
  } else if (found) {
    issues.push('Author name found but not linked — add a link to the author bio page');
  }

  if (hasBio) {
    score += 20;
  } else if (found) {
    issues.push('No author bio detected — add credentials and expertise description');
  }

  if (hasAuthorSchema) {
    score += 10;
  } else if (found) {
    issues.push('No Person/Author schema found — add JSON-LD schema for the author');
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    found,
    name: name || null,
    hasLink,
    hasBio,
    hasSchema: hasAuthorSchema,
    issues
  };
}

// ─── Date Signals ─────────────────────────────────────────────────────────────

function analyzeDates(dateData) {
  const { published, modified, hasTimeTag, visibleDate } = dateData;

  let score = 20;
  const issues = [];

  if (published) {
    score += 30;
    // Check freshness
    const publishDate = new Date(published);
    const now = new Date();
    const ageMonths = (now - publishDate) / (1000 * 60 * 60 * 24 * 30);
    if (ageMonths > 24) {
      issues.push(`Content published ${Math.floor(ageMonths / 12)} year(s) ago — consider updating for freshness signals`);
    }
  } else {
    issues.push('No datePublished found in schema — add publication date for AI freshness ranking');
  }

  if (modified) {
    score += 25;
  } else {
    issues.push('No dateModified found — add it to signal content freshness to AI systems');
  }

  if (hasTimeTag) {
    score += 15;
  } else {
    issues.push('No <time datetime=""> tag — wrap dates in <time> elements for machine-readable dates');
  }

  if (visibleDate) {
    score += 10;
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    published: published || null,
    modified: modified || null,
    hasTimeTag: !!hasTimeTag,
    visibleDate: visibleDate || null,
    issues
  };
}

// ─── Organization Signals ─────────────────────────────────────────────────────

function analyzeOrganization(siteLinks, schemaResults, pageData) {
  const { hasAboutLink, hasContactLink, hasPrivacyLink } = siteLinks;

  // Check for Organization schema — subtype-aware so NewsMediaOrganization,
  // LocalBusiness, Corporation, etc. all satisfy the requirement.
  const hasOrgSchema = hasSchemaOfType(schemaResults?.found, 'Organization') || false;

  let score = 20;
  const issues = [];

  if (hasOrgSchema) {
    score += 30;
  } else {
    issues.push('No Organization schema found — add it to establish brand identity for AI attribution');
  }

  if (hasAboutLink) {
    score += 20;
  } else {
    issues.push('No "About" page link detected in navigation — About pages increase E-E-A-T trust signals');
  }

  if (hasContactLink) {
    score += 15;
  } else {
    issues.push('No "Contact" page link detected — contact information is a trust signal for AI systems');
  }

  if (hasPrivacyLink) {
    score += 15;
  } else {
    issues.push('No Privacy Policy link detected — required for trust and often checked by AI crawlers');
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    schemaPresent: hasOrgSchema,
    aboutPageLinked: hasAboutLink,
    contactAccessible: hasContactLink,
    privacyPolicyLinked: hasPrivacyLink,
    issues
  };
}

// ─── Trust Signals ────────────────────────────────────────────────────────────
// For editorial pages (blog, FAQ, about) — checks citations and source patterns.
// For commerce/service pages — checks return policy signals, trust badges, support contact.

function analyzeTrust(pageData, pageType, schemaResults) {
  const { isHttps, eeat } = pageData;

  let score = 30;
  const issues = [];

  // HTTPS is universal
  if (isHttps) {
    score += 25;
  } else {
    issues.push('Page not served over HTTPS — switch to HTTPS immediately (critical trust signal)');
    score -= 20;
  }

  if (hasCommerceContext(pageType)) {
    // ── Commerce trust signals ──
    const mainText = pageData.mainText || '';

    // Return policy signals: link text or in-page mention
    const hasReturnPolicy = /\b(return policy|returns|refund|money.back|easy returns|free returns)\b/i.test(mainText.slice(0, MAX_TEXT_SAMPLE));
    if (hasReturnPolicy) {
      score += 20;
    } else {
      issues.push('No return policy signals detected — visible return/refund information is a key commerce trust signal');
    }

    // Trust badges (security seals, payment logos, "secure checkout" language)
    const hasTrustBadge = /\b(secure checkout|ssl|money.back guarantee|verified|trusted|mcafee|norton|trustpilot|bbb accredited|safe checkout)\b/i.test(mainText.slice(0, MAX_TEXT_SAMPLE));
    if (hasTrustBadge) {
      score += 20;
    } else {
      issues.push('No trust badge or security seal language detected — add "secure checkout" or payment trust indicators');
    }

    // Support / customer service contact visible
    const hasSupportContact = eeat?.siteLinks?.hasContactLink ||
      /\b(customer service|support|help|contact us|live chat|1-?800|toll.?free)\b/i.test(mainText.slice(0, MAX_TEXT_SAMPLE));
    if (hasSupportContact) {
      score += 5;
    } else {
      issues.push('No customer support contact visible — add a support link or contact method near purchase actions');
    }

  } else {
    // ── Editorial trust signals ──
    const externalCitationCount = eeat?.externalCitationCount || 0;
    const citationsPresent = eeat?.citationsPresent || false;

    if (externalCitationCount >= 5) {
      score += 25;
    } else if (externalCitationCount >= 2) {
      score += 15;
    } else if (externalCitationCount === 0) {
      issues.push('No external outbound links detected — cite authoritative sources to build E-E-A-T');
    } else {
      score += 5;
    }

    if (citationsPresent) {
      score += 20;
    } else {
      issues.push('No citation patterns detected ("according to", "study by") — reference sources explicitly');
    }
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    https: !!isHttps,
    issues
  };
}

// ─── Experience Signals — Editorial ──────────────────────────────────────────
// Used for blog_article, about_page, faq_page, and generic pages.

function analyzeExperience(pageData, newsPage = false, pageType = 'generic') {
  const firstPerson = pageData.eeat?.firstPerson || false;
  const images = pageData.images || [];
  const origin = pageData.origin || '';

  // Original images: images served from same domain
  const originalImages = images.filter(img => {
    if (!img.src) return false;
    try {
      const imgUrl = new URL(img.src, origin);
      return imgUrl.origin === origin;
    } catch (e) {
      return !img.src.startsWith('http');
    }
  }).length;

  // Case study / data patterns in content
  const mainText = pageData.mainText || '';
  const caseStudyPattern = /\b(case study|our results|we achieved|data shows|we measured|A\/B test|experiment|we found that)\b/i;
  const hasCaseStudy = caseStudyPattern.test(mainText.slice(0, MAX_TEXT_SAMPLE));

  let score = 30;
  const issues = [];

  if (newsPage) {
    // Professional news content: first-person is not expected — neutral.
    score += 17;
  } else if (pageType === 'blog_article') {
    // First-person language is only an editorial expectation on blog articles.
    if (firstPerson) {
      score += 35;
    } else {
      issues.push('No first-person experience language detected ("I tested", "we found") — personal experience signals improve E-E-A-T');
    }
  } else {
    // All other non-commerce page types (homepage, service_page, about_page,
    // faq_page, contact_page, etc.) — first-person writing is not an editorial
    // expectation, so give a neutral allocation with no penalty.
    score += 17;
  }

  if (originalImages >= 3) {
    score += 20;
  } else if (originalImages >= 1) {
    score += 10;
  }

  if (hasCaseStudy) {
    score += 15;
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    firstPerson,
    originalImages,
    caseStudy: hasCaseStudy,
    issues
  };
}

// ─── Experience Signals — Commerce ───────────────────────────────────────────
// Used for product_page, category_listing, homepage, service_page.
// Checks brand schema, aggregate rating, and original product images.

function analyzeCommerceExperience(pageData, schemaResults, pageType) {
  const issues = [];
  let score = 30;

  // Brand schema: Product.brand or any Organization subtype on a commerce page.
  // Uses subtype-aware check so NewsMediaOrganization, Corporation, etc. satisfy.
  const hasBrandSchema = schemaResults?.found?.some(s => {
    if (hasSchemaOfType([s], 'Organization')) return true;
    if (s.type === 'Product' && s.raw?.brand) return true;
    return false;
  }) || false;

  if (hasBrandSchema) {
    score += 25;
  } else if (pageType === 'product_page' || pageType === 'category_listing') {
    issues.push('No Brand or Organization schema found — add brand schema to establish product identity for AI shopping panels');
  }

  // Aggregate rating (AggregateRating schema or review count in schema)
  const hasAggregateRating = schemaResults?.found?.some(s =>
    s.type === 'AggregateRating' ||
    (s.raw?.aggregateRating && typeof s.raw.aggregateRating === 'object')
  ) || false;

  if (hasAggregateRating) {
    score += 30;
  } else if (pageType === 'product_page') {
    issues.push('No AggregateRating schema found — customer ratings are a key trust signal for AI shopping features');
  }

  // Original images: product images served from same domain (not only stock CDN)
  const images = pageData.images || [];
  const origin = pageData.origin || '';
  const originalImages = images.filter(img => {
    if (!img.src) return false;
    try {
      const imgUrl = new URL(img.src, origin);
      return imgUrl.origin === origin;
    } catch (e) {
      return !img.src.startsWith('http');
    }
  }).length;

  if (originalImages >= 2) {
    score += 15;
  } else if (originalImages === 1) {
    score += 8;
  } else if (pageType === 'product_page') {
    issues.push('No original product images detected — add self-hosted product images for better AI image recognition');
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    hasBrandSchema,
    hasAggregateRating,
    originalImages,
    issues
  };
}

const MAX_TEXT_SAMPLE = 10000;
