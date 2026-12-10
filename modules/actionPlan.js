// GEO Lens — Action Plan Generator
// Generate priority-sorted actionable recommendations from all module results.

import { generateSchemaTemplate } from '../utils/schemaTemplates.js';

// ─── Check applicability map ──────────────────────────────────────────────────
// Maps a logical check ID to the page types where it makes editorial sense.
// Rec generators consult this via isCheckApplicable() before pushing a rec.
// 'all' means the check applies to every page type.
const CHECK_APPLICABILITY = {
  // Content checks
  content_definition_first_para: ['blog_article', 'about_page'],
  content_article_element:       ['blog_article'],
  content_figure_wrapping:       ['blog_article'],
  content_time_tag:              ['blog_article'],
  // Answer-format checks
  answerformat_summary_section:  ['blog_article'],
  answerformat_how_to_steps:     ['blog_article'],
  answerformat_direct_definition: ['blog_article', 'faq_page', 'about_page'],
  // E-E-A-T checks — editorial
  eeat_author_byline:            ['blog_article', 'about_page'],
  eeat_dates_published:          ['blog_article'],
  eeat_first_person_experience:  ['blog_article'],
  eeat_citations:                ['blog_article', 'about_page'],
  // E-E-A-T checks — commerce only (never fire on SaaS homepages/service pages)
  eeat_return_policy_signals:    ['product_page', 'category_listing'],
  eeat_trust_badges:             ['product_page', 'category_listing'],
  eeat_support_contact:          ['product_page', 'category_listing']
};

/**
 * Returns true when the named check is relevant for the given page type.
 * Falls back to ['all'] (applicable everywhere) when a check ID is unknown.
 */
function isCheckApplicable(checkId, pageType) {
  const types = CHECK_APPLICABILITY[checkId] || ['all'];
  return types.includes('all') || types.includes(pageType);
}

/**
 * Generate action plan from all analysis results.
 * @param {object} results - { crawler, schema, content, eeat, answerFormat, score }
 * @param {string} pageType
 * @param {object} pageData - For schema template generation
 * @returns {Array} Sorted list of recommendations
 */
export function generateActionPlan(results, pageType, pageData) {
  const recommendations = [];

  // Gather recommendations from each module
  collectCrawlerRecs(results.crawler, recommendations);
  collectSchemaRecs(results.schema, recommendations, pageData, pageType);
  collectContentRecs(results.content, recommendations, pageType, results.schema);
  collectEEATRecs(results.eeat, recommendations);
  collectAnswerFormatRecs(results.answerFormat, recommendations, results.schema, pageType);

  // Deduplicate by title
  const seen = new Set();
  const deduped = recommendations.filter(r => {
    if (seen.has(r.title)) return false;
    seen.add(r.title);
    return true;
  });

  // Filter by page type — only keep recs that declare 'all' or explicitly
  // include the current page type.  This is what prevents blog-article-centric
  // recommendations (e.g. "Key Takeaways") from appearing on About pages.
  const filtered = deduped.filter(r =>
    !r.pageTypes ||
    r.pageTypes.includes('all') ||
    r.pageTypes.includes(pageType)
  );

  // Sort: priority level → estimated impact → effort (low first)
  const priorityOrder = { critical: 0, high: 1, quick_win: 2, nice_to_have: 3 };
  const effortOrder = { low: 0, medium: 1, high: 2 };

  filtered.sort((a, b) => {
    const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (pDiff !== 0) return pDiff;
    const iDiff = b.estimatedImpact - a.estimatedImpact;
    if (iDiff !== 0) return iDiff;
    return effortOrder[a.effort] - effortOrder[b.effort];
  });

  // Return top 12
  return filtered.slice(0, 12);
}

// ─── Crawler Recommendations ──────────────────────────────────────────────────

function collectCrawlerRecs(crawlerResults, recs) {
  if (!crawlerResults) return;

  const blockedCrawlers = (crawlerResults.crawlers || []).filter(c => c.status === 'blocked');
  if (blockedCrawlers.length > 0) {
    const criticalBots = blockedCrawlers.filter(c =>
      ['OpenAI', 'Anthropic', 'Google', 'Perplexity'].includes(c.org)
    );

    if (criticalBots.length > 0) {
      recs.push({
        priority: 'critical',
        category: 'crawler',
        title: `Unblock ${criticalBots.length} critical AI crawler(s): ${criticalBots.map(c => c.crawler).join(', ')}`,
        description: `${criticalBots.length} major AI crawler(s) are blocked by your robots.txt. This prevents ChatGPT, Claude, Perplexity, and/or Gemini from indexing your content for AI search results.`,
        fix: `In your robots.txt, find and remove or modify the Disallow rules for these crawlers:\n${criticalBots.map(c => `  - ${c.crawler} (${c.org}): ${c.details || 'see robots.txt'}`).join('\n')}\n\nOr add explicit Allow rules:\n${criticalBots.map(c => `User-agent: ${c.crawler}\nAllow: /`).join('\n\n')}`,
        estimatedImpact: 20,
        effort: 'low',
        pageTypes: ['all'],
        scope: 'site',
        siteResource: '/robots.txt'
      });
    }

    const otherBlocked = blockedCrawlers.filter(c =>
      !['OpenAI', 'Anthropic', 'Google', 'Perplexity'].includes(c.org)
    );
    if (otherBlocked.length > 0) {
      recs.push({
        priority: 'high',
        category: 'crawler',
        title: `Unblock ${otherBlocked.length} additional AI crawler(s)`,
        description: `${otherBlocked.length} AI crawler(s) from Apple, Meta, ByteDance, and others are blocked. These affect Apple Intelligence, Meta AI, and TikTok AI visibility.`,
        fix: `Review your robots.txt for these crawlers:\n${otherBlocked.map(c => `- ${c.crawler} (${c.org})`).join('\n')}`,
        estimatedImpact: 8,
        effort: 'low',
        pageTypes: ['all'],
        scope: 'site',
        siteResource: '/robots.txt'
      });
    }
  }

  // llms.txt missing
  if (crawlerResults.llmsTxt && !crawlerResults.llmsTxt.found) {
    recs.push({
      priority: 'high',
      category: 'crawler',
      title: 'Create an llms.txt file to guide AI crawlers',
      description: 'The llms.txt standard allows you to tell AI systems exactly what content to use and how to represent your site. It\'s emerging as the "robots.txt for AI" and early adoption is a competitive advantage.',
      fix: `Create /llms.txt at your domain root with this structure:\n\n# Your Site Name\n\n> Brief description of your site and what it does.\n\n## Key Pages\n- [Homepage](https://yoursite.com/): Main site description\n- [About](https://yoursite.com/about): Company information\n\n## Documentation\n- [Docs](https://yoursite.com/docs): Technical documentation`,
      estimatedImpact: 12,
      effort: 'medium',
      pageTypes: ['all'],
      scope: 'site',
      siteResource: '/llms.txt'
    });
  } else if (crawlerResults.llmsTxt && crawlerResults.llmsTxt.found && crawlerResults.llmsTxt.issues?.length > 0) {
    recs.push({
      priority: 'quick_win',
      category: 'crawler',
      title: `Fix ${crawlerResults.llmsTxt.issues.length} issue(s) in your llms.txt file`,
      description: `Your llms.txt file exists but has validation issues: ${crawlerResults.llmsTxt.issues.join('; ')}`,
      fix: `Fix these issues in your llms.txt:\n${crawlerResults.llmsTxt.issues.map(i => `- ${i}`).join('\n')}`,
      estimatedImpact: 5,
      effort: 'low',
      pageTypes: ['all'],
      scope: 'site',
      siteResource: '/llms.txt'
    });
  }

  // Sitemap issues
  if (crawlerResults.sitemap) {
    if (!crawlerResults.sitemap.found) {
      recs.push({
        priority: 'high',
        category: 'crawler',
        title: 'Create an XML sitemap',
        description: 'No XML sitemap was found (checked robots.txt, /sitemap.xml and /sitemap_index.xml). A sitemap helps AI crawlers and search engines discover all your pages efficiently.',
        fix: 'Generate an XML sitemap and submit it at /sitemap.xml. Add a reference in robots.txt:\n\nSitemap: https://yoursite.com/sitemap.xml',
        estimatedImpact: 8,
        effort: 'medium',
        pageTypes: ['all'],
        scope: 'site',
        siteResource: '/sitemap.xml'
      });
    } else if (crawlerResults.sitemap.currentPageIncluded === false) {
      recs.push({
        priority: 'quick_win',
        category: 'crawler',
        title: 'Add current page URL to your XML sitemap',
        description: 'Your sitemap was found and fully checked, but neither this URL nor its canonical URL is listed in it. This page may not be crawled efficiently by AI search engines.',
        fix: 'Add this page\'s canonical URL to your XML sitemap.',
        estimatedImpact: 4,
        effort: 'low',
        pageTypes: ['all'],
        scope: 'site',
        siteResource: '/sitemap.xml'
      });
    }
  }
}

// ─── Schema Recommendations ───────────────────────────────────────────────────

function collectSchemaRecs(schemaResults, recs, pageData, pageType) {
  if (!schemaResults) return;

  const blocks = schemaResults.blocks || schemaResults.found || [];

  // ── Missing required schemas ───────────────────────────────────────────────
  const criticalMissing = (schemaResults.missing || []).filter(m => m.impact === 'high');
  criticalMissing.forEach(missing => {
    // FAQPage schema should only be recommended when the page is actually a
    // faq_page. Question-style headings and <details> elements appear on many
    // non-FAQ page types (news homepages, support pages) and would produce false
    // positives if this rec fired unconditionally.
    if (missing.type === 'FAQPage' && pageType !== 'faq_page') return;

    const template = generateSchemaTemplate(missing.type, pageData);
    recs.push({
      id: `schema_missing_required_${missing.type}`,
      priority: 'critical',
      category: 'schema',
      title: `Add missing ${missing.type} schema`,
      description: missing.reason,
      fix: template
        ? `Add the following JSON-LD to your page's <head>:\n\n\`\`\`json\n${JSON.stringify(template, null, 2)}\n\`\`\``
        : `Add ${missing.type} JSON-LD schema to your page's <head> section.`,
      estimatedImpact: 15,
      effort: 'medium',
      pageTypes: ['all'],
      schemaType: missing.type,
      schemaTemplate: template
    });
  });

  // ── Missing recommended schemas ────────────────────────────────────────────
  const recommendedMissing = (schemaResults.missing || []).filter(m => m.impact === 'medium');
  recommendedMissing.slice(0, 3).forEach(missing => {
    // BreadcrumbList is semantically meaningless on the homepage — the homepage
    // is the breadcrumb root; there is nothing to navigate back to.
    if (missing.type === 'BreadcrumbList' && pageType === 'homepage') return;
    // FAQPage schema is only proactively recommended on actual faq_page types.
    // It appears in the recommended list for blog_article, product_page, and
    // service_page but surfacing it there generates noise on non-FAQ content.
    if (missing.type === 'FAQPage' && pageType !== 'faq_page') return;

    const template = generateSchemaTemplate(missing.type, pageData);
    recs.push({
      id: `schema_missing_recommended_${missing.type}`,
      priority: 'high',
      category: 'schema',
      title: `Add recommended ${missing.type} schema`,
      description: missing.reason,
      fix: template
        ? `Add to your page's <head>:\n\n\`\`\`json\n${JSON.stringify(template, null, 2)}\n\`\`\``
        : `Add ${missing.type} JSON-LD schema to improve AI understanding.`,
      estimatedImpact: 8,
      effort: 'medium',
      pageTypes: ['all'],
      schemaType: missing.type,
      schemaTemplate: template
    });
  });

  // ── Invalid schemas (structural errors) ───────────────────────────────────
  // Schema on the wrong page type gets a "remove misplaced schema" rec instead;
  // telling the user to fix errors in markup they should delete is noise.
  const invalidBlocks = blocks.filter(s =>
    s.status === 'invalid' && !s.type.startsWith('__') && s.errors?.length > 0 &&
    s.placement !== 'inappropriate'
  );
  invalidBlocks.forEach(schema => {
    recs.push({
      id: `schema_invalid_${schema.type}`,
      priority: 'high',
      category: 'schema',
      title: `Fix ${schema.errors.length} error(s) in your ${schema.type} schema`,
      description: `Your ${schema.type} schema has validation errors that may prevent AI systems from using it:\n${schema.errors.join('\n')}`,
      fix: `Fix these issues in your ${schema.type} JSON-LD:\n${schema.errors.map(e => `- ${e}`).join('\n')}`,
      estimatedImpact: 10,
      effort: 'low',
      pageTypes: ['all']
    });
  });

  // ── Valid-incomplete: add richReady properties ─────────────────────────────
  const incompleteBlocks = blocks.filter(s =>
    s.status === 'valid_incomplete' && !s.type.startsWith('__') &&
    s.missingRichProperties?.length > 0
  );
  if (incompleteBlocks.length > 0) {
    const top = incompleteBlocks[0];
    const props = top.missingRichProperties.slice(0, 5);
    // Organization schema describes the whole brand — fixing it once improves
    // every page that inherits it (typically via a sitewide JSON-LD template).
    const isOrgSchema = ['Organization', 'LocalBusiness', 'Corporation', 'NGO'].includes(top.type);
    recs.push({
      id: `schema_valid_incomplete_${top.type}`,
      priority: 'quick_win',
      category: 'schema',
      title: `Enrich ${top.type} schema for rich result eligibility`,
      description: `Your ${top.type} schema is structurally valid but missing ${props.length} propert${props.length === 1 ? 'y' : 'ies'} needed for Google rich results and AI citations: ${props.join(', ')}.`,
      fix: `Add these properties to your ${top.type} schema:\n${props.map(p => `  "${p}": "..."`).join('\n')}`,
      estimatedImpact: 7,
      effort: 'low',
      pageTypes: ['all'],
      ...(isOrgSchema ? { scope: 'site', siteResource: 'Organization schema' } : {})
    });
  }

  // ── Inappropriate schema placement ────────────────────────────────────────
  const inappropriateBlocks = blocks.filter(s =>
    s.placement === 'inappropriate' && !s.type.startsWith('__')
  );
  if (inappropriateBlocks.length > 0) {
    const types = [...new Set(inappropriateBlocks.map(s => s.type))].join(', ');
    recs.push({
      id: 'schema_inappropriate_placement',
      priority: 'high',
      category: 'schema',
      title: `Remove misplaced schema type${inappropriateBlocks.length > 1 ? 's' : ''}: ${types}`,
      description: `${types} schema ${inappropriateBlocks.length > 1 ? 'types are' : 'is'} not appropriate for this page type. Mismatched schema confuses AI indexers about what the page is about and can suppress rich results.`,
      fix: `Remove the ${types} JSON-LD block${inappropriateBlocks.length > 1 ? 's' : ''} from this page. Replace with the schema type recommended for this page type (see Schema tab for suggestions).`,
      estimatedImpact: 8,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  // ── Graph integrity issues ─────────────────────────────────────────────────
  const brokenRefs = (schemaResults.graphIssues || []).filter(i => i.type === 'broken_reference');
  if (brokenRefs.length > 0) {
    recs.push({
      id: 'schema_broken_reference',
      priority: 'high',
      category: 'schema',
      title: `Fix ${brokenRefs.length} broken @id reference${brokenRefs.length > 1 ? 's' : ''} in JSON-LD`,
      description: `Your schema graph references ${brokenRefs.length} @id value${brokenRefs.length > 1 ? 's' : ''} that are never defined on this page. AI indexers that walk your schema graph will silently fail on these references.`,
      fix: `Check these @id references and either define the referenced entity on the page or remove the reference:\n${brokenRefs.map(i => `- ${i.id}`).join('\n')}`,
      estimatedImpact: 6,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  const dupIds = (schemaResults.graphIssues || []).filter(i => i.type === 'duplicate_id');
  if (dupIds.length > 0) {
    recs.push({
      id: 'schema_duplicate_id',
      priority: 'quick_win',
      category: 'schema',
      title: `Fix ${dupIds.length} duplicate @id declaration${dupIds.length > 1 ? 's' : ''}`,
      description: `The same @id string is declared in multiple schema blocks: ${dupIds.map(i => i.id).join(', ')}. Duplicate @ids create ambiguity in your schema graph.`,
      fix: `Give each entity a unique @id, or merge the duplicate blocks into one:\n${dupIds.map(i => `- "${i.id}" appears more than once`).join('\n')}`,
      estimatedImpact: 4,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  // recIsolatedEntity — Person/Organization with fragment @id never referenced
  const isolatedEntities = (schemaResults.graphIssues || []).filter(i => i.type === 'isolated_entity');
  if (isolatedEntities.length > 0) {
    const first = isolatedEntities[0];
    recs.push({
      id: 'schema_isolated_entity',
      priority: 'quick_win',
      category: 'schema',
      title: `Link isolated ${first.schemaType} entity "${first.id}" into the schema graph`,
      description: `Your ${first.schemaType} entity defines @id "${first.id}" but no other schema block references it. Isolated entities don't contribute to your schema graph — AI indexers ignore unreachable nodes.`,
      fix: `Reference this entity from the appropriate property on your main schema block.\nFor example, if this is an author: add "author": { "@id": "${first.id}" } to your Article/BlogPosting schema.\nIf it's your publisher/brand Organization, add "publisher": { "@id": "${first.id}" }.`,
      estimatedImpact: 5,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  // ── Consistency issues ─────────────────────────────────────────────────────

  // recMultipleServiceEntities — ≥3 Service schemas on a homepage
  const multipleServices = (schemaResults.consistencyIssues || []).filter(i => i.type === 'multiple_service_entities');
  if (multipleServices.length > 0) {
    const { count } = multipleServices[0];
    recs.push({
      id: 'schema_multiple_service_entities',
      priority: 'high',
      category: 'schema',
      title: `Consolidate ${count} Service schemas — homepage should use Organization instead`,
      description: `${count} separate Service schema blocks on the homepage dilute the Organization/WebSite signal that AI indexers expect on a homepage. This pattern (one Service block per service card) typically originates from a page-builder template and confuses crawlers about what type of page this is.`,
      fix: `Remove the individual Service JSON-LD blocks from the homepage. Instead:\n1. Add your services as a hasOfferCatalog on your Organization schema:\n   "hasOfferCatalog": { "@type": "OfferCatalog", "name": "Our Services" }\n2. Or create dedicated service sub-pages and let each carry its own Service schema.`,
      estimatedImpact: 9,
      effort: 'medium',
      pageTypes: ['homepage']
    });
  }

  // recPhoneCountryMismatch
  const phoneMismatch = (schemaResults.consistencyIssues || []).filter(i => i.type === 'phone_country_mismatch');
  if (phoneMismatch.length > 0) {
    recs.push({
      id: 'schema_phone_country_mismatch',
      priority: 'high',
      category: 'schema',
      title: 'Fix phone country code mismatch across schema blocks',
      description: phoneMismatch[0].detail + '. Mixed country codes in your schema tell AI systems your contact data is inconsistent, reducing trust score.',
      fix: `Ensure all telephone properties use the same country code format. Found:\n${(phoneMismatch[0].values || []).map(v => `- ${v}`).join('\n')}`,
      estimatedImpact: 6,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  // NAP (name, address, phone) consistency for local businesses
  const napIssues = (schemaResults.consistencyIssues || []).filter(i => i.type.startsWith('nap_'));
  if (napIssues.length > 0) {
    recs.push({
      id: 'schema_nap_consistency',
      priority: 'high',
      category: 'schema',
      title: `Make your LocalBusiness NAP match the page (${napIssues.length} issue${napIssues.length > 1 ? 's' : ''})`,
      description: 'Local AI answers and map results rely on consistent Name, Address and Phone. Structured data that does not match visible page content can be ignored.',
      fix: napIssues.map(i => `- ${i.detail}`).join('\n'),
      estimatedImpact: 7,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  const urlMismatch = (schemaResults.consistencyIssues || []).filter(i => i.type === 'url_domain_mismatch');
  if (urlMismatch.length > 0) {
    recs.push({
      id: 'schema_url_domain_mismatch',
      priority: 'high',
      category: 'schema',
      title: 'Fix URL domain mismatch across schema blocks',
      description: urlMismatch[0].detail + '. Schema blocks pointing to different domains suggest copy-paste errors that confuse AI crawlers.',
      fix: `Update all schema url properties to use your canonical domain. Found:\n${(urlMismatch[0].values || []).map(v => `- ${v}`).join('\n')}`,
      estimatedImpact: 6,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  // recSchemaUrlMismatch — page-type schema embedded on the wrong page
  // e.g. ContactPage schema sitting on the homepage because the CMS template
  // never updates @type.  Priority is high: it blocks rich results for the
  // correct page entirely.
  const schemaPageMismatches = (schemaResults.consistencyIssues || [])
    .filter(i => i.type === 'schema_url_mismatch');
  schemaPageMismatches.forEach(issue => {
    recs.push({
      id: `schema_url_mismatch_${issue.schemaType}`,
      priority: 'high',
      category: 'schema',
      title: `${issue.schemaType} schema is on the wrong page`,
      description: issue.detail,
      fix: `Either move this ${issue.schemaType} JSON-LD block to ${issue.schemaUrl}, or change @type to WebPage if it is meant to describe the current page.`,
      estimatedImpact: 10,
      effort: 'low',
      pageTypes: ['all']
    });
  });

  // ── Plausibility issues ────────────────────────────────────────────────────

  // recTemplateDefaultHours
  const defaultHours = (schemaResults.plausibilityIssues || []).filter(i => i.type === 'template_default_hours');
  if (defaultHours.length > 0) {
    recs.push({
      id: 'schema_template_default_hours',
      priority: 'high',
      category: 'schema',
      title: 'Update placeholder opening hours in schema',
      description: defaultHours[0].detail + '. Placeholder values in production schema are a common trust signal failure that AI systems and Google may penalize.',
      fix: 'Replace the 00:00-12:00 placeholder with your actual business hours.\nExample format: "Mo-Fr 09:00-17:00", "Sa 10:00-15:00", "Su Closed"',
      estimatedImpact: 9,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  const futureDates = (schemaResults.plausibilityIssues || []).filter(i =>
    ['future_founding_date', 'future_published'].includes(i.type)
  );
  if (futureDates.length > 0) {
    const d = futureDates[0];
    recs.push({
      id: `schema_${d.type}`,
      priority: 'quick_win',
      category: 'schema',
      title: `Fix future date in ${d.schemaType} schema`,
      description: d.detail,
      fix: `Update the ${d.type === 'future_founding_date' ? 'foundingDate' : 'datePublished'} property in your ${d.schemaType} schema to the correct past or current date.`,
      estimatedImpact: 4,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  const badRatings = (schemaResults.plausibilityIssues || []).filter(i =>
    ['rating_out_of_bounds', 'suspicious_rating'].includes(i.type)
  );
  if (badRatings.length > 0) {
    const r = badRatings[0];
    recs.push({
      id: `schema_${r.type}`,
      priority: r.type === 'rating_out_of_bounds' ? 'high' : 'quick_win',
      category: 'schema',
      title: `Fix ${r.type === 'rating_out_of_bounds' ? 'invalid' : 'suspicious'} rating value in ${r.schemaType} schema`,
      description: r.detail,
      fix: r.type === 'rating_out_of_bounds'
        ? `Ensure ratingValue is between worstRating and bestRating in your ${r.schemaType} schema. Current value: ${r.value}`
        : `Accumulate more genuine reviews before publishing a perfect rating schema. Google may suppress rich results for schemas with a perfect score and < 2 reviews.`,
      estimatedImpact: r.type === 'rating_out_of_bounds' ? 8 : 3,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  const pastEvents = (schemaResults.plausibilityIssues || []).filter(i => i.type === 'past_event_no_end');
  if (pastEvents.length > 0) {
    const e = pastEvents[0];
    recs.push({
      id: 'schema_past_event_no_end',
      priority: 'quick_win',
      category: 'schema',
      title: `Update stale Event schema (startDate "${e.value}" is in the past)`,
      description: e.detail,
      fix: `Either update the Event schema to a future date, or add an endDate and set "eventStatus": "EventCancelled" / "EventPostponed" if the event has concluded. Stale past-event schemas with no endDate may be ignored by Google's event rich results.`,
      estimatedImpact: 4,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  // ── Speakable ──────────────────────────────────────────────────────────────
  if (schemaResults.speakable?.recommendation) {
    recs.push({
      id: 'schema_speakable',
      priority: 'nice_to_have',
      category: 'schema',
      title: 'Add Speakable schema markup',
      description: schemaResults.speakable.recommendation,
      fix: `Add Speakable schema to key content sections:\n\`\`\`json\n{\n  "@context": "https://schema.org",\n  "@type": "WebPage",\n  "speakable": {\n    "@type": "SpeakableSpecification",\n    "cssSelector": ["h1", ".article-intro", "h2"]\n  }\n}\n\`\`\``,
      estimatedImpact: 3,
      effort: 'low',
      pageTypes: ['blog_article', 'faq_page', 'homepage']
    });
  }

  // ── Defensive coverage warning ─────────────────────────────────────────────
  // Fires in the console if any detected issue type is not represented by a rec.
  // Use this to catch gaps early when adding new issue types to schemaAnalyzer.
  const generatedIds = new Set(recs.map(r => r.id).filter(Boolean));
  const allIssueTypes = [
    ...(schemaResults.graphIssues       || []).map(i => i.type),
    ...(schemaResults.consistencyIssues  || []).map(i => i.type),
    ...(schemaResults.plausibilityIssues || []).map(i => i.type),
    ...(schemaResults.blocks || []).flatMap(b => [
      ...(b.graphIssues       || []).map(i => i.type),
      ...(b.consistencyIssues  || []).map(i => i.type),
      ...(b.plausibilityIssues || []).map(i => i.type)
    ])
  ];
  const unmapped = [...new Set(allIssueTypes)].filter(
    t => !Array.from(generatedIds).some(id => id.includes(t))
  );
  if (unmapped.length > 0) {
    console.warn('[GEO Lens] Issue types detected but not surfaced in Action Plan:', unmapped);
  }
}

// ─── Content Recommendations ──────────────────────────────────────────────────

function collectContentRecs(contentResults, recs, pageType, schemaResults) {
  if (!contentResults) return;

  // Heading issues — priority and impact are calibrated against the heading score
  // so that a soft "no H1 but title signal present" warning on a homepage doesn't
  // float to the top of the action plan alongside genuine structural failures.
  if (contentResults.headingHierarchy?.issues?.length > 0) {
    const hScore = contentResults.headingHierarchy.score;
    let headingPriority, headingImpact;

    if (hScore >= 80) {
      // Soft case: page has strong title/og-title signal compensating for no H1
      headingPriority = 'nice_to_have';
      headingImpact = 2;
    } else if (hScore >= 60) {
      headingPriority = 'quick_win';
      headingImpact = 5;
    } else {
      // Hard case: genuinely missing or broken heading structure
      headingPriority = contentResults.headingHierarchy.h1Count === 0 ? 'critical' : 'high';
      headingImpact = 15;
    }

    recs.push({
      priority: headingPriority,
      category: 'content',
      title: `Fix heading structure: ${contentResults.headingHierarchy.issues[0]}`,
      description: `Proper heading hierarchy is critical for AI content extraction. AI systems use headings to understand your content structure and generate summaries.`,
      fix: contentResults.headingHierarchy.issues.map(i => `- ${i}`).join('\n'),
      estimatedImpact: headingImpact,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  // Word count issues
  const wc = contentResults.wordCount;
  if (wc && (wc.status === 'too_thin' || wc.status === 'thin')) {
    recs.push({
      priority: wc.status === 'too_thin' ? 'high' : 'quick_win',
      category: 'content',
      title: `Increase content depth (currently ${wc.count} words, ideal: ${wc.benchmark})`,
      description: `Thin content is less likely to be cited by AI systems. Pages with comprehensive coverage are significantly more likely to appear in AI-generated answers.`,
      fix: `Expand your content to at least ${wc.min} words. Add:\n- Detailed explanations of key concepts\n- FAQ section addressing common questions\n- Examples and case studies\n- Step-by-step instructions where applicable`,
      estimatedImpact: wc.status === 'too_thin' ? 12 : 6,
      effort: 'high',
      pageTypes: ['all']
    });
  }

  // Direct answer — only surfaces for pages where an opening definition is a
  // natural editorial pattern (blog articles and about pages), and never on
  // news pages where a definition lede is not a standard journalistic format.
  const isNewsForContent = (schemaResults?.found || []).some(b =>
    b.type === 'NewsArticle' || b.type === 'NewsMediaOrganization'
  );
  if (contentResults.directAnswer?.score < 50 &&
      isCheckApplicable('content_definition_first_para', pageType) &&
      !isNewsForContent) {
    recs.push({
      priority: 'quick_win',
      category: 'content',
      title: 'Open with a direct definition in the first paragraph',
      description: 'AI systems extract definitions from the first paragraph for featured snippets and AI Overviews. Starting with "[Topic] is…" dramatically increases the chance of being cited.',
      fix: 'Rewrite your opening paragraph to start with a clear definition:\n"[Your Topic] is a [definition]. It helps [audience] to [benefit]."\n\nExample: "Schema markup is a form of structured data that helps search engines and AI systems understand your page content more accurately."',
      estimatedImpact: 8,
      effort: 'low',
      pageTypes: ['blog_article', 'about_page']
    });
  }

  // Semantic HTML issues
  if (contentResults.semanticHTML?.issues?.length > 0) {
    const topIssues = contentResults.semanticHTML.issues.slice(0, 3);
    recs.push({
      priority: 'quick_win',
      category: 'content',
      title: `Improve semantic HTML structure (${topIssues.length} issue${topIssues.length > 1 ? 's' : ''})`,
      description: 'Semantic HTML elements help AI systems identify and extract content accurately.',
      fix: topIssues.map(i => `- ${i}`).join('\n'),
      estimatedImpact: 6,
      effort: 'medium',
      pageTypes: ['all']
    });
  }

  // Image issues
  if (contentResults.images?.issues?.length > 0) {
    recs.push({
      priority: 'quick_win',
      category: 'content',
      title: `Fix image optimization (${contentResults.images.issues[0]})`,
      description: 'Image alt text helps AI systems understand visual content and improves accessibility and indexing.',
      fix: contentResults.images.issues.map(i => `- ${i}`).join('\n'),
      estimatedImpact: 5,
      effort: 'low',
      pageTypes: ['all']
    });
  }

  // Internal links
  if (contentResults.internalLinks?.count === 0) {
    recs.push({
      priority: 'quick_win',
      category: 'content',
      title: 'Add internal links with descriptive anchor text',
      description: 'Internal links with descriptive anchor text help AI systems understand your site structure and content relationships.',
      fix: 'Add 3-5 internal links in your main content using descriptive anchor text that describes the destination page (not "click here" or "read more").',
      estimatedImpact: 5,
      effort: 'low',
      pageTypes: ['all']
    });
  }
}

// ─── E-E-A-T Recommendations ──────────────────────────────────────────────────

function collectEEATRecs(eeatResults, recs) {
  if (!eeatResults) return;

  const allIssues = [
    ...(eeatResults.author?.issues || []).map(i => ({ issue: i, score: eeatResults.author?.score || 0, weight: 0.25 })),
    ...(eeatResults.dates?.issues || []).map(i => ({ issue: i, score: eeatResults.dates?.score || 0, weight: 0.20 })),
    ...(eeatResults.organization?.issues || []).map(i => ({ issue: i, score: eeatResults.organization?.score || 0, weight: 0.20 })),
    ...(eeatResults.trust?.issues || []).map(i => ({ issue: i, score: eeatResults.trust?.score || 0, weight: 0.20 })),
    ...(eeatResults.experience?.issues || []).map(i => ({ issue: i, score: eeatResults.experience?.score || 0, weight: 0.15 }))
  ];

  // Group into one high-priority rec if E-E-A-T is poor
  if (eeatResults.overallScore < 50) {
    const topIssues = allIssues.sort((a, b) => a.score - b.score).slice(0, 5);
    recs.push({
      priority: 'high',
      category: 'eeat',
      title: `Improve E-E-A-T signals (${5 - topIssues.length + topIssues.length} issues found)`,
      description: 'E-E-A-T (Experience, Expertise, Authoritativeness, Trustworthiness) signals are critical factors AI systems use when deciding whether to cite your content.',
      fix: topIssues.map(i => `- ${i.issue}`).join('\n'),
      estimatedImpact: 10,
      effort: 'medium',
      pageTypes: ['all']
    });
  } else {
    // Individual recommendations for specific issues
    const highValueIssues = allIssues
      .filter(i => i.score < 60)
      .slice(0, 3);

    highValueIssues.forEach(({ issue }) => {
      recs.push({
        priority: 'quick_win',
        category: 'eeat',
        title: issue.slice(0, 80),
        description: issue,
        fix: 'See E-E-A-T details tab for specifics.',
        estimatedImpact: 4,
        effort: 'medium',
        pageTypes: ['all']
      });
    });
  }

  // HTTPS critical issue
  if (eeatResults.trust && !eeatResults.trust.https) {
    recs.push({
      priority: 'critical',
      category: 'eeat',
      title: 'Switch to HTTPS immediately',
      description: 'Your page is served over HTTP (not HTTPS). This is a critical trust failure that will cause AI systems and search engines to de-prioritize your content.',
      fix: '1. Obtain an SSL certificate (free via Let\'s Encrypt)\n2. Configure your server to serve HTTPS\n3. Set up 301 redirects from HTTP to HTTPS\n4. Update your canonical URL and sitemap',
      estimatedImpact: 25,
      effort: 'high',
      pageTypes: ['all']
    });
  }
}

// ─── Answer Format Recommendations ───────────────────────────────────────────

function collectAnswerFormatRecs(answerFormatResults, recs, schemaResults, pageType) {
  if (!answerFormatResults) return;

  // Summary / Key Takeaways — blog articles only.
  // The checker already returns notApplicable for other types (score: 50,
  // recommendation: null), so this guard is a belt-and-suspenders defence.
  if (answerFormatResults.summary?.recommendation &&
      isCheckApplicable('answerformat_summary_section', pageType)) {
    recs.push({
      priority: 'high',
      category: 'answer_format',
      title: 'Add a "Key Takeaways" or "Summary" section',
      description: 'AI systems frequently extract summary sections when generating answers. A concise "Key Takeaways" block at the top or end of your content dramatically increases the chance of being cited.',
      fix: 'Add a section with a heading like "Key Takeaways", "Summary", "TL;DR", or "In Brief" containing 3-5 bullet points summarizing the main insights. Place it at the top or bottom of your content.',
      estimatedImpact: 10,
      effort: 'low',
      pageTypes: ['blog_article']
    });
  }

  // Definition format — only for page types where an opening definition is
  // editorially natural.  The checker already returns recommendation: null for
  // non-applicable types; this applicability check provides a second gate so
  // the rec cannot leak through if the checker score ever changes.
  // Also suppress on news pages — a definition lede is not standard journalism.
  const isNewsForAnswerFormat = (schemaResults?.found || []).some(b =>
    b.type === 'NewsArticle' || b.type === 'NewsMediaOrganization'
  );
  if (answerFormatResults.definitions?.recommendation &&
      isCheckApplicable('answerformat_direct_definition', pageType) &&
      !isNewsForAnswerFormat) {
    recs.push({
      priority: 'quick_win',
      category: 'answer_format',
      title: 'Open with a direct definition in the first paragraph',
      description: 'AI systems extract opening definitions for featured snippets and AI Overviews. Starting with "[Topic] is…" within the first 60 words significantly increases the chance of being cited.',
      fix: 'Rewrite your opening paragraph to lead with a clear, concise definition:\n"[Your Topic] is [definition]. It helps [audience] to [benefit]."\n\nExample: "Schema markup is a form of structured data that helps search engines and AI systems understand your page content accurately."',
      estimatedImpact: 7,
      effort: 'low',
      pageTypes: ['blog_article', 'faq_page', 'about_page']
    });
  }

  // FAQ schema missing despite Q&A content.
  // Not relevant for about or contact pages — FAQ patterns there are incidental.
  if (answerFormatResults.faq?.found >= 2 && !answerFormatResults.faq?.hasSchema) {
    const hasFAQRec = recs.some(r => r.title?.includes('FAQPage'));
    if (!hasFAQRec) {
      recs.push({
        priority: 'high',
        category: 'answer_format',
        title: `Add FAQPage schema for ${answerFormatResults.faq.found} detected Q&A section(s)`,
        description: 'Your page has FAQ-style content but no FAQPage schema. Adding this schema enables your Q&A content to appear directly in AI-generated answers and voice search results.',
        fix: 'Add FAQPage JSON-LD to your page (use the Schema tab to generate it).',
        estimatedImpact: 12,
        effort: 'medium',
        pageTypes: ['faq_page']
      });
    }
  }
}
