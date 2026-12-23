// GEO Lens Pro — reads the traits compared by Citation Gap from a page's raw HTML.
// The HTML is parsed, never run, so this is what a crawler without JavaScript gets.

import { keyTerms, sharedTerms } from './text.js';

const NOISE = 'script, style, noscript, template, svg, nav, header, footer, aside, button, select, iframe, ' +
  '[role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [role="dialog"], [aria-modal="true"], ' +
  '#onetrust-consent-sdk, #CybotCookiebotDialog, [id*="cookie-banner"], [class*="cookie-banner"], [class*="cookie-notice"], ' +
  '[id*="consent-banner"], [class*="consent-banner"], [class*="related-posts"]';

const PRICE = /(?:[$€£¥₹৳]\s?\d)|(?:\b(?:USD|EUR|GBP|CHF|SGD|AUD|CAD|BDT)\s?\d)|(?:\d\s?(?:€|USD|EUR|GBP|CHF|SGD|AUD|CAD|BDT)\b)/;
const FIRST_HAND = /\b(?:we|i)(?:['’]ve| have)? (?:personally )?(?:tested|tried|measured|compared|reviewed|bought|spent|installed|benchmarked)\b|\bin (?:my|our) (?:experience|testing|tests)\b|\bhands-on\b/i;
const FAQ_HEADING = /\bfaqs?\b|frequently asked/i;
const QUESTION_HEADING = /^(?:what|how|why|when|who|can|does|do|is|are|should|which|where)\b.*\?/i;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// Fewer words than this in the raw HTML means the content is loaded by script.
export const MIN_READABLE_WORDS = 150;
const OPENING_WORDS = 120;

/**
 * @param {Document} doc - parsed raw HTML
 * @param {string} question - the question asked of the AI engine
 */
export function extractTraits(doc, question, now = Date.now()) {
  const jsonLd = readJsonLd(doc);
  const h1 = doc.querySelector('h1');
  const main = pickMain(doc);
  const body = main.cloneNode(true);
  body.querySelectorAll(NOISE).forEach(el => el.remove());
  separateBlocks(body);

  const text = squash(body.textContent);
  const words = (text.match(/[\p{L}\p{N}]\S*/gu) || []).length;
  const headings = [...body.querySelectorAll('h1, h2, h3')].map(h => squash(h.textContent)).filter(Boolean);
  const h1Text = squash(h1?.textContent);
  const title = squash(doc.querySelector('title')?.textContent);

  const terms = keyTerms(question);
  const opening = openingText(text, h1Text);
  const updated = latestDate(doc, main, jsonLd, now);

  return {
    title: title || h1Text,
    words,
    readable: words >= MIN_READABLE_WORDS,
    openingShare: terms.length ? sharedTerms(terms, opening) / terms.length : null,
    updated: updated ? new Date(updated).toISOString().slice(0, 10) : null,
    traits: {
      opening: terms.length ? sharedTerms(terms, opening) / terms.length >= 0.5 : null,
      fresh: updated ? now - updated <= YEAR_MS : false,
      yearInTitle: new RegExp(`\\b(?:${new Date(now).getFullYear()}|${new Date(now).getFullYear() + 1})\\b`).test(`${title} ${h1Text}`),
      table: [...body.querySelectorAll('table')].some(isDataTable),
      list: [...body.querySelectorAll('ul, ol')].some(l => l.children.length >= 3 && squash(l.textContent).split(' ').length >= 15),
      faq: headings.some(h => FAQ_HEADING.test(h)) || headings.filter(h => QUESTION_HEADING.test(h)).length >= 3 || hasType(jsonLd, 'FAQPage'),
      prices: PRICE.test(text),
      firstHand: FIRST_HAND.test(text)
    },
    headings,
    text: text.slice(0, 60000)
  };
}

function pickMain(doc) {
  // Prefer the first candidate that actually holds the content: some templates
  // ship an empty <main> or a short teaser <article> first.
  const candidates = [...doc.querySelectorAll('main, [role="main"], article, .entry-content, .post-content, .article-body, #content')];
  const size = el => el.textContent.length;
  const bodySize = doc.body ? size(doc.body) : 0;
  return candidates.find(el => size(el) > bodySize * 0.3) || doc.body || doc.documentElement;
}

/** textContent joins blocks without a gap ("Price$10Rating"); add one after each block. */
function separateBlocks(root) {
  root.querySelectorAll('p, div, li, td, th, tr, br, h1, h2, h3, h4, h5, h6, dt, dd, section, figcaption, blockquote')
    .forEach(el => el.after(' . '));
}

function openingText(text, h1Text) {
  const at = h1Text ? text.indexOf(h1Text) : -1;
  const from = at >= 0 ? text.slice(at + h1Text.length) : text;
  return from.split(' ').filter(w => w !== '.').slice(0, OPENING_WORDS).join(' ');
}

function isDataTable(t) {
  if (t.getAttribute('role') === 'presentation') return false;
  const rows = [...t.querySelectorAll('tr')];
  return rows.length >= 2 && rows.filter(r => r.querySelectorAll('td, th').length >= 2).length >= 2;
}

function readJsonLd(doc) {
  const out = [];
  doc.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
    try { collect(JSON.parse(s.textContent), out, 0); } catch (e) { /* malformed block: the free audit reports it */ }
  });
  return out;
}

function collect(node, out, depth) {
  if (!node || typeof node !== 'object' || depth > 6) return;
  if (Array.isArray(node)) { node.forEach(n => collect(n, out, depth + 1)); return; }
  if (node['@type']) out.push(node);
  Object.values(node).forEach(v => collect(v, out, depth + 1));
}

function hasType(nodes, type) {
  return nodes.some(n => [].concat(n['@type']).includes(type));
}

function latestDate(doc, main, jsonLd, now) {
  // Page-level types only: a review or comment inside the page has its own date.
  const pageNodes = jsonLd.filter(n => [].concat(n['@type']).some(t => /Article|Posting|WebPage|FAQPage|HowTo|Report/.test(String(t))));
  const meta = [...doc.querySelectorAll('meta[property="article:modified_time"], meta[property="article:published_time"], meta[property="og:updated_time"], meta[itemprop="dateModified"], meta[itemprop="datePublished"]')]
    .map(m => m.getAttribute('content'));
  let found = validDates([...pageNodes.flatMap(n => [n.dateModified, n.datePublished]), ...meta], now);
  if (!found.length) {
    found = validDates([...main.querySelectorAll('time[datetime]')].slice(0, 3).map(t => t.getAttribute('datetime')), now);
  }
  return found.length ? Math.max(...found) : null;
}

function validDates(values, now) {
  return values.filter(v => typeof v === 'string').map(v => Date.parse(v))
    .filter(t => Number.isFinite(t) && t > Date.UTC(1995, 0) && t <= now + 24 * 60 * 60 * 1000);
}

function squash(s) {
  return (s || '').replace(/(?:\s*\.\s+){2,}/g, ' . ').replace(/\s+/g, ' ').trim();
}

