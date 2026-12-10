// GEO Lens — Content Scorer
// Analyze content structure and extractability for AI systems.

import { WORD_COUNT_BENCHMARKS } from '../utils/constants.js';

/**
 * Score content extractability and AI-friendliness.
 * @param {object} pageData - From content.js
 * @param {string} pageType - Detected page type
 * @returns {object} Content scoring results
 */
export function scoreContent(pageData, pageType, schemaResults) {
  // Derive news context so semantic-HTML scoring can apply a news-aware gate
  // on the <article> element check.  News CMS platforms often don't use
  // <article> and should not be penalised for that.
  const isNews = (schemaResults?.found || []).some(b =>
    b.type === 'NewsArticle' || b.type === 'NewsMediaOrganization'
  );

  const headingResult = analyzeHeadings(pageData.headings || [], pageType, pageData.title || '');
  const directAnswerResult = analyzeDirectAnswer(pageData.firstParagraph || '', pageData.title || '');
  const wordCountResult = analyzeWordCount(pageData.wordCount || 0, pageType);
  const semanticResult = analyzeSemanticHTML(pageData.semanticElements || {}, pageData.images || [], pageType, isNews);
  const entityResult = analyzeEntityDensity(pageData.mainText || '', pageData.wordCount || 0);
  const linksResult = analyzeInternalLinks(pageData.internalLinks || []);
  const imagesResult = analyzeImages(pageData.images || []);

  const weights = {
    headingHierarchy: 0.15,
    directAnswer: 0.15,
    wordCount: 0.20,
    semanticHTML: 0.15,
    entityDensity: 0.10,
    internalLinks: 0.10,
    images: 0.15
  };

  const overallScore = Math.round(
    headingResult.score * weights.headingHierarchy +
    directAnswerResult.score * weights.directAnswer +
    wordCountResult.score * weights.wordCount +
    semanticResult.score * weights.semanticHTML +
    entityResult.score * weights.entityDensity +
    linksResult.score * weights.internalLinks +
    imagesResult.score * weights.images
  );

  return {
    headingHierarchy: headingResult,
    directAnswer: directAnswerResult,
    wordCount: wordCountResult,
    semanticHTML: semanticResult,
    entityDensity: entityResult,
    internalLinks: linksResult,
    images: imagesResult,
    overallScore: Math.max(0, Math.min(100, overallScore))
  };
}

// ─── Heading Hierarchy ────────────────────────────────────────────────────────

function analyzeHeadings(headings, pageType, title) {
  const issues = [];
  const structure = headings.map(h => `H${h.level}`);

  const h1Count = headings.filter(h => h.level === 1).length;
  const h2Count = headings.filter(h => h.level === 2).length;

  let score = 100;

  if (h1Count === 0) {
    // Homepages often carry their brand/topic in <title> and og:title rather
    // than a visible H1.  If a meaningful title is present, treat this as a
    // soft warning instead of a hard penalty so the score isn't punished for
    // a legitimate structural pattern used by every major e-commerce platform.
    const hasStrongAlternate = pageType === 'homepage' && title && title.trim().length > 0;
    if (hasStrongAlternate) {
      score -= 15;
      issues.push('No H1 tag — topic signal comes from <title> and og:title. Consider adding an <h1> for stronger AI topic extraction');
    } else {
      score -= 35;
      issues.push('No H1 found — add a single, descriptive H1 as the main topic signal');
    }
  } else if (h1Count > 1) {
    issues.push(`Multiple H1 tags found (${h1Count}) — use only one H1 per page`);
    score -= 20;
  }

  if (headings.length > 0 && h2Count === 0 && headings.length > 2) {
    issues.push('No H2 headings found — use H2 to define main content sections');
    score -= 15;
  }

  // Check for heading level jumps (e.g., H1 → H3 skipping H2)
  for (let i = 1; i < headings.length; i++) {
    const prev = headings[i - 1].level;
    const curr = headings[i].level;
    if (curr > prev + 1) {
      issues.push(`Heading level jump: H${prev} → H${curr} (skipped H${prev + 1})`);
      score -= 10;
      break; // Only report first occurrence
    }
  }

  if (headings.length === 0) {
    issues.push('No headings found — add H1, H2, H3 structure to organize content for AI extraction');
    score = 20;
  }

  return {
    score: Math.max(0, score),
    h1Count,
    h2Count,
    totalHeadings: headings.length,
    structure: structure.slice(0, 20),
    headings: headings.slice(0, 20),
    issues
  };
}

// ─── Direct Answer Format ─────────────────────────────────────────────────────

function analyzeDirectAnswer(firstParagraph, title) {
  const text = firstParagraph || '';
  const words = text.trim().split(/\s+/).filter(w => w.length > 0);
  const first60Words = words.slice(0, 60).join(' ');

  const hasDefinition = hasDefinitionPattern(first60Words) || hasDefinitionPattern(text.slice(0, 300));
  const titleWords = (title || '').split(/\s+/).filter(w => w.length > 1).slice(0, 3)
    .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const hasTopic = titleWords.length ? new RegExp(titleWords.join('|'), 'i').test(text.slice(0, 200)) : false;

  let score = 50;
  if (hasDefinition) score += 35;
  if (hasTopic) score += 15;
  if (words.length < 20) score -= 20; // Too short first paragraph

  return {
    score: Math.max(0, Math.min(100, score)),
    firstParagraph: text.slice(0, 200),
    hasDefinition,
    wordCount: words.length
  };
}

function hasDefinitionPattern(text) {
  if (!text) return false;
  // Subject may contain parentheses/quotes: "SEO (Search Engine Optimization) is the process…"
  return /[\w)\]"'’]\s+(is|are)\s+(a|an|the|one of)\s+\w+/i.test(text) ||
    /\brefers to\b/i.test(text) ||
    /\bis defined as\b/i.test(text) ||
    /\bmeans\b/i.test(text) ||
    /\bdescribes\b/i.test(text);
}

// ─── Word Count ───────────────────────────────────────────────────────────────

function analyzeWordCount(wordCount, pageType) {
  const benchmark = WORD_COUNT_BENCHMARKS[pageType] || WORD_COUNT_BENCHMARKS.generic;
  const { min, ideal_max, label } = benchmark;

  let score = 100;
  let status = 'ideal';

  if (wordCount < min * 0.5) {
    status = 'too_thin';
    score = 30;
  } else if (wordCount < min) {
    status = 'thin';
    score = 60;
  } else if (wordCount <= ideal_max) {
    status = 'ideal';
    score = 100;
  } else if (wordCount <= ideal_max * 1.5) {
    status = 'long';
    score = 85;
  } else {
    status = 'very_long';
    score = 70;
  }

  return {
    score,
    count: wordCount,
    benchmark: label,
    min,
    idealMax: ideal_max,
    status
  };
}

// Page types where <article>, <time>, and <figure> are natural/expected elements.
const ARTICLE_SEMANTIC_TYPES = new Set(['blog_article']);

// ─── Semantic HTML ────────────────────────────────────────────────────────────

function analyzeSemanticHTML(elements, images, pageType, isNews = false) {
  const issues = [];
  let score = 0;
  const isArticlePage = ARTICLE_SEMANTIC_TYPES.has(pageType);

  // <article> — penalise only on article-type pages, but not on news pages where
  // CMS platforms (WordPress, Arc XP, etc.) often skip <article> and it would be
  // a false negative to flag it as missing.
  if (isArticlePage) {
    if (elements.article >= 1) {
      score += 15;
    } else if (isNews) {
      score += 8; // neutral: news CMS may not use <article>; no penalty
    } else {
      issues.push('No <article> element — wrap main content in <article> for AI extraction');
    }
  } else {
    // Award partial points if present (it's fine to have it), but no penalty
    if (elements.article >= 1) score += 8;
    score += 7; // neutral allocation for non-article pages
  }

  // <main> (universal)
  if (elements.main >= 1) score += 15;
  else issues.push('No <main> element — use <main> to identify primary content');

  if (elements.section >= 1) score += 10;

  // <time> tags — only flag as missing on article pages where dates are expected
  if (isArticlePage) {
    if (elements.time >= 1) score += 15;
    else issues.push('No <time datetime=""> tag — add it to publication dates for AI date extraction');
  } else {
    if (elements.time >= 1) score += 15;
    else score += 8; // neutral — no penalty for non-article pages without time tags
  }

  // Figure/figcaption — only penalise on article pages
  const imagesWithFigure = images.filter(img => img.inFigure).length;
  if (isArticlePage) {
    if (images.length > 0 && imagesWithFigure > 0) {
      score += 15;
    } else if (images.length > 0) {
      issues.push('Images not wrapped in <figure> — use <figure> and <figcaption> for better AI image understanding');
    } else {
      score += 5; // no images = no penalty
    }
  } else {
    // Non-article: award points if present, neutral otherwise (product images
    // are rarely in <figure> by convention and shouldn't penalise the score)
    if (images.length > 0 && imagesWithFigure > 0) score += 15;
    else score += 8;
  }

  // Semantic details/summary (10 points)
  if (elements.details >= 1) score += 10;

  // Navigation/header/footer (10 points — presence = proper structure)
  if (elements.nav >= 1 && elements.header >= 1) score += 10;

  // Dfn (5 points)
  if (elements.dfn >= 1) score += 5;

  // Cap at 100
  score = Math.min(100, score);

  return {
    score,
    elements,
    issues
  };
}

// ─── Entity Density ───────────────────────────────────────────────────────────

function analyzeEntityDensity(text, wordCount) {
  if (!text || wordCount < 50) {
    return { score: 50, count: 0, density: 0, note: 'Insufficient content for entity analysis' };
  }

  // Heuristic: count proper nouns (capitalized words not at sentence start),
  // quoted terms, terms in parentheses
  const properNounPattern = /(?<![.!?]\s)(?<!\n)\b[A-Z][a-zA-Z]{2,}\b/g;
  const quotedTerms = (text.match(/[""][^""]{2,30}[""]/g) || []).length;
  const linkedTerms = (text.match(/\[([^\]]+)\]\(/g) || []).length;

  const properNouns = (text.match(properNounPattern) || []).filter(w => {
    // Filter common sentence starters
    const common = ['The', 'This', 'That', 'These', 'Those', 'In', 'On', 'At', 'For', 'With', 'By', 'To', 'A', 'An'];
    return !common.includes(w);
  });

  const entityCount = properNouns.length + quotedTerms + linkedTerms;
  const density = wordCount > 0 ? entityCount / wordCount : 0;

  // Ideal density: 0.01 - 0.05 (1-5% of words are entities)
  let score = 50;
  if (density >= 0.01 && density <= 0.05) score = 90;
  else if (density >= 0.005) score = 70;
  else if (density > 0.05) score = 75; // high density is usually fine

  return {
    score,
    count: entityCount,
    density: Math.round(density * 1000) / 1000
  };
}

// ─── Internal Links ───────────────────────────────────────────────────────────

function analyzeInternalLinks(links) {
  const total = links.length;
  const descriptive = links.filter(l => l.isDescriptive).length;
  const generic = total - descriptive;

  let score = 50;

  if (total === 0) {
    score = 20;
  } else if (total >= 3) {
    score = 70;
    if (descriptive >= total * 0.7) score = 90;
    else if (descriptive < total * 0.3) score -= 15;
  } else {
    score = 50;
    if (descriptive === total) score = 65;
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    count: total,
    descriptiveAnchors: descriptive,
    genericAnchors: generic
  };
}

// ─── Images ───────────────────────────────────────────────────────────────────

function analyzeImages(images) {
  const total = images.length;

  if (total === 0) {
    return {
      score: 60, // neutral — no images isn't necessarily bad
      total: 0,
      withAlt: 0,
      qualityAlt: 0,
      lazyLoaded: 0,
      modernFormat: 0,
      inFigure: 0,
      issues: []
    };
  }

  const withAlt = images.filter(img => img.hasAlt).length;
  const qualityAlt = images.filter(img => img.altText && img.altText.length > 10 &&
    !['image', 'photo', 'picture', 'img'].includes(img.altText.toLowerCase())).length;
  const lazyLoaded = images.filter(img => img.isLazy).length;
  const modernFormat = images.filter(img => img.isModernFormat).length;
  const inFigure = images.filter(img => img.inFigure).length;

  const issues = [];
  const missingAlt = total - withAlt;
  if (missingAlt > 0) issues.push(`${missingAlt} image(s) missing alt text — add descriptive alt text for AI image understanding`);

  const poorAlt = withAlt - qualityAlt;
  if (poorAlt > 0) issues.push(`${poorAlt} image(s) have generic/poor alt text — use descriptive, keyword-relevant alt text`);

  if (modernFormat === 0 && total > 0) issues.push('No WebP/AVIF images detected — convert to modern formats for faster load times');

  let score = 50;
  score += (withAlt / total) * 25;
  score += (qualityAlt / total) * 15;
  if (lazyLoaded > 0) score += 5;
  if (modernFormat > 0) score += 5;

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    total,
    withAlt,
    qualityAlt,
    lazyLoaded,
    modernFormat,
    inFigure,
    images: images.slice(0, 20).map(img => ({
      src: img.src ? img.src.split('/').pop().slice(0, 60) : '',
      alt: img.altText || '',
      hasAlt: img.hasAlt,
      isLazy: img.isLazy,
      isModernFormat: img.isModernFormat
    })),
    issues
  };
}
