// GEO Lens — Schema Templates
// Pre-built JSON-LD templates populated from actual page data.

/**
 * Generate a JSON-LD template for a given schema type, populated from page data.
 * Returns null if no template available for this type.
 * @param {string} type - Schema type (e.g., 'Article', 'FAQPage')
 * @param {object} pageData - Extracted page data from content.js
 * @returns {object|null}
 */
export function generateSchemaTemplate(type, pageData) {
  const generators = {
    Article: generateArticleSchema,
    BlogPosting: generateArticleSchema,
    NewsArticle: (d) => generateArticleSchema(d, 'NewsArticle'),
    Organization: generateOrganizationSchema,
    Product: generateProductSchema,
    FAQPage: generateFAQPageSchema,
    HowTo: generateHowToSchema,
    Service: generateServiceSchema,
    BreadcrumbList: generateBreadcrumbSchema,
    WebSite: generateWebSiteSchema,
    Person: generatePersonSchema,
    LocalBusiness: generateLocalBusinessSchema
  };

  const generator = generators[type];
  if (!generator) return null;

  try {
    return generator(pageData);
  } catch (e) {
    return null;
  }
}

// ─── Article / BlogPosting ────────────────────────────────────────────────────

function generateArticleSchema(pageData, type = 'Article') {
  const eeat = pageData.eeat || {};
  const author = eeat.author || {};
  const dates = eeat.dates || {};

  return {
    '@context': 'https://schema.org',
    '@type': type,
    'headline': pageData.title || '',
    'description': pageData.metaDescription || '',
    'image': pageData.ogImage || '',
    'datePublished': dates.published || formatDate(new Date()),
    'dateModified': dates.modified || dates.published || formatDate(new Date()),
    'author': {
      '@type': 'Person',
      'name': author.name || '',
      'url': ''
    },
    'publisher': {
      '@type': 'Organization',
      'name': pageData.ogSiteName || '',
      'logo': {
        '@type': 'ImageObject',
        'url': ''
      }
    },
    'mainEntityOfPage': {
      '@type': 'WebPage',
      '@id': pageData.url || ''
    },
    'wordCount': pageData.wordCount || 0,
    'url': pageData.canonicalUrl || pageData.url || ''
  };
}

// ─── Organization ─────────────────────────────────────────────────────────────

function generateOrganizationSchema(pageData) {
  const siteName = pageData.ogSiteName || extractSiteName(pageData.url || '');

  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    'name': siteName,
    'url': pageData.origin || '',
    'logo': {
      '@type': 'ImageObject',
      'url': `${pageData.origin || ''}/logo.png`
    },
    'description': pageData.metaDescription || '',
    'sameAs': []
  };
}

// ─── Product ──────────────────────────────────────────────────────────────────

function generateProductSchema(pageData) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    'name': pageData.title || '',
    'description': pageData.metaDescription || '',
    'image': pageData.ogImage || '',
    'url': pageData.canonicalUrl || pageData.url || '',
    'brand': {
      '@type': 'Brand',
      'name': pageData.ogSiteName || ''
    },
    'offers': {
      '@type': 'Offer',
      'priceCurrency': 'USD',
      'price': '',
      'availability': 'https://schema.org/InStock',
      'url': pageData.canonicalUrl || pageData.url || ''
    }
  };
}

// ─── FAQPage ──────────────────────────────────────────────────────────────────

function generateFAQPageSchema(pageData) {
  const questions = pageData.answerFormat?.faqHeadings || [];

  const mainEntity = questions.length > 0
    ? questions.slice(0, 5).map(q => ({
        '@type': 'Question',
        'name': q,
        'acceptedAnswer': {
          '@type': 'Answer',
          'text': 'Answer goes here...'
        }
      }))
    : [
        {
          '@type': 'Question',
          'name': 'What is [Your Topic]?',
          'acceptedAnswer': {
            '@type': 'Answer',
            'text': 'Answer goes here...'
          }
        }
      ];

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    'mainEntity': mainEntity
  };
}

// ─── HowTo ────────────────────────────────────────────────────────────────────

function generateHowToSchema(pageData) {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    'name': pageData.title || '',
    'description': pageData.metaDescription || '',
    'image': pageData.ogImage || '',
    'step': [
      {
        '@type': 'HowToStep',
        'name': 'Step 1',
        'text': 'Description of first step...',
        'position': 1
      },
      {
        '@type': 'HowToStep',
        'name': 'Step 2',
        'text': 'Description of second step...',
        'position': 2
      }
    ]
  };
}

// ─── Service ──────────────────────────────────────────────────────────────────

function generateServiceSchema(pageData) {
  const siteName = pageData.ogSiteName || extractSiteName(pageData.url || '');

  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    'name': pageData.title || '',
    'description': pageData.metaDescription || '',
    'provider': {
      '@type': 'Organization',
      'name': siteName,
      'url': pageData.origin || ''
    },
    'url': pageData.canonicalUrl || pageData.url || '',
    'serviceType': '',
    'areaServed': 'Worldwide'
  };
}

// ─── BreadcrumbList ───────────────────────────────────────────────────────────

function generateBreadcrumbSchema(pageData) {
  const url = pageData.url || '';
  const parts = (new URL(url).pathname).split('/').filter(Boolean);

  const items = [
    {
      '@type': 'ListItem',
      'position': 1,
      'name': 'Home',
      'item': pageData.origin || ''
    }
  ];

  let cumPath = pageData.origin || '';
  parts.forEach((part, idx) => {
    cumPath += '/' + part;
    items.push({
      '@type': 'ListItem',
      'position': idx + 2,
      'name': toTitleCase(part.replace(/-/g, ' ')),
      'item': cumPath
    });
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    'itemListElement': items
  };
}

// ─── WebSite ──────────────────────────────────────────────────────────────────

function generateWebSiteSchema(pageData) {
  const siteName = pageData.ogSiteName || extractSiteName(pageData.url || '');

  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    'name': siteName,
    'url': pageData.origin || '',
    'potentialAction': {
      '@type': 'SearchAction',
      'target': {
        '@type': 'EntryPoint',
        'urlTemplate': `${pageData.origin || ''}/?s={search_term_string}`
      },
      'query-input': 'required name=search_term_string'
    }
  };
}

// ─── Person ───────────────────────────────────────────────────────────────────

function generatePersonSchema(pageData) {
  const author = pageData.eeat?.author || {};

  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    'name': author.name || '',
    'url': '',
    'description': author.bioText || '',
    'jobTitle': '',
    'sameAs': []
  };
}

// ─── LocalBusiness ────────────────────────────────────────────────────────────

function generateLocalBusinessSchema(pageData) {
  const siteName = pageData.ogSiteName || extractSiteName(pageData.url || '');

  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    'name': siteName,
    'url': pageData.origin || '',
    'description': pageData.metaDescription || '',
    'address': {
      '@type': 'PostalAddress',
      'streetAddress': '',
      'addressLocality': '',
      'addressRegion': '',
      'postalCode': '',
      'addressCountry': 'US'
    },
    'telephone': '',
    'email': ''
  };
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function formatDate(date) {
  return date.toISOString().split('T')[0];
}

function extractSiteName(url) {
  try {
    const hostname = new URL(url).hostname;
    return hostname.replace(/^www\./, '').split('.')[0];
  } catch (e) {
    return '';
  }
}

function toTitleCase(str) {
  return str.replace(/\b\w/g, c => c.toUpperCase());
}
