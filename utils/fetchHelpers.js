// GEO Lens — Fetch Helpers
// Safe fetch utilities with timeout for robots.txt, sitemap.xml, llms.txt

import { FETCH_TIMEOUT_MS } from './constants.js';

/**
 * Fetch a URL with a timeout. Returns { ok, text, status, error }.
 */
export async function safeFetch(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'Accept': 'text/plain,text/html,application/xml,*/*' }
    });
    clearTimeout(timer);

    const text = await response.text();
    return {
      ok: response.ok,
      status: response.status,
      text,
      url: response.url,
      error: null
    };
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      text: '',
      url,
      error: isTimeout ? 'timeout' : err.message
    };
  }
}

/**
 * Parse a robots.txt text content into a structured format.
 * Returns array of { agents: [], rules: [{type: 'allow'|'disallow', path}] }
 */
export function parseRobotsTxt(content) {
  if (!content) return { groups: [], sitemaps: [], raw: '' };

  const lines = content.split('\n');
  const groups = [];
  const sitemaps = [];
  let currentGroup = null;

  lines.forEach((line, lineNum) => {
    const trimmed = line.trim();

    // Skip comments and empty lines
    if (trimmed.startsWith('#') || trimmed === '') {
      return;
    }

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) return;

    const directive = trimmed.slice(0, colonIdx).trim().toLowerCase();
    const value = trimmed.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      if (!currentGroup || currentGroup.rules.length > 0) {
        currentGroup = { agents: [], rules: [], startLine: lineNum + 1 };
        groups.push(currentGroup);
      }
      currentGroup.agents.push(value);
    } else if (directive === 'disallow') {
      if (currentGroup) {
        currentGroup.rules.push({ type: 'disallow', path: value, line: lineNum + 1 });
      }
    } else if (directive === 'allow') {
      if (currentGroup) {
        currentGroup.rules.push({ type: 'allow', path: value, line: lineNum + 1 });
      }
    } else if (directive === 'sitemap') {
      sitemaps.push({ url: value, line: lineNum + 1 });
    }
  });

  return { groups, sitemaps, raw: content };
}

/**
 * Check if a specific crawler is blocked in parsed robots.txt.
 * Returns { status, source, details, line, recommendation }
 */
export function checkCrawlerInRobots(botName, parsedRobots, pageUrl) {
  if (!parsedRobots || !parsedRobots.groups) {
    return { status: 'unknown', source: null, details: null, line: null };
  }

  const { groups } = parsedRobots;

  // Check for exact bot match first, then wildcard
  let exactMatch = null;
  let wildcardMatch = null;

  for (const group of groups) {
    const agents = group.agents.map(a => a.toLowerCase());
    if (agents.includes(botName.toLowerCase())) {
      exactMatch = group;
    }
    if (agents.includes('*')) {
      wildcardMatch = group;
    }
  }

  const targetGroup = exactMatch || wildcardMatch;
  const matchType = exactMatch ? 'exact' : wildcardMatch ? 'wildcard' : null;

  if (!targetGroup) {
    return {
      status: 'no_rule',
      source: 'robots.txt',
      details: `No User-agent rule found for ${botName} or wildcard (*)`,
      line: null,
      recommendation: `No explicit rule found. Add "User-agent: ${botName}\\nAllow: /" to explicitly allow this crawler.`
    };
  }

  const urlPath = pageUrl ? new URL(pageUrl).pathname : '/';

  // Check rules in order (first matching rule wins in robots.txt)
  for (const rule of targetGroup.rules) {
    if (pathMatches(rule.path, urlPath)) {
      if (rule.type === 'disallow' && rule.path !== '') {
        return {
          status: 'blocked',
          source: 'robots.txt',
          details: `User-agent: ${targetGroup.agents.join(', ')}\nDisallow: ${rule.path}`,
          line: rule.line,
          matchType,
          recommendation: `Remove or modify the "Disallow: ${rule.path}" rule for ${botName} to allow access to this content.`
        };
      } else if (rule.type === 'allow') {
        return {
          status: 'allowed',
          source: 'robots.txt',
          details: `User-agent: ${targetGroup.agents.join(', ')}\nAllow: ${rule.path}`,
          line: rule.line,
          matchType,
          recommendation: null
        };
      } else if (rule.type === 'disallow' && rule.path === '') {
        // Empty Disallow means allowed
        return {
          status: 'allowed',
          source: 'robots.txt',
          details: `User-agent: ${targetGroup.agents.join(', ')}\nDisallow: (empty — means allow all)`,
          line: rule.line,
          matchType,
          recommendation: null
        };
      }
    }
  }

  // No matching rule — defaults to allowed
  return {
    status: 'allowed',
    source: 'robots.txt',
    details: `User-agent: ${targetGroup.agents.join(', ')} — no matching disallow rule for this path`,
    line: targetGroup.startLine,
    matchType,
    recommendation: null
  };
}

/**
 * Match a robots.txt path pattern against a URL path.
 * Supports * and $ wildcards per the robots.txt spec.
 */
function pathMatches(pattern, path) {
  if (!pattern) return true; // empty pattern matches all
  // Escape regex special chars except * and $
  const regexStr = pattern
    .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\$$/, '$');
  try {
    return new RegExp('^' + regexStr).test(path);
  } catch (e) {
    return false;
  }
}

/**
 * Parse a basic sitemap XML text. Returns array of URLs.
 * Handles sitemap index files too.
 */
export function parseSitemapXml(content) {
  if (!content) return { urls: [], isSitemapIndex: false };

  const urls = [];
  const isSitemapIndex = content.includes('<sitemapindex');

  if (isSitemapIndex) {
    const matches = content.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g);
    for (const m of matches) {
      urls.push(m[1].trim());
    }
    return { urls, isSitemapIndex: true };
  }

  const matches = content.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g);
  for (const m of matches) {
    urls.push(m[1].trim());
  }
  return { urls, isSitemapIndex: false };
}

/**
 * Normalize a URL for comparison (remove trailing slash, lowercase).
 */
export function normalizeUrl(url) {
  try {
    const u = new URL(url);
    // Remove trailing slash from pathname
    const path = u.pathname.replace(/\/$/, '') || '/';
    return `${u.origin}${path}`.toLowerCase();
  } catch (e) {
    return url.toLowerCase().replace(/\/$/, '');
  }
}
