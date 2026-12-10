// GEO Lens — Content Script
// Injected into the active tab to extract DOM data for analysis.
// IMPORTANT: Use __geoLens_ prefix for all globals to avoid conflicts.

(function () {
  'use strict';

  // Always re-extract: a cached result goes stale on SPA route changes,
  // lazy-loaded content, and Retry / page-type override re-runs.

  const MAX_CHARS = 50000;

  /**
   * Extract all data needed by the analysis modules.
   */
  function extractPageData() {
    const url = window.location.href;
    const origin = window.location.origin;
    const pathname = window.location.pathname;

    return {
      url,
      origin,
      pathname,
      title: document.title || '',
      metaDescription: getMeta('description'),
      metaRobots: getMeta('robots'),
      metaKeywords: getMeta('keywords'),
      ogType: getOgMeta('og:type'),
      ogTitle: getOgMeta('og:title'),
      ogImage: getOgMeta('og:image'),
      ogSiteName: getOgMeta('og:site_name'),
      canonicalUrl: getCanonical(),
      lang: document.documentElement.lang || '',

      // Schema data
      jsonLdBlocks: extractJsonLd(),
      microdataItems: extractMicrodata(),

      // Heading structure
      headings: extractHeadings(),

      // Content
      mainText: extractMainText(),
      wordCount: 0, // computed below
      firstParagraph: extractFirstParagraph(),

      // Semantic HTML
      semanticElements: checkSemanticElements(),

      // Images (first 50 analysed; total counted separately)
      images: extractImages(),
      imageTotal: getMainContentEl().querySelectorAll('img').length,

      // Links
      internalLinks: extractInternalLinks(origin),
      externalLinks: extractExternalLinks(origin),

      // E-E-A-T signals
      eeat: extractEEATSignals(),

      // Answer format signals
      answerFormat: extractAnswerFormatSignals(),

      // Meta crawler directives
      crawlerMeta: extractCrawlerMeta(),

      // NAP evidence: phone numbers in tel: links, and text from address/footer/contact areas
      telLinks: Array.from(document.querySelectorAll('a[href^="tel:"]')).slice(0, 20)
        .map(a => (a.getAttribute('href') || '').slice(4, 40)),
      napText: Array.from(document.querySelectorAll('address, footer, [itemtype*="PostalAddress"], [class*="address"], [class*="contact"], [class*="location"]'))
        .slice(0, 15).map(el => el.innerText || el.textContent || '').join(' ').replace(/\s+/g, ' ').slice(0, 4000),

      // Document type (text/html for real pages; text/plain, application/json etc. otherwise)
      contentType: document.contentType || '',

      // Timestamps
      extractedAt: new Date().toISOString(),

      // Protocol
      isHttps: window.location.protocol === 'https:'
    };
  }

  function getMeta(name) {
    const el = document.querySelector(`meta[name="${name}"]`);
    return el ? (el.getAttribute('content') || '') : '';
  }

  function getOgMeta(property) {
    const el = document.querySelector(`meta[property="${property}"]`);
    return el ? (el.getAttribute('content') || '') : '';
  }

  function getCanonical() {
    const el = document.querySelector('link[rel="canonical"]');
    return el ? (el.getAttribute('href') || '') : '';
  }

  function extractJsonLd() {
    const results = [];
    document.querySelectorAll('script[type="application/ld+json"]').forEach(script => {
      try {
        const text = script.textContent.trim();
        if (!text) return;
        const parsed = JSON.parse(text);
        // The JSON-LD spec allows a script body to be either a single object {}
        // or a top-level array [{}, {}].  Flatten arrays so every downstream
        // consumer (analyzeSchema, getDateMeta, etc.) always receives individual
        // objects — never a wrapped array that silently produces no @type match.
        if (Array.isArray(parsed)) {
          parsed.forEach(item => {
            if (item && typeof item === 'object') results.push(item);
          });
        } else {
          results.push(parsed);
        }
      } catch (e) {
        results.push({ __parseError: e.message, __raw: script.textContent.slice(0, 500) });
      }
    });
    return results;
  }

  function extractMicrodata() {
    const items = [];
    document.querySelectorAll('[itemscope]').forEach(el => {
      // Only top-level items (not nested)
      if (!el.parentElement || !el.parentElement.closest('[itemscope]')) {
        const type = el.getAttribute('itemtype') || '';
        const props = {};
        el.querySelectorAll('[itemprop]').forEach(propEl => {
          const name = propEl.getAttribute('itemprop');
          if (!name) return;
          let value;
          const tag = propEl.tagName.toUpperCase();
          if (tag === 'META') value = propEl.getAttribute('content');
          else if (tag === 'LINK') value = propEl.getAttribute('href');
          else if (tag === 'IMG') value = propEl.getAttribute('src');
          else if (tag === 'TIME') value = propEl.getAttribute('datetime') || propEl.textContent.trim();
          else value = propEl.textContent.trim().slice(0, 500);
          if (!props[name]) props[name] = [];
          props[name].push(value);
        });
        items.push({ type, properties: props });
      }
    });
    return items;
  }

  function getMainContentEl() {
    return (
      document.querySelector('main') ||
      document.querySelector('[role="main"]') ||
      document.querySelector('article') ||
      document.querySelector('.post-content') ||
      document.querySelector('.entry-content') ||
      document.querySelector('.article-content') ||
      document.querySelector('.article-body') ||
      document.querySelector('#content') ||
      document.querySelector('#main-content') ||
      document.body ||
      document.documentElement
    );
  }

  function extractMainText() {
    const main = getMainContentEl();
    const clone = main.cloneNode(true);

    // Remove noise elements
    ['nav', 'header', 'footer', 'aside', 'script', 'style', 'noscript',
     '.sidebar', '.widget', '.advertisement', '.ad', '.ads', '.banner',
     '[role="navigation"]', '[role="banner"]', '[role="complementary"]',
     '.cookie-notice', '.popup', '.modal', '[role="dialog"]', '[aria-modal="true"]',
     '#onetrust-consent-sdk', '#CybotCookiebotDialog', '[id*="cookie-banner"]', '[class*="cookie-banner"]',
     '[id*="consent-banner"]', '[class*="consent-banner"]'].forEach(sel => {
      try { clone.querySelectorAll(sel).forEach(el => el.remove()); } catch(e) {}
    });

    const text = clone.textContent.replace(/\s+/g, ' ').trim();
    return text.slice(0, MAX_CHARS);
  }

  function extractHeadings() {
    const main = getMainContentEl();
    // Headings inside modals (shipping-region pickers, cookie dialogs) are not page content.
    const headings = Array.from(main.querySelectorAll('h1, h2, h3, h4, h5, h6'))
      .filter(h => !h.closest('[role="dialog"], [aria-modal="true"], #onetrust-consent-sdk'));
    return headings.map(h => ({
      level: parseInt(h.tagName[1]),
      text: h.textContent.trim().slice(0, 200),
      tag: h.tagName.toLowerCase(),
      linked: !!(h.querySelector('a[href]') || h.closest('a[href]'))
    }));
  }

  // Bylines / dateline rows ("By Jane Doe · Updated May 2") are not the opening paragraph.
  function isBylineLike(el, text) {
    if (text.length > 250) return false;
    const cls = ((el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className) || '') + ' ' + (el.id || '');
    if (/byline|author|post-meta|entry-meta|article-meta|dateline|\bmeta\b/i.test(cls)) return true;
    if (/^(by|written by|posted|published|updated|last updated)\b/i.test(text)) return true;
    if (el.querySelector && el.querySelector('time, [rel="author"]') && text.length < 200) return true;
    return false;
  }

  function extractFirstParagraph() {
    const main = getMainContentEl();
    const h1 = main.querySelector('h1') || document.querySelector('h1');
    const SKIP = 'nav, header, footer, aside, form, figure, figcaption, button, label, [role="navigation"], [role="banner"], [role="note"], [role="alert"], [aria-hidden="true"], [class*="notecard"], [class*="baseline"], [class*="banner"], [class*="notice"], [class*="cookie"], [class*="newsletter"], [class*="subscribe"], [role="dialog"], [aria-modal="true"], [id*="cookie"], [id*="consent"], [class*="consent"], [id*="onetrust"]';
    // First real paragraph after the H1 in document order (handles H1s nested in
    // wrappers, where nextElementSibling finds nothing useful).
    const paras = [...main.querySelectorAll('p'), ...(main !== document.body ? document.querySelectorAll('body p') : [])];
    for (const p of paras) {
      if (h1 && !(h1.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (p.closest(SKIP)) continue;
      const text = p.textContent.replace(/\s+/g, ' ').trim();
      if (text.length < 60 || isBylineLike(p, text)) continue;
      return text.slice(0, 500);
    }
    // Fallback: original sibling walk (pages without <p> tags)
    let el = h1 ? h1.nextElementSibling : main.firstElementChild;
    while (el) {
      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      const tag = el.tagName.toUpperCase();
      const linkText = [...el.querySelectorAll('a')].reduce((n, a) => n + a.textContent.trim().length, 0);
      const prose = text.length >= 60 && text.split(' ').length >= 8 && linkText < text.length * 0.5;
      if (prose && !['H1','H2','H3','H4','H5','H6','NAV','HEADER','FOOTER','SCRIPT','STYLE','ASIDE','FIGURE'].includes(tag) &&
          !el.matches(SKIP) && !el.closest(SKIP) && !isBylineLike(el, text)) {
        return text.slice(0, 500);
      }
      el = el.nextElementSibling;
    }
    // No prose paragraph found (e.g. a product grid). Report none rather than
    // passing promo bars or menu text off as the opening paragraph.
    return '';
  }

  function checkSemanticElements() {
    return {
      article: document.querySelectorAll('article').length,
      section: document.querySelectorAll('section').length,
      main: document.querySelectorAll('main').length,
      aside: document.querySelectorAll('aside').length,
      nav: document.querySelectorAll('nav').length,
      header: document.querySelectorAll('header').length,
      footer: document.querySelectorAll('footer').length,
      time: document.querySelectorAll('time[datetime]').length,
      figure: document.querySelectorAll('figure').length,
      figcaption: document.querySelectorAll('figcaption').length,
      dfn: document.querySelectorAll('dfn').length,
      details: document.querySelectorAll('details').length,
      summary: document.querySelectorAll('summary').length,
      ol: document.querySelectorAll('ol').length,
      ul: document.querySelectorAll('ul').length,
      table: document.querySelectorAll('table').length
    };
  }

  function extractImages() {
    const main = getMainContentEl();
    return Array.from(main.querySelectorAll('img')).slice(0, 50).map(img => {
      const alt = img.getAttribute('alt');
      return {
        src: (img.getAttribute('src') || img.getAttribute('data-src') || '').slice(0, 300),
        alt: alt !== null ? alt.slice(0, 200) : null,
        hasAlt: img.hasAttribute('alt'),
        altText: alt || '',
        isLazy: img.getAttribute('loading') === 'lazy' || !!img.getAttribute('data-src'),
        isModernFormat: isModernFormat(img),
        inFigure: !!img.closest('figure'),
        width: img.getAttribute('width') || '',
        height: img.getAttribute('height') || ''
      };
    });
  }

  function isModernFormat(img) {
    const src = img.getAttribute('src') || '';
    const parent = img.closest('picture');
    if (parent) {
      const sources = parent.querySelectorAll('source[type]');
      for (const s of sources) {
        const type = s.getAttribute('type') || '';
        if (type.includes('webp') || type.includes('avif')) return true;
      }
    }
    return /\.(webp|avif)/i.test(src);
  }

  function extractInternalLinks(origin) {
    const main = getMainContentEl();
    const links = [];
    const genericAnchorTexts = new Set(['click here', 'read more', 'learn more', 'here', 'this', 'link', 'more', 'see more', 'find out', 'visit']);

    main.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href');
      if (!href) return;
      try {
        const url = new URL(href, origin);
        if (url.origin === origin) {
          const text = a.textContent.trim().slice(0, 200);
          links.push({
            href: url.href.slice(0, 300),
            text,
            isDescriptive: text.length >= 3 && !genericAnchorTexts.has(text.toLowerCase())
          });
        }
      } catch (e) { /* skip */ }
    });
    window.__geoLens_internalLinkTotal = links.length;
    return links.slice(0, 100);
  }

  function extractExternalLinks(origin) {
    const main = getMainContentEl();
    const links = [];
    main.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href');
      if (!href) return;
      try {
        const url = new URL(href, origin);
        if (url.origin !== origin && url.protocol.startsWith('http')) {
          links.push({ href: url.href.slice(0, 300), text: a.textContent.trim().slice(0, 100) });
        }
      } catch (e) { /* skip */ }
    });
    return links.slice(0, 50);
  }

  function extractEEATSignals() {
    const authorSelectors = [
      'a[rel="author"]', '.author', '.byline', '[itemprop="author"]',
      '.post-author', '.article-author', '[data-author]', '.author-name',
      '.entry-author'
    ];
    let authorEl = null;
    for (const sel of authorSelectors) {
      authorEl = document.querySelector(sel);
      if (authorEl) break;
    }

    const dateSelectors = [
      'time[datetime]', '[itemprop="datePublished"]', '[itemprop="dateModified"]',
      '.post-date', '.entry-date', '.published', '.date', '[class*="date"]'
    ];
    let dateEl = null;
    for (const sel of dateSelectors) {
      dateEl = document.querySelector(sel);
      if (dateEl) break;
    }

    const mainText = extractMainText();
    const firstPersonPatterns = /\b(I tested|I found|I tried|In my experience|We found|We tested|my review|my analysis|I recommend)\b/i;
    const citationPatterns = /\b(according to|study by|research by|per |cited by|as reported by|data from|source:)\b/i;

    // Check if about page is linked from nav/footer
    const aboutLinks = document.querySelectorAll('a[href*="/about"]');
    const contactLinks = document.querySelectorAll('a[href*="/contact"]');
    const privacyLinks = document.querySelectorAll('a[href*="privacy"]');

    // Author bio
    const authorBioSelectors = ['.author-bio', '.author-description', '.contributor-bio', '[class*="author-meta"]'];
    let authorBio = null;
    for (const sel of authorBioSelectors) {
      authorBio = document.querySelector(sel);
      if (authorBio) break;
    }

    return {
      author: {
        found: !!authorEl,
        name: authorEl ? authorEl.textContent.trim().slice(0, 100) : null,
        hasLink: authorEl ? authorEl.tagName === 'A' || !!authorEl.querySelector('a') : false,
        hasBio: !!authorBio,
        bioText: authorBio ? authorBio.textContent.trim().slice(0, 200) : null
      },
      dates: {
        published: getDateMeta('datePublished') || getDateFromTimeTag(),
        modified: getDateMeta('dateModified'),
        hasTimeTag: !!document.querySelector('time[datetime]'),
        visibleDate: dateEl ? dateEl.textContent.trim().slice(0, 50) : null
      },
      siteLinks: {
        hasAboutLink: aboutLinks.length > 0,
        hasContactLink: contactLinks.length > 0,
        hasPrivacyLink: privacyLinks.length > 0
      },
      firstPerson: firstPersonPatterns.test(mainText),
      citationsPresent: citationPatterns.test(mainText),
      externalCitationCount: extractExternalLinks(window.location.origin).length
    };
  }

  function getDateMeta(name) {
    // Check JSON-LD first
    const jsonLd = extractJsonLd();
    for (const schema of jsonLd) {
      const schemas = Array.isArray(schema['@graph']) ? schema['@graph'] : [schema];
      for (const s of schemas) {
        if (s[name]) return s[name];
      }
    }
    // Check meta tags
    const metaEl = document.querySelector(`meta[property*="${name}"], meta[name*="${name}"], [itemprop="${name}"]`);
    if (metaEl) return metaEl.getAttribute('content') || metaEl.getAttribute('datetime') || metaEl.textContent.trim();
    return null;
  }

  function getDateFromTimeTag() {
    const timeEl = document.querySelector('time[datetime]');
    return timeEl ? timeEl.getAttribute('datetime') : null;
  }

  function extractAnswerFormatSignals() {
    const questionPatterns = /^(what|how|why|when|who|can|does|is|are|should|which|where)\b/i;
    const headings = extractHeadings();
    const faqHeadings = headings.filter(h => questionPatterns.test(h.text));

    const details = document.querySelectorAll('details');
    const orderedLists = document.querySelectorAll('ol');
    const tables = document.querySelectorAll('table');

    // Check for summary/TL;DR sections
    const summaryPattern = /\b(summary|tl;?dr|key takeaways?|in brief|conclusion)\b/i;
    const hasSummary = headings.some(h => summaryPattern.test(h.text));

    // Check table headers
    const tablesWithHeaders = Array.from(tables).filter(t => t.querySelector('th'));

    // Check for comparison patterns
    const mainText = extractMainText();
    const hasComparison = /\bvs\.?\b|\bversus\b|\bcompared to\b|\bdifferences? between\b/i.test(mainText);

    return {
      faqHeadingsCount: faqHeadings.length,
      faqHeadings: faqHeadings.slice(0, 10).map(h => h.text),
      detailsCount: details.length,
      orderedListCount: orderedLists.length,
      tableCount: tables.length,
      tablesWithHeadersCount: tablesWithHeaders.length,
      hasSummarySection: hasSummary,
      hasComparisonContent: hasComparison,
      hasFirstParagraphDefinition: hasDefinitionPattern(extractFirstParagraph())
    };
  }

  function hasDefinitionPattern(text) {
    if (!text) return false;
    return /\b\w[\w\s]*\s+is\s+(a|an|the)\s+\w+|\brefers to\b|\bmeans\b|\bis defined as\b/i.test(text);
  }

  function extractCrawlerMeta() {
    const directives = {};
    document.querySelectorAll('meta[name]').forEach(meta => {
      const name = meta.getAttribute('name').toLowerCase();
      const content = meta.getAttribute('content') || '';
      if (name === 'robots' || name.includes('bot') || name.includes('crawler')) {
        directives[meta.getAttribute('name')] = content;
      }
    });
    return directives;
  }

  // Run extraction
  const data = extractPageData();
  // Compute word count from main text
  data.wordCount = data.mainText ? data.mainText.trim().split(/\s+/).filter(w => w.length > 0).length : 0;

  data.internalLinkTotal = window.__geoLens_internalLinkTotal || data.internalLinks.length;

  return data;
})();
