// GEO Lens — DOM Helper Utilities

/**
 * Get the main content area of the page, excluding nav/header/footer/sidebar/ads.
 * Returns the best candidate element for main content.
 */
export function getMainContentElement(doc) {
  const candidates = [
    doc.querySelector('main'),
    doc.querySelector('[role="main"]'),
    doc.querySelector('article'),
    doc.querySelector('.post-content'),
    doc.querySelector('.entry-content'),
    doc.querySelector('.article-content'),
    doc.querySelector('.article-body'),
    doc.querySelector('.post-body'),
    doc.querySelector('#content'),
    doc.querySelector('#main-content'),
    doc.querySelector('.content'),
    doc.body
  ];
  return candidates.find(el => el !== null) || doc.body;
}

/**
 * Extract visible text from an element, stripping nav/footer/script/style.
 */
export function extractMainText(doc) {
  const main = getMainContentElement(doc);
  const clone = main.cloneNode(true);

  // Remove non-content elements
  const removeSelectors = [
    'nav', 'header', 'footer', 'aside', 'script', 'style', 'noscript',
    '.sidebar', '.widget', '.advertisement', '.ad', '.ads', '.banner',
    '[role="navigation"]', '[role="banner"]', '[role="complementary"]',
    '.cookie-notice', '.popup', '.modal', '.overlay', '.newsletter-signup'
  ];
  removeSelectors.forEach(sel => {
    clone.querySelectorAll(sel).forEach(el => el.remove());
  });

  return clone.textContent.replace(/\s+/g, ' ').trim();
}

/**
 * Count words in a text string.
 */
export function countWords(text) {
  if (!text || !text.trim()) return 0;
  return text.trim().split(/\s+/).filter(w => w.length > 0).length;
}

/**
 * Get all headings in document order with their levels.
 */
export function getHeadingStructure(doc) {
  const main = getMainContentElement(doc);
  const headings = main.querySelectorAll('h1, h2, h3, h4, h5, h6');
  return Array.from(headings).map(h => ({
    level: parseInt(h.tagName[1]),
    text: h.textContent.trim().slice(0, 200),
    tag: h.tagName.toLowerCase()
  }));
}

/**
 * Extract all JSON-LD blocks from the document.
 */
export function extractJsonLd(doc) {
  const results = [];
  doc.querySelectorAll('script[type="application/ld+json"]').forEach(script => {
    try {
      const parsed = JSON.parse(script.textContent);
      results.push(parsed);
    } catch (e) {
      // malformed JSON-LD — skip
    }
  });
  return results;
}

/**
 * Extract Microdata items from the document.
 */
export function extractMicrodata(doc) {
  const items = [];
  doc.querySelectorAll('[itemscope]').forEach(el => {
    if (!el.closest('[itemscope] [itemscope]')) {
      // Top-level itemscope only
      items.push(parseMicrodataItem(el));
    }
  });
  return items;
}

function parseMicrodataItem(el) {
  const item = {
    type: el.getAttribute('itemtype') || '',
    properties: {}
  };
  el.querySelectorAll('[itemprop]').forEach(prop => {
    const name = prop.getAttribute('itemprop');
    let value;
    if (prop.tagName === 'META') value = prop.getAttribute('content');
    else if (prop.tagName === 'LINK') value = prop.getAttribute('href');
    else if (prop.tagName === 'IMG') value = prop.getAttribute('src');
    else if (prop.tagName === 'TIME') value = prop.getAttribute('datetime') || prop.textContent;
    else value = prop.textContent.trim();
    if (!item.properties[name]) item.properties[name] = [];
    item.properties[name].push(value);
  });
  return item;
}

/**
 * Get all images in the main content area.
 */
export function getContentImages(doc) {
  const main = getMainContentElement(doc);
  return Array.from(main.querySelectorAll('img')).map(img => ({
    src: img.getAttribute('src') || img.getAttribute('data-src') || '',
    alt: img.getAttribute('alt'),
    hasAlt: img.hasAttribute('alt'),
    altQuality: rateAltText(img.getAttribute('alt')),
    isLazy: img.getAttribute('loading') === 'lazy' || !!img.getAttribute('data-src'),
    isModernFormat: isModernImageFormat(img),
    inFigure: !!img.closest('figure')
  }));
}

function rateAltText(alt) {
  if (!alt) return 'missing';
  if (alt.length === 0) return 'empty';
  if (['image', 'photo', 'picture', 'img', 'screenshot'].includes(alt.toLowerCase())) return 'generic';
  if (alt.length < 5) return 'too_short';
  if (alt.length > 150) return 'too_long';
  return 'good';
}

function isModernImageFormat(img) {
  const src = img.getAttribute('src') || '';
  const srcset = img.getAttribute('srcset') || '';
  const parent = img.closest('picture');
  if (parent) {
    const sources = parent.querySelectorAll('source');
    for (const s of sources) {
      const type = s.getAttribute('type') || '';
      if (type.includes('webp') || type.includes('avif')) return true;
    }
  }
  return /\.(webp|avif)/i.test(src) || /\.(webp|avif)/i.test(srcset);
}

/**
 * Get all internal links in the main content area.
 */
export function getInternalLinks(doc, origin) {
  const main = getMainContentElement(doc);
  const links = [];
  main.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href');
    if (!href) return;
    try {
      const url = new URL(href, origin);
      if (url.origin === origin) {
        links.push({
          href: url.href,
          text: a.textContent.trim().slice(0, 200),
          isDescriptive: isDescriptiveAnchorText(a.textContent.trim())
        });
      }
    } catch (e) { /* relative or invalid */ }
  });
  return links;
}

function isDescriptiveAnchorText(text) {
  if (!text || text.length < 3) return false;
  const generic = ['click here', 'read more', 'learn more', 'here', 'this', 'link', 'more', 'see more', 'find out'];
  return !generic.includes(text.toLowerCase());
}

/**
 * Check semantic HTML element usage.
 */
export function checkSemanticHTML(doc) {
  return {
    article: doc.querySelectorAll('article').length,
    section: doc.querySelectorAll('section').length,
    main: doc.querySelectorAll('main').length,
    aside: doc.querySelectorAll('aside').length,
    nav: doc.querySelectorAll('nav').length,
    header: doc.querySelectorAll('header').length,
    footer: doc.querySelectorAll('footer').length,
    time: doc.querySelectorAll('time[datetime]').length,
    figure: doc.querySelectorAll('figure').length,
    figcaption: doc.querySelectorAll('figcaption').length,
    dfn: doc.querySelectorAll('dfn').length,
    details: doc.querySelectorAll('details').length,
    summary: doc.querySelectorAll('summary').length
  };
}

/**
 * Get first N words from main content after the H1.
 */
export function getFirstParagraphText(doc, wordLimit = 60) {
  const main = getMainContentElement(doc);
  const h1 = main.querySelector('h1') || doc.querySelector('h1');
  let startElement = h1 ? h1.nextElementSibling : main.firstElementChild;

  while (startElement) {
    const text = startElement.textContent.trim();
    if (text.length > 20 && startElement.tagName !== 'H1' &&
        startElement.tagName !== 'H2' && startElement.tagName !== 'H3') {
      const words = text.split(/\s+/).slice(0, wordLimit).join(' ');
      return words;
    }
    startElement = startElement.nextElementSibling;
  }
  // Fallback: just get first words of main text
  const mainText = extractMainText(doc);
  return mainText.split(/\s+/).slice(0, wordLimit).join(' ');
}

/**
 * Check if text contains a definition pattern.
 */
export function hasDefinitionPattern(text) {
  if (!text) return false;
  const patterns = [
    /\b\w+\s+is\s+(a|an|the)\s+\w+/i,
    /\b\w+\s+refers to/i,
    /\b\w+\s+can be defined as/i,
    /\b\w+\s+means/i,
    /\b\w+\s+is defined as/i
  ];
  return patterns.some(p => p.test(text));
}
