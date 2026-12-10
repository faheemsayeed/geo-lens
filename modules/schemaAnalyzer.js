// GEO Lens — Schema Analyzer v2
// Five-layer semantic auditor: severity tiers, placement, graph integrity,
// cross-block consistency, and data plausibility.

import {
  SCHEMA_REQUIREMENTS, VALID_SCHEMA_TYPES,
  RICH_RESULT_PROPERTIES, SCHEMA_APPROPRIATENESS,
  ID_REFERENCE_PROPERTIES, CDN_DOMAIN_ALLOWLIST, PROPERTY_ALIASES,
  SCHEMA_SUBTYPES, SCHEMA_TYPE_ALIASES, LOCAL_BUSINESS_TYPES
} from '../utils/constants.js';

// ─── Subtype-aware schema presence helpers ────────────────────────────────────

/**
 * Returns true when `actualType` equals `expectedType` OR is a recognised
 * schema.org subtype of it (one level deep via SCHEMA_SUBTYPES).
 * E.g. isTypeOrSubtype('NewsMediaOrganization', 'Organization') → true
 */
export function isTypeOrSubtype(actualType, expectedType) {
  if (actualType === expectedType) return true;
  const subtypes = SCHEMA_SUBTYPES[expectedType] || [];
  return subtypes.includes(actualType);
}

/**
 * Returns true when at least one block in `blocks` satisfies isTypeOrSubtype
 * for the given `expectedType`.
 */
export function hasSchemaOfType(blocks, expectedType) {
  return (blocks || []).some(b => isTypeOrSubtype(b.type, expectedType));
}

/**
 * Analyze all structured data on the page.
 * @param {object} pageData  - From content.js
 * @param {string} pageType  - From pageDetector.js
 * @returns {object} Enriched schema analysis results (backward-compatible)
 */
export function analyzeSchema(pageData, pageType) {
  const { jsonLdBlocks, microdataItems } = pageData;
  const blocks = [];

  // ── Parse JSON-LD ──────────────────────────────────────────────────────────
  if (jsonLdBlocks && jsonLdBlocks.length > 0) {
    jsonLdBlocks.forEach(block => {
      if (block.__parseError) {
        const errMsg = `JSON-LD parse error: ${block.__parseError}`;
        blocks.push(makeErrorBlock('json-ld', block, errMsg));
        return;
      }

      const items = block['@graph'] ? block['@graph'] : [block];
      items.forEach(item => {
        if (!item || typeof item !== 'object') return;
        // ["LocalBusiness", "Plumber"] → one LocalBusiness block shown as Plumber
        const byCanonical = new Map();
        normalizeTypes(item['@type']).forEach(t => {
          const c = canonicalType(t);
          if (!byCanonical.has(c) || byCanonical.get(c) === c) byCanonical.set(c, t);
        });
        [...byCanonical.values()].forEach(originalType => {
          const type      = canonicalType(originalType);
          const severity  = determineSeverity(type, item, pageType);
          const placement = checkPlacement(type, pageType, blocks);
          const built = makeBlock(type, 'json-ld', item, severity, placement);
          if (originalType !== type) built.originalType = originalType;
          blocks.push(built);

          // ProductGroup: hoist hasVariant children as Product blocks so that
          // each variant is individually audited for rich-result completeness.
          // Parent reference is preserved via `parentType` for rec consolidation.
          if (type === 'ProductGroup' && Array.isArray(item.hasVariant)) {
            // Variants given only as a url/@id are references to variant pages
            // (Google's documented pattern for variants on separate URLs), not
            // entities to validate here. Audit at most 10 full variants so a
            // 200-size Shopify product doesn't produce 200 rows.
            const REF_KEYS = new Set(['@type', '@id', 'url', 'sameAs', 'name']);
            const fullVariants = item.hasVariant.filter(v =>
              v && typeof v === 'object' && Object.keys(v).some(k => !REF_KEYS.has(k)));
            // Variants inherit shared properties from the group (Google's
            // ProductGroup model), so validate each one with those merged in.
            const INHERITED = ['description', 'brand', 'image', 'aggregateRating', 'review', 'url', 'manufacturer'];
            const inherited = {};
            INHERITED.forEach(k => { if (item[k] !== undefined) inherited[k] = item[k]; });
            fullVariants.slice(0, 10).forEach(rawVariant => {
              if (!rawVariant || typeof rawVariant !== 'object') return;
              const variant = { ...inherited, ...rawVariant };
              const variantTypes = normalizeTypes(variant['@type']);
              // Default to 'Product' if the variant omits @type (common shorthand)
              const resolvedTypes = variantTypes.length > 0 ? variantTypes : ['Product'];
              resolvedTypes.forEach(vType => {
                const vSeverity  = determineSeverity(vType, variant, pageType);
                const vPlacement = checkPlacement(vType, pageType, blocks);
                const vBlock     = makeBlock(vType, 'json-ld', variant, vSeverity, vPlacement);
                vBlock.parentType = 'ProductGroup';
                blocks.push(vBlock);
              });
            });
          }
        });
      });
    });
  }

  // ── Parse Microdata ────────────────────────────────────────────────────────
  if (microdataItems && microdataItems.length > 0) {
    microdataItems.forEach(item => {
      const type = extractSchemaTypeFromUrl(item.type);
      if (!type) return;
      const flat     = flattenMicrodataProps(item.properties);
      const severity  = determineSeverity(type, flat, pageType);
      const placement = checkPlacement(type, pageType, blocks);
      blocks.push(makeBlock(type, 'microdata', flat, severity, placement));
    });
  }

  // ── Five capability layers ─────────────────────────────────────────────────
  const graphIssues        = checkGraphIntegrity(jsonLdBlocks || []);
  const consistencyIssues  = checkConsistency(blocks, pageData);
  const plausibilityIssues = checkPlausibility(blocks);

  // ── FIX 3: Back-propagate consistency issues to individual blocks ─────────
  // This lets popup.js attach an inline chip to the exact block row without
  // having to re-join against the top-level consistencyIssues array.
  consistencyIssues.forEach(issue => {
    if (issue.type === 'url_domain_mismatch' && issue.affectedSources) {
      blocks.forEach(block => {
        if (block.type.startsWith('__')) return;
        if (issue.affectedSources.includes(block.type) ||
            issue.affectedSources.includes(`${block.type}.mainEntityOfPage`)) {
          block.consistencyIssues.push(issue);
        }
      });
    }
    if (issue.type === 'phone_country_mismatch' && issue.values) {
      blocks.forEach(block => {
        if (block.type.startsWith('__')) return;
        // issue.values entries are formatted as "BlockType: +1 234..."
        if (issue.values.some(v => v.startsWith(block.type + ':'))) {
          block.consistencyIssues.push(issue);
        }
      });
    }
  });

  // Collection-level placement issue: ≥3 Service schemas on a homepage signals
  // a template anti-pattern (copy-paste of service cards with individual schemas).
  // Emitted here rather than inside checkConsistency because it requires both the
  // assembled blocks array AND the pageType, which checkConsistency doesn't receive.
  if (pageType === 'homepage') {
    const svcCount = blocks.filter(b => b.type === 'Service').length;
    if (svcCount >= 3) {
      consistencyIssues.push({
        type: 'multiple_service_entities',
        count: svcCount,
        detail: `${svcCount} Service schemas on the homepage — AI indexers may misclassify this page. Use Organization.hasOfferCatalog or link to dedicated service pages instead`
      });
    }
  }

  // ── Legacy helpers (unchanged external API) ────────────────────────────────
  const foundTypes = new Set(blocks.filter(b => !b.type.startsWith('__')).map(b => b.type));
  // Types nested inside other entities (e.g. BlogPosting.author → Person,
  // Article.publisher → Organization) satisfy "missing schema" checks too.
  const presentTypes = new Set([...foundTypes, ...collectNestedJsonLdTypes(pageData.jsonLdBlocks)]);
  const missing    = detectMissingSchemas(presentTypes, blocks, pageType, pageData);
  const speakable  = checkSpeakable(foundTypes, pageType, pageData);
  const duplicates = findDuplicates(blocks);
  const score      = calculateSchemaScore(
    blocks, missing, pageType, foundTypes,
    graphIssues, consistencyIssues, plausibilityIssues
  );

  // ── Summary ────────────────────────────────────────────────────────────────
  const nonInt = blocks.filter(b => !b.type.startsWith('__'));
  const summary = {
    totalBlocks:   nonInt.length,
    validRich:     nonInt.filter(b => b.status === 'valid_rich').length,
    validIncomplete: nonInt.filter(b => b.status === 'valid_incomplete').length,
    invalid:       nonInt.filter(b => b.status === 'invalid').length,
    appropriate:   nonInt.filter(b => b.placement === 'appropriate').length,
    suboptimal:    nonInt.filter(b => b.placement === 'suboptimal').length,
    inappropriate: nonInt.filter(b => b.placement === 'inappropriate').length
  };

  return {
    blocks,
    graphIssues,
    consistencyIssues,
    plausibilityIssues,
    summary,
    // Backward-compatible aliases so popup.js / actionPlan.js still compile
    found: blocks,
    missing,
    duplicates,
    speakable,
    score,
    pageType
  };
}

// ─── Layer 1: Three-tier severity ─────────────────────────────────────────────

/**
 * Classify a schema block as valid_rich / valid_incomplete / invalid.
 *
 * Tier logic:
 *   invalid          — structural errors (missing required props, bad dates, etc.)
 *   valid_incomplete — structurally valid but missing ≥1 rich-result-ready property
 *   valid_rich       — all required + all richReady properties present
 */
// pageType param is reserved for future page-scoped severity rules;
// not used after Step A (SCHEMA_REQUIREMENTS check) was removed in v2.
function determineSeverity(type, data, pageType) { // eslint-disable-line no-unused-vars
  const errors          = [];
  const warnings        = [];
  const missingRequired = [];

  // Unrecognized type → warning, not error
  if (!VALID_SCHEMA_TYPES.has(type) && !type.startsWith('__')) {
    warnings.push(`"${type}" is not a commonly recognized schema.org type`);
  }

  // Step A (SCHEMA_REQUIREMENTS-based required check) was deleted in v2.
  // RICH_RESULT_PROPERTIES below is the single source of truth for per-block
  // severity.  The old Step A was causing every Service block to be flagged
  // ❌ invalid because service_page.properties.Service.required still listed
  // ['name','description','provider'] — stale from v1 and contradicting the
  // updated RICH_RESULT_PROPERTIES.Service.required = ['serviceType'].

  // Type-specific structural validations
  if (['Article', 'BlogPosting', 'NewsArticle', 'TechArticle'].includes(type)) {
    if (data.datePublished && !isValidDate(data.datePublished)) {
      errors.push(`"datePublished" is not a valid ISO 8601 date`);
    }
    if (data.dateModified && !isValidDate(data.dateModified)) {
      warnings.push(`"dateModified" is not a valid ISO 8601 date`);
    }
  }

  if (type === 'Product' && data.offers) {
    const offers = Array.isArray(data.offers) ? data.offers : [data.offers];
    offers.forEach(offer => {
      if (typeof offer === 'object' && offer !== null) {
        if (!offer.price && !offer.priceRange)
          errors.push('Product Offer is missing "price"');
        if (!offer.priceCurrency)
          errors.push('Product Offer is missing "priceCurrency"');
      }
    });
  }

  if (type === 'FAQPage' && data.mainEntity) {
    const qas = Array.isArray(data.mainEntity) ? data.mainEntity : [data.mainEntity];
    const bad = qas.filter(qa => !qa.name || !qa.acceptedAnswer);
    if (bad.length > 0)
      errors.push(`${bad.length} FAQ question(s) missing "name" or "acceptedAnswer"`);
  }

  // Rich-result readiness (Google's stricter required set)
  const richReqs = RICH_RESULT_PROPERTIES[type];
  let missingRichProperties = [];

  if (richReqs) {
    // Google-required props that aren't already caught by structural check
    richReqs.required.forEach(prop => {
      // Service-area businesses (plumbers, HVAC, cleaners) often hide their
      // address and declare areaServed instead, which Google accepts.
      if (type === 'LocalBusiness' && prop === 'address' && hasProperty(data, 'areaServed')) return;
      if (!hasProperty(data, prop) && !errors.some(e => e.includes(`"${prop}"`))) {
        missingRequired.push(prop);
        errors.push(`Missing required property: "${prop}"`);
      }
    });
    // richReady props (enrich without invalidating)
    missingRichProperties = richReqs.richReady.filter(p => !hasProperty(data, p));
  }

  const status = errors.length > 0
    ? 'invalid'
    : missingRichProperties.length > 0
      ? 'valid_incomplete'
      : 'valid_rich';

  return { status, missingRichProperties, errors, warnings, missingRequired, missingRecommended: [] };
}

// ─── Layer 2: Placement appropriateness ───────────────────────────────────────

/**
 * Decide whether a schema type is appropriate, suboptimal, or inappropriate
 * for the current page type.
 *
 * Special rule: ≥3 Service schemas on a homepage is inappropriate — this is the
 * classic "copy-paste every service card" template anti-pattern that dilutes
 * the homepage's Organisation/WebSite signal.
 *
 * @param {string}   type          - Schema type being evaluated
 * @param {string}   pageType      - Detected/overridden page type
 * @param {object[]} existingBlocks - Blocks already added (for the Service count rule)
 */
function checkPlacement(type, pageType, existingBlocks) {
  if (type === 'Service' && pageType === 'homepage') {
    const serviceCount = existingBlocks.filter(b => b.type === 'Service').length;
    if (serviceCount >= 2) return 'inappropriate';
  }

  const tier = SCHEMA_APPROPRIATENESS[pageType] || SCHEMA_APPROPRIATENESS.generic;
  if (tier.rich_result_host.includes(type)) return 'appropriate';
  if (tier.suboptimal.includes(type))       return 'suboptimal';
  if (tier.inappropriate.includes(type))    return 'inappropriate';
  return 'appropriate'; // unlisted types don't get flagged
}

// ─── Layer 3: Graph integrity ──────────────────────────────────────────────────

/**
 * Walk raw JSON-LD blocks to detect @id problems:
 *   duplicate_id      — same @id string defined in ≥2 nodes
 *   broken_reference  — an @id value used in a reference property but never defined
 *   isolated_entity   — a Person/Organization with a fragment @id that is never
 *                       referenced by any other node (typical copy-paste schema
 *                       where the author entity was defined but never linked from
 *                       the Article's author property)
 *
 * Only fragment @ids (starting with "#") are checked for isolation — full-URL
 * canonical identifiers are legitimate standalone entities.
 */
function checkGraphIntegrity(jsonLdBlocks) {
  const definedIds    = new Map(); // id → first-seen @type
  const seenIds       = new Set(); // for duplicate detection
  const dupIds        = new Set();
  const referencedIds = new Set();
  const issues        = [];

  function walk(obj) {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) { obj.forEach(walk); return; }

    const id = obj['@id'];
    // A bare reference such as {"@id": "#org"} points at a node; it does not
    // declare one. Only nodes with other properties count as declarations.
    // Yoast-style references also carry a name: {"name": "Jane", "@id": "#person"}.
    // A node without @type is treated as a reference.
    const isReferenceOnly = !obj['@type'] || Object.keys(obj).every(k => k === '@id');
    // A "stub" ({"@type": "Plumber", "@id": "#x"} or with just name/url) points at a
    // node defined elsewhere; only nodes with real properties count toward duplicates.
    const STUB_KEYS = new Set(['@id', '@type', 'name', 'url', 'sameAs', '@context']);
    const isSubstantive = Object.keys(obj).some(k => !STUB_KEYS.has(k));
    if (typeof id === 'string' && id && !isReferenceOnly) {
      if (isSubstantive) {
        if (seenIds.has(id) && !dupIds.has(id)) {
          dupIds.add(id);
          issues.push({
            type: 'duplicate_id',
            id,
            detail: `@id "${id}" is declared in more than one schema block`
          });
        }
        seenIds.add(id);
      }
      if (!definedIds.has(id)) {
        const types = normalizeTypes(obj['@type']);
        definedIds.set(id, types[0] || 'unknown');
      }
    }

    // Collect referenced @ids from known reference properties
    ID_REFERENCE_PROPERTIES.forEach(prop => {
      const val = obj[prop];
      if (!val) return;
      const refs = Array.isArray(val) ? val : [val];
      refs.forEach(ref => {
        if (ref && typeof ref === 'object' && typeof ref['@id'] === 'string' && ref['@id']) {
          referencedIds.add(ref['@id']);
        }
      });
    });

    // Recurse into all child objects
    Object.values(obj).forEach(v => {
      if (v && typeof v === 'object') walk(v);
    });
  }

  jsonLdBlocks.forEach(block => {
    if (!block.__parseError) walk(block);
  });

  // Broken references — referenced @id never defined
  referencedIds.forEach(id => {
    if (!definedIds.has(id)) {
      issues.push({
        type: 'broken_reference',
        id,
        detail: `Referenced @id "${id}" is not defined in any schema block on this page`
      });
    }
  });

  // Isolated entities — fragment @id of a "linking" type that is never referenced.
  // Scoped to Person and Organization only; root page types (WebSite, Article, etc.)
  // legitimately stand alone without being referenced.
  const linkingTypes = new Set(['Person', 'Organization', 'LocalBusiness']);
  definedIds.forEach((type, id) => {
    if (
      linkingTypes.has(type) &&
      !referencedIds.has(id) &&
      id.startsWith('#')          // only fragment identifiers — not full canonical URLs
    ) {
      issues.push({
        type: 'isolated_entity',
        id,
        schemaType: type,
        detail: `${type} entity "${id}" has an @id but is never referenced by other schema blocks — link it via author, publisher, or provider to activate it in the schema graph`
      });
    }
  });

  return issues;
}

// ─── Layer 4: Cross-block consistency ─────────────────────────────────────────

/**
 * Detect conflicts across schema blocks:
 *   phone_country_mismatch — phone numbers use different international dialling codes
 *   url_domain_mismatch    — `url` / `mainEntityOfPage` properties point to different
 *                            hostnames across page-type schema blocks
 *   schema_url_mismatch    — schema `url` describes a different page than the one it
 *                            is embedded on (e.g. ContactPage schema on the homepage)
 *
 * Only collect URL properties that should be on-domain for the entity type.
 * Person.url, Organization.url can legitimately point to external profiles
 * (LinkedIn, Wikipedia, etc.) — cross-domain is expected for those types.
 */
function checkConsistency(blocks, pageData) {
  // Types whose `url` property is expected to match the site's own domain.
  // Person / Organization / LocalBusiness `url` can legitimately be an external
  // profile (LinkedIn, Wikipedia, etc.) — do NOT include those types here.
  const URL_ON_DOMAIN_TYPES = new Set([
    'WebPage', 'Article', 'BlogPosting', 'NewsArticle', 'Product',
    'ContactPage', 'AboutPage', 'FAQPage', 'CollectionPage', 'Recipe',
    'Event', 'HowTo', 'JobPosting', 'Course'
  ]);

  // Types whose `url` describes a specific named page; flagged when the schema
  // is embedded on a different page than the one it describes.
  const URL_SENSITIVE_TYPES = new Set([
    'ContactPage', 'AboutPage', 'FAQPage', 'CollectionPage'
  ]);

  const issues = [];
  const phones = [];
  const urls   = [];

  blocks.forEach(block => {
    if (block.type.startsWith('__')) return;
    const d = block.raw || {};

    if (d.telephone) phones.push({ value: String(d.telephone), source: block.type });
    if (d.phone)     phones.push({ value: String(d.phone),     source: block.type });

    // Only collect `url` for types where it is expected to be on-domain.
    // Person / Organization / LocalBusiness url can legitimately point to an
    // external profile — collecting those would produce false-positive mismatches.
    if (d.url && typeof d.url === 'string' && URL_ON_DOMAIN_TYPES.has(block.type))
      urls.push({ value: d.url, source: block.type });
    if (d.mainEntityOfPage && typeof d.mainEntityOfPage === 'string')
      urls.push({ value: d.mainEntityOfPage, source: `${block.type}.mainEntityOfPage` });

    // ContactPoint sub-objects
    const cps = d.contactPoint
      ? (Array.isArray(d.contactPoint) ? d.contactPoint : [d.contactPoint])
      : [];
    cps.forEach(cp => {
      if (cp && cp.telephone)
        phones.push({ value: String(cp.telephone), source: `${block.type}.contactPoint` });
    });
  });

  // ── Phone country code check ───────────────────────────────────────────────
  // Companies with offices in several countries legitimately list several
  // country codes; only check when the markup describes one country (or none).
  const countries = new Set();
  const collectCountries = o => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(collectCountries); return; }
    const c = o.addressCountry;
    if (typeof c === 'string') countries.add(c.trim().toUpperCase());
    else if (c && typeof c.name === 'string') countries.add(c.name.trim().toUpperCase());
    Object.values(o).forEach(v => { if (v && typeof v === 'object') collectCountries(v); });
  };
  blocks.forEach(b => collectCountries(b.raw));
  if (phones.length >= 2 && countries.size <= 1) {
    const withCodes = phones
      .map(p => ({ ...p, code: extractCountryCode(p.value) }))
      .filter(p => p.code !== null);

    if (withCodes.length >= 2) {
      const codes = new Set(withCodes.map(p => p.code));
      if (codes.size > 1) {
        issues.push({
          type: 'phone_country_mismatch',
          detail: `Phone numbers use different country codes: +${[...codes].join(' vs +')}`,
          values: phones.map(p => `${p.source}: ${p.value}`)
        });
      }
    }
  }

  // ── URL domain check ───────────────────────────────────────────────────────
  if (urls.length >= 2) {
    const withDomains = urls.map(u => {
      try   { return { ...u, domain: new URL(u.value).hostname.replace(/^www\./, '') }; }
      catch { return null; }
    }).filter(Boolean);

    // Filter out CDN / asset-hosting hostnames — they are legitimately
    // cross-domain and must not trigger a mismatch warning.
    const isCdnDomain = hostname =>
      CDN_DOMAIN_ALLOWLIST.some(cdn => hostname === cdn || hostname.endsWith('.' + cdn));

    const nonCdnDomains = withDomains.filter(d => d.domain && !isCdnDomain(d.domain));
    const domains = new Set(nonCdnDomains.map(d => d.domain).filter(d => d.includes('.')));

    if (domains.size > 1) {
      issues.push({
        type: 'url_domain_mismatch',
        detail: `Schema blocks reference different domains: ${[...domains].join(', ')}`,
        values: urls.map(u => `${u.source}: ${u.value}`),
        // affectedSources: the schema block types involved, used by popup.js to
        // attach an inline chip to the specific block row in the Schema tab.
        affectedSources: nonCdnDomains.map(d => d.source)
      });
    }
  }

  // ── Schema URL vs current-page mismatch ────────────────────────────────────
  // ── NAP: LocalBusiness phone / address should match what the page shows ──
  // Google requires structured data to reflect visible content, and local
  // AI answers lean on consistent Name-Address-Phone data.
  const visible = `${pageData?.mainText || ''} ${pageData?.napText || ''}`.replace(/\s+/g, ' ');
  const visibleDigits = visible.replace(/\D/g, '');
  const telDigits = (pageData?.telLinks || []).map(t => t.replace(/\D/g, ''));
  const lastDigits = v => String(v).replace(/\D/g, '').slice(-9);
  blocks.forEach(block => {
    if (block.type !== 'LocalBusiness') return;
    const d = block.raw || {};
    const label = block.originalType || block.type;
    if (!d.telephone) {
      if (telDigits.length) issues.push({ type: 'nap_missing_phone', schemaType: label,
        detail: `${label} schema has no telephone, but the page shows a phone number — add it so the NAP in markup matches the page` });
    } else {
      const want = lastDigits(d.telephone);
      if (want.length >= 7 && !telDigits.some(t => t.endsWith(want)) && !visibleDigits.includes(want)) {
        issues.push({ type: 'nap_phone_not_visible', schemaType: label, values: [String(d.telephone)],
          detail: `${label} telephone ${d.telephone} does not appear on the page — show the same number in the page text or a tel: link` });
      }
    }
    const addr = Array.isArray(d.address) ? d.address[0] : d.address;
    if (addr && typeof addr === 'object') {
      const pc = String(addr.postalCode || '').trim();
      const street = String(addr.streetAddress || '').trim();
      const streetNum = (street.match(/\d+/) || [])[0];
      const pcSeen = pc && visible.toLowerCase().includes(pc.toLowerCase());
      const streetSeen = streetNum && street && visible.toLowerCase().includes(street.toLowerCase().slice(0, 12));
      if ((pc || street) && !pcSeen && !streetSeen) {
        issues.push({ type: 'nap_address_not_visible', schemaType: label,
          detail: `${label} address${street ? ' (' + street + (pc ? ', ' + pc : '') + ')' : ''} is not shown on the page — show the same address in visible text` });
      }
    } else if (!addr && !d.areaServed) {
      issues.push({ type: 'nap_missing_address', schemaType: label,
        detail: `${label} schema has neither address nor areaServed — add the street address, or areaServed for a service-area business` });
    }
  });

  // Detects page-type schemas whose `url` property describes a DIFFERENT page
  // than the one the schema is embedded on.  Classic symptom: a ContactPage
  // schema sitting on the homepage because the template never updates @type.
  //
  // Only fires for URL_SENSITIVE_TYPES (ContactPage, AboutPage, FAQPage,
  // CollectionPage) because those types' url has clear page-identity semantics.
  const pageUrl = pageData?.url;
  if (pageUrl) {
    // Relative URLs ("/collections/mens", common on Shopify) resolve against the page.
    const normalize = u => {
      try {
        const p = new URL(u, pageUrl);
        const host = p.hostname.replace(/^www\./, '');
        const path = p.pathname.replace(/\/$/, '') || '/';
        return host + path;
      } catch { return u; }
    };
    const normPage = normalize(pageUrl);

    blocks.forEach(block => {
      if (block.type.startsWith('__')) return;
      if (!URL_SENSITIVE_TYPES.has(block.type)) return;

      const schemaUrl = block.raw?.url;
      if (!schemaUrl || typeof schemaUrl !== 'string') return;

      const normSchema = normalize(schemaUrl);
      const normCanonical = pageData.canonicalUrl ? normalize(pageData.canonicalUrl) : null;
      if (normSchema !== normPage && normSchema !== normCanonical) {
        const issue = {
          type:       'schema_url_mismatch',
          schemaType: block.type,
          schemaUrl,
          pageUrl,
          detail:     `${block.type} schema describes ${schemaUrl} but is embedded on ${pageUrl} — move the schema to the page it describes, or change @type to WebPage`
        };
        issues.push(issue);
        // Attach directly to the offending block — no back-propagation needed
        // because we already have the block reference here.
        block.consistencyIssues = block.consistencyIssues || [];
        block.consistencyIssues.push(issue);
      }
    });
  }

  return issues;
}

/** Extract the numeric international dialling code from a phone string, or null. */
// Two-digit ITU calling codes; 1 and 7 are single-digit; everything else is three digits.
const TWO_DIGIT_CODES = new Set(['20','27','30','31','32','33','34','36','39','40','41','43','44','45','46','47','48','49',
  '51','52','53','54','55','56','57','58','60','61','62','63','64','65','66','81','82','84','86','90','91','92','93','94','95','98']);

function extractCountryCode(phone) {
  const cleaned = phone.replace(/[\s\-().\/]/g, '').replace(/^00/, '+');
  if (!cleaned.startsWith('+')) return null;
  const digits = cleaned.slice(1);
  if (!/^\d{4,}/.test(digits)) return null;
  if (digits[0] === '1' || digits[0] === '7') return digits[0];
  if (TWO_DIGIT_CODES.has(digits.slice(0, 2))) return digits.slice(0, 2);
  return digits.slice(0, 3);
}

// ─── Layer 5: Data plausibility ────────────────────────────────────────────────

/**
 * Detect implausible or template-default values:
 *   template_default_hours — openingHours of "00:00-12:00" across all 7 days
 *   future_founding_date — foundingDate is in the future
 *   future_published     — datePublished is in the future
 *   rating_out_of_bounds — ratingValue outside [worstRating, bestRating]
 *   suspicious_rating    — perfect score with 0–1 reviews
 *   past_event_no_end    — Event startDate in the past, no endDate
 */
function checkPlausibility(blocks) {
  const issues = [];
  const now    = new Date();

  blocks.forEach(block => {
    if (block.type.startsWith('__')) return;
    const d = block.raw || {};

    // ── Opening hours template default ─────────────────────────────────────
    if (d.openingHours) {
      const hrs = Array.isArray(d.openingHours) ? d.openingHours : [d.openingHours];
      const timed = hrs.filter(h => typeof h === 'string' && /\d{2}:\d{2}-\d{2}:\d{2}/.test(h));
      if (timed.length >= 7) {
        const times = timed.map(h => h.replace(/^[A-Za-z,\s]+\s+/, ''));
        const unique = new Set(times);
        if (unique.size === 1 && [...unique][0] === '00:00-12:00') {
          issues.push({
            type: 'template_default_hours',
            schemaType: block.type,
            value: '00:00-12:00 (all days)',
            detail: 'openingHours looks like a template placeholder — "00:00-12:00" every day is almost certainly wrong'
          });
        }
      }
    }

    // ── Future founding date ────────────────────────────────────────────────
    if (d.foundingDate) {
      const fd = new Date(d.foundingDate);
      if (!isNaN(fd) && fd > now) {
        issues.push({
          type: 'future_founding_date',
          schemaType: block.type,
          value: d.foundingDate,
          detail: `foundingDate "${d.foundingDate}" is in the future`
        });
      }
    }

    // ── Future published date ───────────────────────────────────────────────
    if (d.datePublished) {
      const pub = new Date(d.datePublished);
      if (!isNaN(pub) && pub > now) {
        issues.push({
          type: 'future_published',
          schemaType: block.type,
          value: d.datePublished,
          detail: `datePublished "${d.datePublished}" is in the future (scheduled content or copy-paste error?)`
        });
      }
    }

    // ── Rating bounds and suspicious perfect score ──────────────────────────
    const ar = d.aggregateRating;
    if (ar && typeof ar === 'object') {
      const rv   = parseFloat(ar.ratingValue);
      const best = parseFloat(ar.bestRating  ?? 5);
      const worst = parseFloat(ar.worstRating ?? 1);
      const cnt  = parseInt(ar.reviewCount ?? ar.ratingCount ?? 0, 10);

      if (!isNaN(rv)) {
        if (rv > best || rv < worst) {
          issues.push({
            type: 'rating_out_of_bounds',
            schemaType: block.type,
            value: String(rv),
            detail: `ratingValue ${rv} is outside the declared bounds [${worst}–${best}]`
          });
        } else if (rv === best && cnt <= 1) {
          issues.push({
            type: 'suspicious_rating',
            schemaType: block.type,
            value: `${rv}/${best} (${cnt} review${cnt !== 1 ? 's' : ''})`,
            detail: `Perfect rating with only ${cnt} review${cnt !== 1 ? 's' : ''} may be treated as suspicious by Google`
          });
        }
      }
    }

    // ── Past event without endDate ──────────────────────────────────────────
    if (block.type === 'Event' && d.startDate) {
      const start = new Date(d.startDate);
      if (!isNaN(start) && start < now && !d.endDate) {
        issues.push({
          type: 'past_event_no_end',
          schemaType: 'Event',
          value: d.startDate,
          detail: `Event startDate "${d.startDate}" is in the past with no endDate — update or remove this schema`
        });
      }
    }
  });

  return issues;
}

// ─── Nested type collection ───────────────────────────────────────────────────

function collectNestedJsonLdTypes(jsonLdBlocks) {
  const types = new Set();
  const seen = new WeakSet();
  let budget = 20000; // node visit cap for very large graphs
  const walk = node => {
    if (!node || typeof node !== 'object' || budget-- <= 0 || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const t = node['@type'];
    normalizeTypes(t).forEach(x => { types.add(x); types.add(canonicalType(x)); });
    for (const [k, v] of Object.entries(node)) {
      if (k !== '@context' && v && typeof v === 'object') walk(v);
    }
  };
  (jsonLdBlocks || []).forEach(walk);
  return types;
}

// ─── Legacy helpers (unchanged external contracts) ────────────────────────────

function detectMissingSchemas(foundTypes, blocks, pageType, pageData) {
  const reqs = SCHEMA_REQUIREMENTS[pageType] || SCHEMA_REQUIREMENTS.generic;
  const missing = [];

  const hasLocalBusiness = LOCAL_BUSINESS_TYPES.some(t => foundTypes.has(t));
  reqs.required.forEach(type => {
    // Satisfied if exact type present OR any recognised schema.org subtype present.
    // This means NewsMediaOrganization satisfies the Organization requirement,
    // BlogPosting satisfies the Article requirement, etc.
    // On local service / location pages, LocalBusiness (with its services) stands in for Service.
    const satisfied = foundTypes.has(type) ||
      (SCHEMA_SUBTYPES[type] || []).some(sub => foundTypes.has(sub)) ||
      (type === 'Service' && pageType === 'service_page' && hasLocalBusiness) ||
      (type === 'Organization' && hasLocalBusiness);
    if (!satisfied) {
      missing.push({
        type,
        reason: getRequiredSchemaReason(type, pageType, pageData),
        impact: 'high',
        priority: 1
      });
    }
  });

  reqs.recommended.forEach((type, idx) => {
    // Same subtype check for recommended schemas
    const present = foundTypes.has(type) ||
      (SCHEMA_SUBTYPES[type] || []).some(sub => foundTypes.has(sub)) ||
      (type === 'Organization' && hasLocalBusiness) ||
      (type === 'LocalBusiness' && hasLocalBusiness);
    if (!present) {
      const reason = getRecommendedSchemaReason(type, pageType, pageData);
      if (reason) {
        missing.push({ type, reason, impact: 'medium', priority: 2 + idx });
      }
    }
  });

  // Context-specific: FAQPage from content signals.
  // Only fires for page types where FAQ content is an editorial expectation but
  // FAQPage is not already in the type's required/recommended list.  Homepage and
  // contact/category pages are explicitly excluded: news ?-headlines, "How can
  // we help?" headings, and accordion UI are common on those pages and are not
  // FAQ signals.  blog_article, product_page, and service_page already have
  // FAQPage in their recommended arrays and are handled via the standard path.
  const FAQ_CONTENT_ELIGIBLE = new Set(['about_page', 'generic']);
  if (!foundTypes.has('FAQPage') && pageData.answerFormat && FAQ_CONTENT_ELIGIBLE.has(pageType)) {
    const faqCount     = pageData.answerFormat.faqHeadingsCount || 0;
    const detailsCount = pageData.semanticElements?.details || 0;
    if ((faqCount >= 2 || detailsCount >= 2) &&
        !reqs.required.includes('FAQPage') &&
        !reqs.recommended.includes('FAQPage')) {
      missing.push({
        type: 'FAQPage',
        reason: `${faqCount + detailsCount} Q&A sections detected in content but no FAQPage schema found`,
        impact: 'high',
        priority: 2
      });
    }
  }

  return missing.sort((a, b) => a.priority - b.priority);
}

function getRequiredSchemaReason(type, pageType, pageData) {
  const reasons = {
    Article:        'Article schema is required for blog posts to appear in AI-generated answers with proper attribution',
    Product:        'Product schema is required for e-commerce pages to be eligible for AI shopping results',
    FAQPage:        'FAQPage schema is required for Q&A content to appear in AI Overviews and voice search results',
    Service:        'Service schema is required for service pages to be properly understood by AI search engines',
    Organization:   'Organization schema helps AI systems understand your brand and attribute content correctly',
    CollectionPage: 'CollectionPage schema helps AI understand this is a category/listing page'
  };
  return reasons[type] || `${type} schema is required for ${pageType.replace(/_/g, ' ')} pages`;
}

function getRecommendedSchemaReason(type, pageType, pageData) {
  const reasons = {
    BreadcrumbList:  'BreadcrumbList schema helps AI understand your site hierarchy and page context',
    FAQPage: pageData.answerFormat?.faqHeadingsCount >= 2
      ? `${pageData.answerFormat.faqHeadingsCount} Q&A headings detected — add FAQPage schema to enable AI Overview inclusion`
      : 'FAQPage schema can capture additional AI search traffic if you have Q&A content',
    Organization: 'Organization schema establishes your brand identity for AI citation decisions',
    Person:       'Person schema for the author improves E-E-A-T signals and trust for AI ranking',
    WebSite:      'WebSite schema with SearchAction enables sitelinks search box in Google results',
    AggregateRating: 'AggregateRating schema displays star ratings in AI-enhanced search results',
    HowTo: pageData.answerFormat?.orderedListCount >= 1
      ? 'Ordered list detected — HowTo schema could capture "how to" AI search queries'
      : null
  };
  return reasons[type] || null;
}

function checkSpeakable(foundTypes, pageType, pageData) {
  const hasSpeakable = foundTypes.has('Speakable') || foundTypes.has('SpeakableSpecification');
  const applicable   = ['blog_article', 'faq_page', 'homepage', 'service_page'].includes(pageType);
  return {
    present:        hasSpeakable,
    applicable,
    recommendation: (!hasSpeakable && applicable)
      ? 'Add Speakable schema markup to key content sections to improve visibility in voice AI assistants (Google Assistant, Siri)'
      : null
  };
}

function findDuplicates(blocks) {
  const counts = {};
  blocks.forEach(b => {
    if (!b.type.startsWith('__')) counts[b.type] = (counts[b.type] || 0) + 1;
  });
  return Object.entries(counts)
    .filter(([, n]) => n > 1)
    .map(([type, count]) => ({ type, count }));
}

function calculateSchemaScore(blocks, missing, pageType, foundTypes, graphIssues, consistencyIssues, plausibilityIssues) {
  let score = 50;

  const reqs   = SCHEMA_REQUIREMENTS[pageType] || SCHEMA_REQUIREMENTS.generic;
  const nonInt = blocks.filter(b => !b.type.startsWith('__'));

  // Required schemas present
  const reqCount = reqs.required.length;
  if (reqCount > 0) {
    const satReq = reqs.required.filter(t =>
      foundTypes.has(t) || (t === 'Article' && (foundTypes.has('BlogPosting') || foundTypes.has('NewsArticle')))
    ).length;
    score += (satReq / reqCount) * 25;
  } else {
    score += 15;
  }

  // Recommended schemas present
  const recCount = reqs.recommended.length;
  if (recCount > 0) {
    score += (reqs.recommended.filter(t => foundTypes.has(t)).length / recCount) * 15;
  }

  // Quality from three-tier severity — weighted average approach.
  // Weights: valid_rich = 1.0, valid_incomplete = 0.6, invalid = 0.1.
  // Score contribution is bounded: max +20 when every block is valid_rich.
  // (Previous additive approach deducted 5 pts per invalid block, which
  //  could crater the score on pages with many low-quality schema blocks.)
  if (nonInt.length > 0) {
    const QUALITY_WEIGHT = { valid_rich: 1.0, valid_incomplete: 0.6, invalid: 0.1 };
    const qualitySum = nonInt.reduce((sum, b) => sum + (QUALITY_WEIGHT[b.status] ?? 0.1), 0);
    const qualityAvg = qualitySum / nonInt.length;
    score += qualityAvg * 20; // max +20
  } else {
    score -= 10;
  }

  // Placement penalties — capped at 5 blocks so template anti-patterns
  // (e.g. 24 Service blocks on a homepage) cannot single-handedly push
  // the score to zero.  Max penalty = 5 × 4 = −20.
  const inappropriateCount = nonInt.filter(b => b.placement === 'inappropriate').length;
  score -= Math.min(inappropriateCount, 5) * 4;

  // Missing required penalty
  score -= missing.filter(m => m.impact === 'high').length * 15;

  // Graph integrity penalties
  score -= (graphIssues || []).filter(i => i.type === 'broken_reference').length * 3;
  score -= (graphIssues || []).filter(i => i.type === 'duplicate_id').length * 2;

  // Consistency penalties
  score -= (consistencyIssues || []).filter(i => i.type === 'phone_country_mismatch').length * 5;
  score -= (consistencyIssues || []).filter(i => i.type === 'url_domain_mismatch').length * 5;

  // Plausibility penalties
  score -= (plausibilityIssues || []).filter(i => i.type === 'template_default_hours').length * 8;
  score -= (plausibilityIssues || []).filter(i =>
    ['future_founding_date', 'rating_out_of_bounds', 'future_published'].includes(i.type)
  ).length * 4;

  return Math.max(0, Math.min(100, Math.round(score)));
}

// ─── Block factory helpers ────────────────────────────────────────────────────

function makeBlock(type, format, raw, severity, placement) {
  const block = {
    type,
    format,
    raw,
    status:               severity.status,
    placement,
    missingRichProperties: severity.missingRichProperties,
    errors:               severity.errors,
    warnings:             severity.warnings,
    missingRequired:      severity.missingRequired,
    missingRecommended:   severity.missingRecommended,
    // Per-block issue arrays — always present as empty arrays.
    // analyzeSchema back-propagates top-level issues here after all layers run.
    graphIssues:          [],
    consistencyIssues:    [],
    plausibilityIssues:   [],
    // Backward-compatible alias consumed by existing popup / actionPlan code
    validation: {
      valid:               severity.status !== 'invalid',
      errors:              severity.errors,
      warnings:            severity.warnings,
      missingRequired:     severity.missingRequired,
      missingRecommended:  severity.missingRecommended
    }
  };

  // Compat getter: older callers that check `block.valid` directly still work.
  Object.defineProperty(block, 'valid', {
    get() { return this.status !== 'invalid'; },
    enumerable: false,
    configurable: true
  });

  return block;
}

function makeErrorBlock(format, raw, errMsg) {
  return {
    type:                 '__invalid',
    format,
    raw,
    status:               'invalid',
    placement:            'appropriate',
    missingRichProperties: [],
    errors:               [errMsg],
    warnings:             [],
    missingRequired:      [],
    missingRecommended:   [],
    graphIssues:          [],
    consistencyIssues:    [],
    plausibilityIssues:   [],
    validation: { valid: false, errors: [errMsg], warnings: [], missingRequired: [], missingRecommended: [] }
  };
}

// ─── Utility functions ────────────────────────────────────────────────────────

function normalizeTypes(type) {
  if (!type) return [];
  return (Array.isArray(type) ? type : [type])
    .filter(t => typeof t === 'string')
    .map(t => t.replace(/^(https?:\/\/)?schema\.org\//i, ''));
}

/** Validation type for a schema type (rare subtypes validated as their parent). */
function canonicalType(type) {
  return SCHEMA_TYPE_ALIASES[type] || type;
}

function extractSchemaTypeFromUrl(typeUrl) {
  if (!typeUrl) return null;
  const m = typeUrl.match(/schema\.org\/([^/]+)$/i);
  return m ? m[1] : typeUrl;
}

function flattenMicrodataProps(props) {
  const flat = {};
  Object.entries(props || {}).forEach(([key, values]) => {
    flat[key] = values.length === 1 ? values[0] : values;
  });
  return flat;
}

/**
 * directHasProperty — checks whether `data` (or one level of nested objects)
 * contains a non-empty value for exactly `prop`.  Does NOT expand aliases.
 */
function directHasProperty(data, prop) {
  if (!data || typeof data !== 'object') return false;
  if (data[prop] !== undefined && data[prop] !== null && data[prop] !== '') return true;
  for (const val of Object.values(data)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      if (val[prop] !== undefined && val[prop] !== null && val[prop] !== '') return true;
    }
  }
  return false;
}

/**
 * hasProperty — like directHasProperty but also accepts any alias defined in
 * PROPERTY_ALIASES[prop].  Allows gtin8/12/13/14 to satisfy the `gtin`
 * requirement on Product schema without false "missing property" errors.
 */
function hasProperty(data, prop) {
  if (directHasProperty(data, prop)) return true;
  const aliases = PROPERTY_ALIASES[prop];
  if (aliases) return aliases.some(alias => directHasProperty(data, alias));
  return false;
}

function isValidDate(dateStr) {
  if (!dateStr) return false;
  return /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)?)?$/.test(dateStr);
}
