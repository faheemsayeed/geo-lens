// GEO Lens — Crawler Checker
// Analyze AI crawler access via robots.txt, meta tags, and llms.txt

import { AI_CRAWLERS } from '../utils/constants.js';
import { parseRobotsTxt, checkCrawlerInRobots, parseSitemapXml, normalizeUrl } from '../utils/fetchHelpers.js';

/**
 * Main crawler check — processes all site file fetch results.
 * @param {object} pageData - Extracted from content.js
 * @param {object} fetchResults - From background.js: { robots, llmsTxt, llmsWellKnown, llmsFullTxt, sitemap }
 * @returns {object} Crawler check results
 */
export function checkCrawlers(pageData, fetchResults) {
  const { url, crawlerMeta } = pageData;
  const { robots, llmsTxt, llmsWellKnown, llmsFullTxt, sitemap } = fetchResults || {};

  // Parse robots.txt
  let parsedRobots = null;
  let robotsTxtFound = false;
  if (robots && robots.ok && robots.text) {
    parsedRobots = parseRobotsTxt(robots.text);
    robotsTxtFound = true;
  }

  // Analyze each AI crawler
  const crawlerResults = AI_CRAWLERS.map(crawler => {
    const result = {
      crawler: crawler.name,
      org: crawler.org,
      purpose: crawler.purpose,
      status: 'unknown',
      source: null,
      details: null,
      line: null,
      recommendation: null
    };

    // Check robots.txt first
    if (parsedRobots) {
      const robotsCheck = checkCrawlerInRobots(crawler.name, parsedRobots, url);
      result.status = robotsCheck.status;
      result.source = robotsCheck.source;
      result.details = robotsCheck.details;
      result.line = robotsCheck.line;
      result.recommendation = robotsCheck.recommendation;
    }

    // Check meta tags (override robots.txt if explicit)
    if (crawlerMeta) {
      const metaKey = Object.keys(crawlerMeta).find(k =>
        k.toLowerCase() === crawler.name.toLowerCase() ||
        k.toLowerCase() === 'robots'
      );
      if (metaKey) {
        const content = (crawlerMeta[metaKey] || '').toLowerCase();
        if (content.includes('noindex') || content.includes('none')) {
          result.status = 'blocked';
          result.source = result.source ? 'multiple' : 'meta_tag';
          result.details = `<meta name="${metaKey}" content="${crawlerMeta[metaKey]}">`;
          result.recommendation = `Remove the meta tag blocking ${crawler.name} to allow AI crawler access.`;
        } else if (content.includes('noai') && metaKey.toLowerCase() === 'robots') {
          result.status = 'blocked';
          result.source = result.source ? 'multiple' : 'meta_tag';
          result.details = `<meta name="robots" content="${crawlerMeta[metaKey]}"> (noai directive)`;
          result.recommendation = `Remove 'noai' from the robots meta tag to allow AI crawlers.`;
        }
      }
    }

    // If no robots.txt and no meta rules, mark as no_rule
    if (!robotsTxtFound && result.status === 'unknown') {
      result.status = 'no_rule';
      result.details = 'No robots.txt found. Defaults to allowing all crawlers.';
      result.recommendation = `Create a robots.txt file and explicitly allow ${crawler.name}.`;
    }

    return result;
  });

  // llms.txt analysis
  const llmsResult = analyzeLlmsTxt(llmsTxt, llmsWellKnown, llmsFullTxt, pageData.origin);

  // Sitemap analysis
  const sitemapResult = analyzeSitemap(sitemap, pageData.origin, url);

  // Sitemap URL from robots.txt
  if (parsedRobots && parsedRobots.sitemaps && parsedRobots.sitemaps.length > 0 && !sitemapResult.found) {
    sitemapResult.robotsTxtSitemapUrls = parsedRobots.sitemaps.map(s => s.url);
  }

  // Overall access assessment
  const blockedCount = crawlerResults.filter(c => c.status === 'blocked').length;
  const allowedCount = crawlerResults.filter(c => c.status === 'allowed').length;
  const noRuleCount = crawlerResults.filter(c => c.status === 'no_rule').length;
  const total = crawlerResults.length;

  let overallAccess;
  if (blockedCount === 0 && (allowedCount > 0 || noRuleCount === total)) {
    overallAccess = 'full';
  } else if (blockedCount === total) {
    overallAccess = 'blocked';
  } else if (blockedCount > 0) {
    overallAccess = 'partial';
  } else {
    overallAccess = 'unknown';
  }

  // Score calculation
  let score = 100;
  // Blocked crawlers reduce score significantly
  const blockPenalty = (blockedCount / total) * 60;
  score -= blockPenalty;
  // No robots.txt = minor penalty (can't verify)
  if (!robotsTxtFound) score -= 5;
  // No llms.txt = moderate penalty
  if (!llmsResult.found) score -= 10;
  // No sitemap = minor penalty
  if (!sitemapResult.found) score -= 5;
  // Current page not in sitemap
  if (sitemapResult.found && !sitemapResult.currentPageIncluded) score -= 5;

  score = Math.max(0, Math.min(100, Math.round(score)));

  return {
    crawlers: crawlerResults,
    robotsTxt: {
      found: robotsTxtFound,
      url: robots?.url || null,
      error: robots?.error || null
    },
    llmsTxt: llmsResult,
    sitemap: sitemapResult,
    overallAccess,
    score
  };
}

/**
 * Analyze llms.txt fetch results.
 */
function analyzeLlmsTxt(llmsTxt, llmsWellKnown, llmsFullTxt, origin) {
  let found = false;
  let url = null;
  let text = null;

  // Check primary locations in priority order
  if (llmsTxt && llmsTxt.ok && llmsTxt.text && llmsTxt.text.trim().startsWith('#')) {
    found = true;
    url = llmsTxt.url || `${origin}/llms.txt`;
    text = llmsTxt.text;
  } else if (llmsWellKnown && llmsWellKnown.ok && llmsWellKnown.text && llmsWellKnown.text.trim().startsWith('#')) {
    found = true;
    url = llmsWellKnown.url || `${origin}/.well-known/llms.txt`;
    text = llmsWellKnown.text;
  }

  const fullTxtFound = llmsFullTxt && llmsFullTxt.ok && llmsFullTxt.text && llmsFullTxt.text.trim().startsWith('#');

  if (!found) {
    return {
      found: false,
      url: null,
      valid: false,
      parsed: null,
      fullTxtFound,
      issues: ['llms.txt not found at /llms.txt or /.well-known/llms.txt'],
      score: 0
    };
  }

  // Parse and validate
  const parsed = parseLlmsTxtContent(text);
  const issues = validateLlmsTxt(parsed);

  return {
    found: true,
    url,
    valid: issues.length === 0,
    parsed,
    fullTxtFound,
    issues,
    score: Math.max(0, 100 - issues.length * 20)
  };
}

/**
 * Parse llms.txt content into structured format.
 */
function parseLlmsTxtContent(text) {
  const lines = text.split('\n');
  const result = {
    title: null,
    description: null,
    sections: []
  };

  let currentSection = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('# ') && !result.title) {
      result.title = trimmed.slice(2).trim();
    } else if (trimmed.startsWith('> ') && !result.description) {
      result.description = trimmed.slice(2).trim();
    } else if (trimmed.startsWith('## ')) {
      currentSection = { name: trimmed.slice(3).trim(), links: [] };
      result.sections.push(currentSection);
    } else if (trimmed.startsWith('- ') && currentSection) {
      const link = parseLink(trimmed.slice(2));
      if (link) currentSection.links.push(link);
    }
  }

  return result;
}

/**
 * Parse a markdown link: [Title](URL): description
 */
function parseLink(text) {
  const match = text.match(/^\[([^\]]+)\]\(([^)]+)\)(?::\s*(.*))?/);
  if (!match) return null;
  return {
    title: match[1],
    url: match[2],
    description: match[3] ? match[3].trim() : ''
  };
}

/**
 * Validate a parsed llms.txt structure.
 */
function validateLlmsTxt(parsed) {
  const issues = [];
  if (!parsed.title) issues.push('Missing title line (should start with # )');
  if (!parsed.description) issues.push('Missing description line (should start with > )');
  if (parsed.sections.length === 0) issues.push('No sections found (should have ## Section headers with links)');
  if (parsed.sections.every(s => s.links.length === 0)) issues.push('No links found in any section');

  // Check for invalid URLs
  const invalidUrls = [];
  parsed.sections.forEach(section => {
    section.links.forEach(link => {
      try { new URL(link.url); } catch (e) { invalidUrls.push(link.url); }
    });
  });
  if (invalidUrls.length > 0) issues.push(`Invalid URL(s): ${invalidUrls.slice(0, 3).join(', ')}`);

  return issues;
}

/**
 * Analyze sitemap.xml fetch results.
 */
function analyzeSitemap(sitemap, origin, pageUrl) {
  if (!sitemap || !sitemap.ok || !sitemap.text) {
    return {
      found: false,
      url: null,
      isSitemapIndex: false,
      urlCount: 0,
      currentPageIncluded: false,
      error: sitemap?.error || null
    };
  }

  const parsed = parseSitemapXml(sitemap.text);
  const normalizedPage = normalizeUrl(pageUrl);

  const currentPageIncluded = parsed.urls.some(u => normalizeUrl(u) === normalizedPage);

  return {
    found: true,
    url: sitemap.url || `${origin}/sitemap.xml`,
    isSitemapIndex: parsed.isSitemapIndex,
    urlCount: parsed.urls.length,
    currentPageIncluded,
    error: null
  };
}
