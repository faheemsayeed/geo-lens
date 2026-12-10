// GEO Lens — Answer Format Checker
// Check if content is structured in formats that AI systems prefer for generating answers.

/**
 * Check answer format readiness.
 * @param {object} pageData - From content.js
 * @param {object} schemaResults - From schemaAnalyzer.js
 * @returns {object} Answer format analysis results
 */
// Page types where a "Key Takeaways / Summary" section is a natural pattern.
const SUMMARY_APPLICABLE_TYPES = new Set(['blog_article']);

// Page types where an opening definition sentence is meaningful.
const DEFINITION_APPLICABLE_TYPES = new Set([
  'blog_article', 'faq_page', 'about_page'
]);

export function checkAnswerFormat(pageData, schemaResults, pageType) {
  const { answerFormat, semanticElements } = pageData;

  const faqResult = analyzeFAQ(answerFormat, semanticElements, schemaResults);
  const howToResult = analyzeHowTo(answerFormat, semanticElements, schemaResults);
  const tableResult = analyzeTables(semanticElements, pageData.mainText || '');
  const summaryResult = analyzeSummary(answerFormat, pageType);
  const definitionResult = analyzeDefinitions(answerFormat, pageData.firstParagraph || '', pageType);

  // Weighted overall
  const weights = { faq: 0.25, howTo: 0.20, tables: 0.15, summary: 0.20, definitions: 0.20 };
  const overallScore = Math.round(
    faqResult.score * weights.faq +
    howToResult.score * weights.howTo +
    tableResult.score * weights.tables +
    summaryResult.score * weights.summary +
    definitionResult.score * weights.definitions
  );

  return {
    faq: faqResult,
    howTo: howToResult,
    tables: tableResult,
    summary: summaryResult,
    definitions: definitionResult,
    overallScore: Math.max(0, Math.min(100, overallScore))
  };
}

// ─── FAQ Analysis ─────────────────────────────────────────────────────────────

function analyzeFAQ(answerFormat, semanticElements, schemaResults) {
  const faqHeadings     = answerFormat?.faqHeadingsCount || 0;
  const detailsElements = semanticElements?.details || 0;
  // Question headings are the authoritative Q&A signal. <details> elements
  // appear in nav menus, filter panels, size guides, and cookie banners — they
  // inflate the count without adding FAQ intent. detailsBased is retained for
  // display/diagnostic only; it does NOT drive scoring or issue generation.
  const authoritativeFAQ = faqHeadings;

  // Check if FAQPage schema exists
  const hasSchema = schemaResults?.found?.some(s => s.type === 'FAQPage') || false;

  let score = 0;
  const issues = [];

  if (authoritativeFAQ >= 2) {
    score += 40;
    if (authoritativeFAQ >= 3) score += 20;
    if (authoritativeFAQ >= 5) score += 10;

    if (!hasSchema) {
      issues.push(`${authoritativeFAQ} Q&A heading(s) detected but no FAQPage schema — add FAQPage JSON-LD to capture AI Overview traffic`);
      score = Math.max(0, score - 20);
    } else {
      score += 30;
    }
  } else if (authoritativeFAQ === 1) {
    // Single question heading: ambiguous (could be section divider). Don't penalize, don't recommend.
    score = hasSchema ? 60 : 40;
  } else {
    score = 40; // neutral — not every page needs FAQ
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    found: authoritativeFAQ,          // headings only — no longer inflated by details
    headingBased: faqHeadings,
    detailsBased: detailsElements,    // kept for display/diagnostic
    hasSchema,
    questions: answerFormat?.faqHeadings || [],
    issues
  };
}

// ─── How-To Analysis ─────────────────────────────────────────────────────────

function analyzeHowTo(answerFormat, semanticElements, schemaResults) {
  const orderedLists = semanticElements?.ol || 0;
  const hasSchema = schemaResults?.found?.some(s => s.type === 'HowTo') || false;

  let score = 40; // neutral baseline
  const issues = [];

  if (orderedLists > 0) {
    score += 30;
    if (!hasSchema && orderedLists >= 2) {
      issues.push(`${orderedLists} ordered list(s) detected — consider adding HowTo schema for step-by-step content`);
    } else if (hasSchema) {
      score += 30;
    }
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    found: orderedLists > 0,
    steps: orderedLists,
    hasSchema,
    issues
  };
}

// ─── Table Analysis ───────────────────────────────────────────────────────────

function analyzeTables(semanticElements, mainText) {
  const tableCount = semanticElements?.table || 0;
  const hasComparison =
    /\bvs\.?\b|\bversus\b|\bcompared to\b|\bdifferences? between\b/i.test(mainText.slice(0, 5000));

  let score = 40; // neutral baseline

  if (tableCount > 0) {
    score = 70;
  }

  if (hasComparison && tableCount > 0) {
    score = 90;
  } else if (hasComparison && tableCount === 0) {
    score = 55;
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    found: tableCount,
    hasComparison: !!hasComparison
  };
}

// ─── Summary Analysis ─────────────────────────────────────────────────────────

function analyzeSummary(answerFormat, pageType) {
  // For page types where a summary/TL;DR section is not a natural editorial
  // pattern (product pages, homepages, contact pages, etc.), return a neutral
  // score with no recommendation rather than penalising the page.
  if (!SUMMARY_APPLICABLE_TYPES.has(pageType)) {
    return { score: 50, found: false, recommendation: null, notApplicable: true };
  }

  const hasSummary = answerFormat?.hasSummarySection || false;

  return {
    score: hasSummary ? 80 : 20,
    found: hasSummary,
    recommendation: !hasSummary
      ? 'Add a "Key Takeaways", "Summary", or "TL;DR" section — AI systems frequently extract these for quick answers'
      : null
  };
}

// ─── Definition Analysis ──────────────────────────────────────────────────────

function analyzeDefinitions(answerFormat, firstParagraph, pageType) {
  // For page types where an opening definition is not expected (contact pages,
  // category listings, homepages), return a neutral score so these pages
  // aren't incorrectly penalised for not starting "X is a…".
  if (!DEFINITION_APPLICABLE_TYPES.has(pageType)) {
    return { score: 50, found: false, inFirstParagraph: false, recommendation: null, notApplicable: true };
  }

  const inFirstParagraph = answerFormat?.hasFirstParagraphDefinition || hasDefinitionPattern(firstParagraph);

  let score = 30;
  if (inFirstParagraph) score = 80;

  return {
    score,
    found: inFirstParagraph,
    inFirstParagraph,
    recommendation: !inFirstParagraph
      ? 'Start with a clear definition: "[Topic] is a..." — AI systems extract this for featured snippets and AI Overviews'
      : null
  };
}

function hasDefinitionPattern(text) {
  if (!text) return false;
  return /\b\w[\w\s]*?\s+is\s+(a|an|the)\s+\w+/i.test(text) ||
    /\brefers to\b/i.test(text) ||
    /\bis defined as\b/i.test(text) ||
    /\bmeans\b/i.test(text);
}

