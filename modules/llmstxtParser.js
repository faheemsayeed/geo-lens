// GEO Lens — llms.txt Parser
// Fetch, parse, and validate llms.txt per the emerging standard.

/**
 * Parse and validate a llms.txt text content.
 * @param {string} text - Raw file content
 * @param {string} url - Source URL
 * @returns {object} Parsed and validated result
 */
export function parseLlmsTxt(text, url) {
  if (!text || !text.trim()) {
    return {
      found: false,
      url,
      valid: false,
      parsed: null,
      issues: ['File is empty'],
      score: 0
    };
  }

  const parsed = parseLlmsTxtContent(text);
  const issues = validateLlmsTxt(parsed);

  return {
    found: true,
    url,
    valid: issues.length === 0,
    parsed,
    issues,
    score: calculateLlmsScore(parsed, issues)
  };
}

/**
 * Parse llms.txt content into structured format.
 *
 * Format spec:
 * # Site Name
 * > Description
 * ## Section
 * - [Link Title](URL): description
 */
function parseLlmsTxtContent(text) {
  const lines = text.split('\n');
  const result = {
    title: null,
    description: null,
    sections: [],
    rawLineCount: lines.length
  };

  let currentSection = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('# ') && !result.title) {
      result.title = trimmed.slice(2).trim();
    } else if (trimmed.startsWith('> ') && !result.description) {
      result.description = trimmed.slice(2).trim();
    } else if (trimmed.startsWith('## ')) {
      currentSection = {
        name: trimmed.slice(3).trim(),
        links: []
      };
      result.sections.push(currentSection);
    } else if (trimmed.startsWith('- ') && currentSection) {
      const linkText = trimmed.slice(2);
      const link = parseMarkdownLink(linkText);
      if (link) {
        currentSection.links.push(link);
      }
    }
  }

  return result;
}

/**
 * Parse a markdown link with optional description.
 * Format: [Title](URL): optional description
 */
function parseMarkdownLink(text) {
  const match = text.match(/^\[([^\]]+)\]\(([^)]+)\)(?:\s*:\s*(.*))?/);
  if (!match) return null;

  const url = match[2].trim();
  let validUrl = true;
  try { new URL(url); } catch (e) { validUrl = false; }

  return {
    title: match[1].trim(),
    url,
    description: match[3] ? match[3].trim() : '',
    validUrl
  };
}

/**
 * Validate a parsed llms.txt structure.
 * Returns array of issue strings.
 */
function validateLlmsTxt(parsed) {
  const issues = [];

  if (!parsed.title) {
    issues.push('Missing title line — should start with "# " (e.g., "# My Company")');
  }

  if (!parsed.description) {
    issues.push('Missing description line — should start with "> " (e.g., "> We build developer tools for...")');
  }

  if (parsed.sections.length === 0) {
    issues.push('No sections found — add "## Section Name" headers with "- [Link](URL)" entries');
  } else {
    const emptySections = parsed.sections.filter(s => s.links.length === 0);
    if (emptySections.length > 0) {
      issues.push(`${emptySections.length} section(s) have no links: ${emptySections.map(s => s.name).join(', ')}`);
    }

    // Check for invalid URLs
    const invalidLinks = [];
    parsed.sections.forEach(section => {
      section.links.forEach(link => {
        if (!link.validUrl) invalidLinks.push(link.url);
      });
    });
    if (invalidLinks.length > 0) {
      issues.push(`${invalidLinks.length} invalid URL(s): ${invalidLinks.slice(0, 3).join(', ')}${invalidLinks.length > 3 ? '...' : ''}`);
    }
  }

  return issues;
}

/**
 * Calculate a quality score for the llms.txt file.
 */
function calculateLlmsScore(parsed, issues) {
  let score = 0;

  if (parsed.title) score += 25;
  if (parsed.description) score += 25;
  if (parsed.sections.length >= 1) score += 25;
  if (parsed.sections.length >= 2) score += 10;
  if (parsed.sections.some(s => s.links.length > 0)) score += 15;

  // Deduct for issues
  score -= issues.length * 10;

  return Math.max(0, Math.min(100, score));
}

/**
 * Generate a template llms.txt content for a given site.
 */
export function generateLlmsTxtTemplate(pageData) {
  const siteName = pageData.ogSiteName || pageData.title?.split(' - ').pop() || 'Your Site Name';
  const description = pageData.metaDescription || 'A brief description of what this site does and who it serves.';
  const origin = pageData.origin || 'https://yoursite.com';

  return `# ${siteName}

> ${description}

## Key Pages
- [Homepage](${origin}/): Main site overview
- [About](${origin}/about): Company and team information
- [Contact](${origin}/contact): Contact information

## Content
- [Blog](${origin}/blog): Latest articles and insights

## Documentation
- [FAQ](${origin}/faq): Frequently asked questions
`;
}
