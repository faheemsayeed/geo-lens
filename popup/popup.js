// GEO Lens — Popup Orchestrator
// Ties all modules together: data collection → analysis → UI rendering.

import { detectPageType } from '../modules/pageDetector.js';
import { checkCrawlers } from '../modules/crawlerChecker.js';
import { analyzeSchema } from '../modules/schemaAnalyzer.js';
import { scoreContent } from '../modules/contentScorer.js';
import { analyzeEEAT } from '../modules/eeatAnalyzer.js';
import { checkAnswerFormat } from '../modules/answerFormatChecker.js';
import { calculateScore, getScoreColor, getGrade } from '../modules/scoreEngine.js';
import { generateActionPlan } from '../modules/actionPlan.js';
import { generateSchemaTemplate } from '../utils/schemaTemplates.js';
import { PAGE_TYPE_LABELS } from '../utils/constants.js';
import { ENGINES, detectEngine } from '../pro/engines.js';

// ── State ──────────────────────────────────────────────────────────────────────
let auditResults = null;
let pageData = null;
let overridePageType = null;

// ── Init ───────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  bindUI();
  runAudit();
});

function bindUI() {
  // Tab switching
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Dimension bars → jump to tab
  document.querySelectorAll('.dim-bar').forEach(bar => {
    bar.addEventListener('click', () => switchTab(bar.dataset.tab));
  });

  // Override modal
  document.getElementById('override-btn').addEventListener('click', openOverrideModal);
  document.getElementById('override-cancel').addEventListener('click', closeOverrideModal);
  document.getElementById('override-confirm').addEventListener('click', applyOverride);
  document.getElementById('override-modal').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeOverrideModal();
  });

  // Schema generator modal
  document.getElementById('schema-gen-close').addEventListener('click', () => {
    document.getElementById('schema-gen-modal').classList.add('hidden');
  });
  document.getElementById('schema-gen-copy').addEventListener('click', () => {
    const code = document.getElementById('schema-gen-code').textContent;
    copyToClipboard(code);
    flashBtn(document.getElementById('schema-gen-copy'), 'Copied!');
  });

  // Retry
  document.getElementById('retry-btn').addEventListener('click', runAudit);

  // Export JSON
  document.getElementById('export-json-btn').addEventListener('click', exportAuditJson);

  // Citation Gap
  document.getElementById('gap-btn').addEventListener('click', () =>
    openGap({ gapPage: { url: pageData.url, renderedWords: pageData.wordCount } }));

  document.getElementById('footer-version').textContent = `v${chrome.runtime.getManifest().version} · GEO Lens`;
}

// ── Audit Pipeline ─────────────────────────────────────────────────────────────
async function runAudit() {
  showLoading('Extracting page data...');
  setProgress(10);

  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch (e) {
    showError('Could not access browser tab', e.message);
    return;
  }

  if (!tab || !tab.url) {
    showError('No active tab', 'Could not determine the current page URL.');
    return;
  }

  // Check for pages Chrome does not let extensions read
  const restriction = getRestrictedReason(tab.url);
  if (restriction) {
    showError('Cannot audit this page', restriction);
    return;
  }

  const engineId = detectEngine(tab.url);
  if (engineId) {
    await showAnswer(tab, engineId);
    return;
  }

  const privateKind = getPrivatePageKind(tab.url);
  if (privateKind) {
    showError(`This is ${privateKind === 'account' ? 'an' : 'a'} ${privateKind} page`,
      `${privateKind[0].toUpperCase() + privateKind.slice(1)} pages are personal to each visitor and are meant to stay out of search and AI answers, so there is nothing to optimize here.\n\nAudit a product, category or content page instead.`);
    return;
  }

  updateHeaderUrl(tab.url);

  // Step 1: Inject content script to extract DOM data
  setLoading('Extracting page DOM...');
  setProgress(20);

  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
    pageData = result;
  } catch (e) {
    showError('Cannot audit this page', friendlyInjectionError(e.message, tab.url));
    return;
  }

  if (pageData && pageData.contentType && !/html|xml/i.test(pageData.contentType)) {
    showError('Not a web page',
      `This tab shows a file of type ${pageData.contentType}, not an HTML page. GEO Lens audits HTML pages.\n\nOpen a regular web page and try again.`);
    return;
  }

  if (pageData && looksLikeNotFound(pageData)) {
    showError('This looks like a "page not found" page',
      'The tab shows an error page (404 / not found), so an audit would score the error page, not your content.\n\nOpen a live page and try again.');
    return;
  }

  if (pageData && looksLikeAccessBlock(pageData)) {
    showError('This page is blocking access',
      'The tab shows an access block or bot check (for example "Access denied" or a country block), so an audit would score the block page, not the site.\n\nOpen the page from a location or network the site allows, or pass the check, then try again.');
    return;
  }

  if (!pageData) {
    showError('Extraction failed', 'Could not read page content. The page may still be loading — try again.');
    return;
  }

  // Step 2: Fetch site files via background service worker
  setLoading('Fetching robots.txt, llms.txt, sitemap...');
  setProgress(40);

  let fetchResults = {};
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'fetchSiteFiles',
      origin: pageData.origin,
      pageUrl: pageData.url.split('#')[0],
      canonicalUrl: pageData.canonicalUrl || pageData.url.split(/[?#]/)[0]
    });
    if (response && response.success) {
      fetchResults = response.data;
    }
  } catch (e) {
    // Non-fatal — continue without fetch results
    console.warn('[GEO Lens] Fetch failed:', e);
  }

  // Step 3: Run all analysis modules
  setLoading('Analyzing page...');
  setProgress(60);

  try {
    const detection = detectPageType(pageData);
    const pageType = overridePageType || detection.detectedType;

    setProgress(70);
    const crawlerResults = checkCrawlers(pageData, fetchResults);
    const schemaResults = analyzeSchema(pageData, pageType);

    setProgress(80);
    const contentResults = scoreContent(pageData, pageType, schemaResults);
    const eeatResults = analyzeEEAT(pageData, schemaResults, pageType);
    const answerFormatResults = checkAnswerFormat(pageData, schemaResults, pageType);

    setProgress(90);
    const scoreResult = calculateScore(
      { crawler: crawlerResults, schema: schemaResults, content: contentResults,
        eeat: eeatResults, answerFormat: answerFormatResults },
      pageType, pageData.url
    );

    const actionPlan = generateActionPlan(
      { crawler: crawlerResults, schema: schemaResults, content: contentResults,
        eeat: eeatResults, answerFormat: answerFormatResults, score: scoreResult },
      pageType, pageData
    );

    auditResults = {
      detection, pageType, crawlerResults, schemaResults,
      contentResults, eeatResults, answerFormatResults,
      scoreResult, actionPlan
    };

    setProgress(100);
    renderResults(auditResults);

  } catch (e) {
    console.error('[GEO Lens] Analysis error:', e);
    showError('Analysis error', `An error occurred during analysis: ${e.message}`);
  }
}


// ── AI answer pages ────────────────────────────────────────────────────────────
// The tab holds an AI answer, not a page to audit: list what it cited and hand
// the list to Citation Gap.
async function showAnswer(tab, engineId) {
  updateHeaderUrl(tab.url);
  const label = ENGINES[engineId].label;
  let answer;
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['pro/answerSources.js'] });
    answer = result;
  } catch (e) {
    showError('Cannot read this answer', friendlyInjectionError(e.message, tab.url));
    return;
  }

  const { sources, question, scoped } = answer;
  document.getElementById('loading-state').classList.add('hidden');
  document.getElementById('answer-state').classList.remove('hidden');
  document.getElementById('answer-title').textContent = sources.length
    ? `${label} links to ${sources.length} page${sources.length === 1 ? '' : 's'} here`
    : `No linked sources found in this ${label} answer`;
  document.getElementById('answer-question').textContent = question;
  document.getElementById('answer-sources').innerHTML = sources
    .map(s => `<li title="${escAttr(s.url)}">${escHtml(s.url.replace(/^https?:\/\/(www\.)?/, ''))}</li>`).join('');
  document.getElementById('answer-note').textContent = sources.length
    ? (scoped ? 'Next, choose which of these to compare your page with.' : 'This list covers the whole chat page. On the next screen, untick links that are not sources for the answer.')
    : 'If the answer has a Sources panel, open it and click the icon again. You can also paste the links on the next screen.';
  document.getElementById('answer-compare-btn').onclick = () => openGap({ gapAnswer: { ...answer, engineId } });
}

async function openGap(handoff) {
  await chrome.storage.session.set(handoff);
  await chrome.tabs.create({ url: chrome.runtime.getURL('pro/gap.html') });
}

// ── Restricted / unreadable pages ──────────────────────────────────────────────
const NAVIGATE_MSG = '\n\nNavigate to a regular website and try again.';

function getRestrictedReason(url) {
  let u;
  try { u = new URL(url); } catch (e) { return 'This tab has no readable URL.' + NAVIGATE_MSG; }
  const scheme = u.protocol;
  if (['http:', 'https:'].includes(scheme)) {
    const host = u.hostname;
    if (host === 'chromewebstore.google.com' ||
        (host === 'chrome.google.com' && u.pathname.startsWith('/webstore')) ||
        host === 'microsoftedge.microsoft.com') {
      return 'Browsers do not allow extensions to read extension store pages.' + NAVIGATE_MSG;
    }
    if (/\.pdf$/i.test(u.pathname)) {
      return 'This tab shows a PDF. GEO Lens audits HTML pages, and Chrome does not let extensions read its PDF viewer.' + NAVIGATE_MSG;
    }
    return null;
  }
  if (scheme === 'file:') {
    return 'GEO Lens audits live web pages, not local files. AI crawlers can only see what is published on the web.' + NAVIGATE_MSG;
  }
  if (scheme === 'view-source:') {
    return 'This is a view-source tab. Open the page itself and run GEO Lens there.';
  }
  return 'GEO Lens cannot analyze browser pages, extension pages, or other internal pages.' + NAVIGATE_MSG;
}

// Cart, checkout and account pages are per-visitor and normally kept out of
// search on purpose (robots.txt Disallow, noindex). Auditing them produces
// advice such as "unblock AI crawlers" that would be wrong to follow.
function getPrivatePageKind(url) {
  let path;
  try { path = new URL(url).pathname.toLowerCase(); } catch (e) { return null; }
  if (/^\/([a-z]{2}(-[a-z]{2})?\/)?(cart|basket|bag|shopping-?cart|shopping-?bag)(\/|\.php|\.html?)?$/.test(path)) return 'cart';
  if (/^\/([a-z]{2}(-[a-z]{2})?\/)?checkouts?(\/|$)|\/\d+\/checkouts\//.test(path)) return 'checkout';
  if (/^\/([a-z]{2}(-[a-z]{2})?\/)?(account|my-account|customer\/account|login|log-in|signin|sign-in|register|wishlist|orders)(\/|$)/.test(path)) return 'account';
  return null;
}

function looksLikeNotFound(pd) {
  if ((pd.wordCount || 0) > 250) return false;
  const h1 = ((pd.headings || []).find(h => h.level === 1) || {}).text || '';
  const text = `${pd.title || ''} ${h1} ${(pd.mainText || '').slice(0, 300)}`;
  return /\b404\b|page (was )?not found|page (you|you're) (were )?looking for|could not be found|doesn['’]t exist/i.test(text);
}

function looksLikeAccessBlock(pd) {
  if ((pd.wordCount || 0) > 150) return false;
  const h1 = ((pd.headings || []).find(h => h.level === 1) || {}).text || '';
  const text = `${pd.title || ''} ${h1} ${(pd.mainText || '').slice(0, 300)}`;
  return /access (is )?denied|access to this page is (forbidden|denied)|country blocked|not available in your (country|region)|\b403\b|\bforbidden\b|attention required|just a moment\.{0,3}|verify (that )?you are (a )?human|checking your browser|request (was |has been )?blocked|you have been blocked|are you a robot|captcha/i.test(text);
}

function friendlyInjectionError(message, url) {
  const m = String(message || '');
  if (/error page/i.test(m)) {
    return 'This tab is showing a browser error page (the site did not load). Reload the page and try again once it loads.';
  }
  if (/extensions gallery|cannot be scripted/i.test(m)) {
    return 'Browsers do not allow extensions to read this page.' + NAVIGATE_MSG;
  }
  if (/permission|Cannot access/i.test(m)) {
    return 'Chrome blocked access to this page. Click the GEO Lens icon again while this tab is active. Some pages (browser pages, other extensions, PDFs) cannot be read by any extension.';
  }
  if (/No tab with id|tab was closed/i.test(m)) {
    return 'The tab was closed or changed while the audit was starting. Try again.';
  }
  return 'GEO Lens could not read this page. Reload it and try again.\n\nDetails: ' + m;
}

// ── Rendering ──────────────────────────────────────────────────────────────────
function renderResults(results) {
  const { detection, pageType, crawlerResults, schemaResults,
          contentResults, eeatResults, answerFormatResults,
          scoreResult, actionPlan } = results;

  // Show main content
  document.getElementById('loading-state').classList.add('hidden');
  document.getElementById('error-state').classList.add('hidden');
  document.getElementById('main-content').classList.remove('hidden');
  document.getElementById('footer').style.display = 'flex';

  // Score hero
  renderScoreHero(scoreResult, detection, pageType);

  // Dimension bars
  renderDimensionBars(scoreResult);

  // Action plan
  renderActionPlan(actionPlan);

  // Crawlers tab
  renderCrawlersTab(crawlerResults);

  // Schema tab
  renderSchemaTab(schemaResults, pageData);

  // Content tab
  renderContentTab(contentResults);

  // Details tab
  renderDetailsTab(eeatResults, answerFormatResults);
}

// ── Score Hero ─────────────────────────────────────────────────────────────────
function renderScoreHero(scoreResult, detection, pageType) {
  const { overall, grade } = scoreResult;
  const color = grade.color;

  // Animate gauge
  const circumference = 232.5;
  const fill = document.getElementById('gauge-fill');
  fill.style.stroke = color;

  requestAnimationFrame(() => {
    setTimeout(() => {
      const offset = circumference - (overall / 100) * circumference;
      fill.style.strokeDashoffset = offset;
    }, 50);
  });

  // Score number (count up animation)
  animateNumber(document.getElementById('score-number'), 0, overall, 1000, color);

  document.getElementById('score-grade-small').textContent = grade.grade;
  document.getElementById('score-grade-small').style.color = color;
  document.getElementById('grade-letter').textContent = grade.grade;
  document.getElementById('grade-letter').style.color = color;
  document.getElementById('grade-label').textContent = grade.label;

  // Page type badge
  const typeLabel = PAGE_TYPE_LABELS[pageType] || pageType.replace(/_/g, ' ');
  document.getElementById('page-type-label').textContent = typeLabel;

  const conf = Math.round((detection.confidence || 0) * 100);
  const confEl = document.getElementById('confidence-display');
  if (conf < 70) {
    confEl.textContent = ` (${conf}% confident)`;
    confEl.style.color = 'var(--score-warning)';
  }
}

function animateNumber(el, from, to, duration, color) {
  const start = performance.now();
  el.style.color = color;

  function update(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(from + (to - from) * eased);
    if (progress < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}

// ── Dimension Bars ─────────────────────────────────────────────────────────────
function renderDimensionBars(scoreResult) {
  const dims = scoreResult.dimensions;
  const map = [
    ['dim-crawler', 'dim-crawler-score', dims.crawlerAccess.score],
    ['dim-schema', 'dim-schema-score', dims.schemaReadiness.score],
    ['dim-content', 'dim-content-score', dims.contentExtractability.score],
    ['dim-eeat', 'dim-eeat-score', dims.eeatSignals.score],
    ['dim-answer', 'dim-answer-score', dims.answerFormat.score]
  ];

  map.forEach(([fillId, scoreId, score]) => {
    const fill = document.getElementById(fillId);
    const scoreEl = document.getElementById(scoreId);
    const color = getScoreColor(score);

    scoreEl.textContent = score;
    scoreEl.style.color = color;
    fill.style.background = color;

    setTimeout(() => { fill.style.width = score + '%'; }, 100);
  });
}

// ── Action Plan ────────────────────────────────────────────────────────────────
function renderActionPlan(recs) {
  const criticalCount = recs.filter(r => r.priority === 'critical').length;
  const banner = document.getElementById('critical-banner');
  const bannerText = document.getElementById('critical-banner-text');

  if (criticalCount > 0) {
    banner.classList.remove('hidden');
    bannerText.textContent = `${criticalCount} critical issue${criticalCount > 1 ? 's' : ''} found — fix these first for maximum AI visibility impact.`;
  }

  const list = document.getElementById('rec-list');
  if (recs.length === 0) {
    list.innerHTML = '<div class="no-results" style="padding:20px;text-align:center;color:var(--score-excellent)">🎉 No major issues found! Your page is well-optimized for AI search.</div>';
    return;
  }

  list.innerHTML = recs.map((rec, idx) => `
    <div class="rec-item" data-idx="${idx}">
      <div class="rec-header">
        <div class="priority-dot ${rec.priority}"></div>
        <span class="rec-category-badge">${rec.category}</span>
        ${rec.scope === 'site' ? `<span class="rec-site-scope-badge" title="This is a site-wide fix — applies to the whole domain, not just this page">🌐 Site-wide</span>` : ''}
        <span class="rec-title">${escHtml(rec.title)}</span>
        <span class="rec-impact">+${rec.estimatedImpact}pts</span>
        <span class="rec-expand">▼</span>
      </div>
      <div class="rec-body">
        <div class="rec-description">${escHtml(rec.description)}</div>
        <div class="rec-fix">${escHtml(rec.fix || '')}</div>
        <div class="rec-actions">
          <button class="copy-btn" data-copy="${escAttr(rec.fix || '')}">Copy Fix</button>
          ${rec.schemaTemplate ? `<button class="copy-btn" data-schema-type="${escAttr(rec.schemaType || '')}">Generate Schema</button>` : ''}
          <span class="effort-badge">Effort: ${rec.effort}</span>
        </div>
      </div>
    </div>
  `).join('');

  // Bind expand/collapse
  list.querySelectorAll('.rec-item').forEach(item => {
    item.querySelector('.rec-header').addEventListener('click', () => {
      item.classList.toggle('expanded');
    });
  });

  // Bind copy buttons
  list.querySelectorAll('.copy-btn[data-copy]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      copyToClipboard(btn.dataset.copy);
      flashBtn(btn, 'Copied!');
    });
  });

  // Bind schema generate buttons
  list.querySelectorAll('.copy-btn[data-schema-type]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const type = btn.dataset.schemaType;
      const template = generateSchemaTemplate(type, pageData);
      if (template) openSchemaGenModal(type, template);
    });
  });
}

// ── Crawlers Tab ───────────────────────────────────────────────────────────────
function renderCrawlersTab(crawlerResults) {
  const grid = document.getElementById('crawler-grid');
  const { crawlers, llmsTxt, sitemap, robotsTxt } = crawlerResults;

  grid.innerHTML = crawlers.map(c => `
    <div class="crawler-card" data-crawler="${escAttr(c.crawler)}">
      <div class="crawler-card-header">
        <div>
          <div class="crawler-name">${escHtml(c.crawler)}</div>
          <div class="crawler-org">${escHtml(c.org)}</div>
        </div>
        <span class="crawler-status-badge ${c.status}">
          ${statusEmoji(c.status)} ${statusLabel(c.status)}
        </span>
      </div>
      ${c.details ? `<div class="crawler-details">${escHtml(c.details)}</div>` : ''}
    </div>
  `).join('');

  // Toggle crawler details on click
  grid.querySelectorAll('.crawler-card').forEach(card => {
    card.addEventListener('click', () => {
      card.classList.toggle('expanded');
    });
  });

  // llms.txt card
  const llmsCard = document.getElementById('llms-card');
  if (llmsTxt.found) {
    const parsed = llmsTxt.parsed || {};
    const issues = llmsTxt.issues || [];
    llmsCard.innerHTML = `
      <div class="info-card">
        <div class="info-card-header">
          <span class="info-card-title">llms.txt</span>
          <span class="status-pill found">✓ Found</span>
        </div>
        <div class="info-card-body">
          <div class="info-card-url">${escHtml(llmsTxt.url || '')}</div>
          ${parsed.title ? `<div style="margin-top:6px"><strong>Title:</strong> ${escHtml(parsed.title)}</div>` : ''}
          ${parsed.description ? `<div><strong>Description:</strong> ${escHtml(parsed.description)}</div>` : ''}
          ${parsed.sections?.length ? `<div><strong>Sections:</strong> ${parsed.sections.map(s => escHtml(s.name)).join(', ')}</div>` : ''}
          ${issues.length > 0 ? `<div style="margin-top:4px;color:var(--score-warning)">⚠ Issues: ${issues.map(i => escHtml(i)).join('; ')}</div>` : ''}
        </div>
      </div>`;
  } else {
    llmsCard.innerHTML = `
      <div class="info-card">
        <div class="info-card-header">
          <span class="info-card-title">llms.txt</span>
          <span class="status-pill not-found">✗ Not found</span>
        </div>
        <div class="info-card-body">
          No llms.txt file found at /llms.txt or /.well-known/llms.txt.
          <br>Create one to explicitly guide AI crawlers about your content.
        </div>
      </div>`;
  }

  // Sitemap card
  const sitemapCard = document.getElementById('sitemap-card');
  if (sitemap.found) {
    const inc = sitemap.currentPageIncluded;
    const incLabel = inc === true ? '✓ Yes' : inc === false ? '⚠ Not listed' : '? Could not verify';
    const incColor = inc === true ? 'var(--score-good)' : inc === false ? 'var(--score-warning)' : 'var(--text-secondary, #9ca3af)';
    let detail = '';
    if (!sitemap.readable) {
      detail = '<div style="margin-top:4px">Declared in robots.txt but the browser could not read it (often hosted on another domain).</div>';
    } else {
      detail = `<div style="margin-top:4px">URLs checked: ${(sitemap.urlCount || 0).toLocaleString()}${sitemap.isSitemapIndex
        ? ` · sitemap index (${sitemap.childSitemapsChecked || 0} of ${sitemap.childSitemaps || 0} child sitemaps read)` : ''}</div>`;
    }
    sitemapCard.innerHTML = `
      <div class="info-card">
        <div class="info-card-header">
          <span class="info-card-title">XML sitemap</span>
          <span class="status-pill found">✓ Found</span>
        </div>
        <div class="info-card-body">
          <div class="info-card-url">${escHtml(sitemap.url || '')}</div>
          ${detail}
          <div>Current page in sitemap: <strong style="color:${incColor}">${incLabel}</strong></div>
        </div>
      </div>`;
  } else {
    sitemapCard.innerHTML = `
      <div class="info-card">
        <div class="info-card-header">
          <span class="info-card-title">XML sitemap</span>
          <span class="status-pill not-found">✗ Not found</span>
        </div>
        <div class="info-card-body">No sitemap found in robots.txt, at /sitemap.xml, or at /sitemap_index.xml.</div>
      </div>`;
  }
}

// ── Schema Tab ─────────────────────────────────────────────────────────────────
function renderSchemaTab(schemaResults, pageData) {
  const foundList   = document.getElementById('schema-found-list');
  const missingList = document.getElementById('missing-schema-list');

  const blocks = (schemaResults.blocks || schemaResults.found || [])
    .filter(s => !s.type.startsWith('__'));

  // ── Found Schemas (three-tier badges) ────────────────────────────────────
  if (blocks.length === 0) {
    foundList.innerHTML = '<div class="no-results">No structured data found on this page</div>';
  } else {
    foundList.innerHTML = blocks.map((s, i) => {
      const statusCls = `schema-status-${s.status || (s.validation?.valid ? 'valid_rich' : 'invalid')}`;
      const statusLabel = s.status === 'valid_rich'       ? '✅ Rich-ready'
                        : s.status === 'valid_incomplete' ? '⚠️ Incomplete'
                        : `❌ ${(s.errors || s.validation?.errors || []).length} error(s)`;

      const placementChip = (s.placement && s.placement !== 'appropriate')
        ? `<span class="schema-chip-placement-${s.placement === 'suboptimal' ? 'suboptimal' : 'wrong'}">${s.placement === 'suboptimal' ? '⚠ Suboptimal placement' : '✗ Wrong page type'}</span>`
        : '';

      // Attach a chip to any block that participates in a url_domain_mismatch.
      // Primary: per-block back-propagated array (set by analyzeSchema FIX 3).
      // Fallback: top-level affectedSources join (covers older cached results).
      const inUrlMismatch =
        (s.consistencyIssues || []).some(ci => ci.type === 'url_domain_mismatch') ||
        (schemaResults.consistencyIssues || []).some(ci =>
          ci.type === 'url_domain_mismatch' &&
          (ci.affectedSources || []).some(src => src === s.type || src.startsWith(s.type + '.'))
        );
      const urlMismatchChip = inUrlMismatch
        ? `<span class="schema-chip-graph-issue">🌐 Domain mismatch</span>`
        : '';

      // "Wrong URL" chip — fires when this block's url describes a different
      // page than the one it is embedded on (e.g. ContactPage on the homepage).
      const inSchemaUrlMismatch = (s.consistencyIssues || []).some(
        ci => ci.type === 'schema_url_mismatch'
      );
      const schemaUrlMismatchChip = inSchemaUrlMismatch
        ? `<span class="schema-chip-graph-issue">🔗 Wrong URL</span>`
        : '';

      const errors   = s.errors   || s.validation?.errors   || [];
      const warnings = s.warnings || s.validation?.warnings || [];
      const richMissing = s.missingRichProperties || [];

      return `
        <div class="schema-item" data-idx="${i}">
          <div class="schema-item-header">
            <span class="schema-type-badge" title="${escAttr(s.originalType ? s.originalType + ' (checked as ' + s.type + ')' : s.type)}">${escHtml(s.originalType || s.type)}</span>
            <span class="schema-format">${escHtml(s.format)}</span>
            <span class="${statusCls}">${statusLabel}</span>
            ${placementChip}
            ${urlMismatchChip}
            ${schemaUrlMismatchChip}
            <span class="rec-expand" style="margin-left:auto">▼</span>
          </div>
          <div class="schema-item-body">
            ${errors.length > 0 ? `<ul class="schema-error-list">${errors.map(e => `<li>${escHtml(e)}</li>`).join('')}</ul>` : ''}
            ${richMissing.length > 0 ? `
              <div class="schema-chip-data-issue" style="margin:4px 0">
                ⚠ Missing for rich results: <strong>${escHtml(richMissing.join(', '))}</strong>
              </div>` : ''}
            ${warnings.length > 0 ? `<ul class="schema-warning-list">${warnings.slice(0, 4).map(w => `<li>${escHtml(w)}</li>`).join('')}</ul>` : ''}
            ${errors.length === 0 && warnings.length === 0 && richMissing.length === 0
              ? '<div style="color:var(--score-excellent);font-size:12px">✅ Schema is rich-result ready!</div>'
              : ''}
          </div>
        </div>`;
    }).join('');

    foundList.querySelectorAll('.schema-item').forEach(item => {
      item.querySelector('.schema-item-header').addEventListener('click', () => {
        item.classList.toggle('expanded');
        item.querySelector('.rec-expand').style.transform =
          item.classList.contains('expanded') ? 'rotate(180deg)' : '';
      });
    });
  }

  // ── Missing Schemas ───────────────────────────────────────────────────────
  if ((schemaResults.missing || []).length === 0) {
    missingList.innerHTML = '<div class="no-results" style="color:var(--score-excellent)">✓ All recommended schemas present</div>';
  } else {
    missingList.innerHTML = schemaResults.missing.map(m => `
      <div class="missing-schema-item impact-${m.impact}">
        <div class="missing-schema-header">
          <span class="missing-schema-type">${escHtml(m.type)}</span>
          <span class="missing-schema-impact ${m.impact}">${m.impact === 'high' ? '🔴 Required' : '🟡 Recommended'}</span>
        </div>
        <div class="missing-schema-reason">${escHtml(m.reason)}</div>
        <button class="generate-btn" data-schema-type="${escAttr(m.type)}">⚡ Generate Schema</button>
      </div>
    `).join('');

    missingList.querySelectorAll('.generate-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.schemaType;
        const template = generateSchemaTemplate(type, pageData);
        if (template) openSchemaGenModal(type, template);
        else alert(`No template available for ${type} yet.`);
      });
    });
  }

  // ── Graph & Consistency Section ───────────────────────────────────────────
  const graphIssues        = schemaResults.graphIssues        || [];
  const consistencyIssues  = schemaResults.consistencyIssues  || [];
  const plausibilityIssues = schemaResults.plausibilityIssues || [];
  const allSecondaryIssues = [...graphIssues, ...consistencyIssues, ...plausibilityIssues];

  const gcSection = document.getElementById('schema-gc-section');
  const gcBody    = document.getElementById('schema-gc-body');
  if (gcSection && gcBody) {
    if (allSecondaryIssues.length === 0) {
      gcSection.style.display = 'none';
    } else {
      gcSection.style.display = '';
      gcBody.innerHTML = allSecondaryIssues.map(issue => {
        const chipCls = graphIssues.includes(issue)
          ? 'schema-chip-graph-issue'
          : plausibilityIssues.includes(issue)
            ? 'schema-chip-data-issue'
            : 'schema-chip-placement-suboptimal';
        const icon = issue.type === 'duplicate_id'              ? '🔗'
                   : issue.type === 'broken_reference'          ? '💔'
                   : issue.type === 'isolated_entity'           ? '🔌'
                   : issue.type === 'phone_country_mismatch'    ? '📞'
                   : issue.type === 'url_domain_mismatch'       ? '🌐'
                   : issue.type === 'schema_url_mismatch'       ? '🔗'
                   : issue.type === 'multiple_service_entities' ? '🗂️'
                   : issue.type === 'template_default_hours'    ? '🕐'
                   : issue.type === 'future_founding_date'      ? '📅'
                   : issue.type === 'future_published'          ? '📅'
                   : issue.type === 'past_event_no_end'         ? '⏰'
                   : issue.type === 'suspicious_rating'         ? '⭐'
                   : issue.type === 'rating_out_of_bounds'      ? '⚠️'
                   : '⚠️';
        return `<div class="gc-issue-row ${chipCls}">
          <span class="gc-issue-icon">${icon}</span>
          <span class="gc-issue-text">${escHtml(issue.detail)}</span>
        </div>`;
      }).join('');
    }
  }

  // ── Speakable ─────────────────────────────────────────────────────────────
  if (schemaResults.speakable?.recommendation) {
    document.getElementById('speakable-section').style.display = '';
    document.getElementById('speakable-card').innerHTML = `
      <div class="info-card-body">${escHtml(schemaResults.speakable.recommendation)}</div>
    `;
  }
}

// ── Content Tab ────────────────────────────────────────────────────────────────
function renderContentTab(contentResults) {
  const grid = document.getElementById('content-metrics-grid');

  const wc = contentResults.wordCount;
  const wcColor = getScoreColor(wc.score);

  grid.innerHTML = `
    <div class="content-metric">
      <div class="content-metric-label">Word Count</div>
      <div class="content-metric-value" style="color:${wcColor}">${wc.count.toLocaleString()}</div>
      <div class="content-metric-sub">Ideal: ${wc.benchmark}</div>
      <span class="content-metric-status status-${wc.status}">${wc.status.replace('_', ' ')}</span>
    </div>
    <div class="content-metric">
      <div class="content-metric-label">H1 Count</div>
      <div class="content-metric-value" style="color:${contentResults.headingHierarchy.h1Count === 1 ? 'var(--score-excellent)' : 'var(--score-critical)'}">
        ${contentResults.headingHierarchy.h1Count}
      </div>
      <div class="content-metric-sub">${contentResults.headingHierarchy.h1Count === 1 ? '✓ Perfect' : contentResults.headingHierarchy.h1Count === 0 ? '✗ Missing' : '✗ Too many'}</div>
    </div>
    <div class="content-metric">
      <div class="content-metric-label">Images</div>
      <div class="content-metric-value">${(pageData.imageTotal ?? contentResults.images.total).toLocaleString()}</div>
      <div class="content-metric-sub">Alt text: ${contentResults.images.withAlt}/${contentResults.images.total}${(pageData.imageTotal ?? 0) > contentResults.images.total ? ' (first ' + contentResults.images.total + ' checked)' : ''}</div>
    </div>
    <div class="content-metric">
      <div class="content-metric-label">Internal Links</div>
      <div class="content-metric-value" style="color:${getScoreColor(contentResults.internalLinks.score)}">${(Math.max(pageData.internalLinkTotal ?? 0, contentResults.internalLinks.count)).toLocaleString()}</div>
      <div class="content-metric-sub">Descriptive: ${contentResults.internalLinks.descriptiveAnchors}${(pageData.internalLinkTotal ?? 0) > contentResults.internalLinks.count ? ' of first ' + contentResults.internalLinks.count : ''}</div>
    </div>
    <div class="content-metric">
      <div class="content-metric-label">Semantic HTML</div>
      <div class="content-metric-value" style="color:${getScoreColor(contentResults.semanticHTML.score)}">${contentResults.semanticHTML.score}</div>
      <div class="content-metric-sub">Score / 100</div>
    </div>
    <div class="content-metric">
      <div class="content-metric-label">Direct Answer</div>
      <div class="content-metric-value" style="color:${getScoreColor(contentResults.directAnswer.score)}">${contentResults.directAnswer.score}</div>
      <div class="content-metric-sub">${contentResults.directAnswer.hasDefinition ? '✓ Definition found' : '✗ No clear definition'}</div>
    </div>
  `;

  // Heading tree
  const headingTree = document.getElementById('heading-tree');
  if (contentResults.headingHierarchy.headings.length > 0) {
    headingTree.innerHTML = `
      <div class="heading-tree-title">Heading Structure</div>
      ${contentResults.headingHierarchy.headings.map(h => `
        <div class="heading-item" style="padding-left:${(h.level - 1) * 14}px">
          <span class="heading-tag">H${h.level}</span>
          <span class="heading-text">${escHtml(h.text)}</span>
        </div>
      `).join('')}
    `;
  }

  // Issues
  const allIssues = [
    ...(contentResults.headingHierarchy.issues || []),
    ...(contentResults.semanticHTML.issues || []),
    ...(contentResults.images.issues || [])
  ];

  const issuesList = document.getElementById('content-issues-list');
  if (allIssues.length > 0) {
    issuesList.innerHTML = allIssues.map(i => `
      <div class="issue-item">${escHtml(i)}</div>
    `).join('');
  }
}

// ── Details Tab ────────────────────────────────────────────────────────────────
function renderDetailsTab(eeatResults, answerFormatResults) {
  const eeatRows = document.getElementById('eeat-rows');
  const eeatDimensions = [
    { label: 'Author', key: 'author', data: eeatResults.author },
    { label: 'Publication Dates', key: 'dates', data: eeatResults.dates },
    { label: 'Organization', key: 'organization', data: eeatResults.organization },
    { label: 'Trust Signals', key: 'trust', data: eeatResults.trust },
    { label: 'Experience', key: 'experience', data: eeatResults.experience }
  ];

  eeatRows.innerHTML = eeatDimensions.map(({ label, data }) => {
    const score = data?.score ?? 0;
    const color = getScoreColor(score);
    const issues = data?.issues || [];
    return `
      <div class="eeat-row">
        <span class="eeat-label">${escHtml(label)}</span>
        <div class="mini-score-bar">
          <div class="mini-score-fill" style="width:${score}%;background:${color}"></div>
        </div>
        <span class="eeat-score-mini" style="color:${color}">${score}</span>
      </div>
      ${issues.length > 0 ? `<div style="padding:2px 0 4px 0;font-size:11px;color:var(--text-secondary)">${issues.slice(0,2).map(i => `<div>• ${escHtml(i)}</div>`).join('')}</div>` : ''}
    `;
  }).join('');

  // Answer format
  const afRows = document.getElementById('answer-format-rows');
  const afDims = [
    { label: 'FAQ Sections', score: answerFormatResults.faq.score, detail: `${answerFormatResults.faq.found} found, schema: ${answerFormatResults.faq.hasSchema ? '✓' : '✗'}` },
    { label: 'How-To Steps', score: answerFormatResults.howTo.score, detail: `${answerFormatResults.howTo.steps} ordered list(s)` },
    { label: 'Tables', score: answerFormatResults.tables.score, detail: `${answerFormatResults.tables.found} table(s)` },
    { label: 'Summary Section', score: answerFormatResults.summary.score, detail: answerFormatResults.summary.found ? '✓ Found' : '✗ Missing' },
    { label: 'Definition Format', score: answerFormatResults.definitions.score, detail: answerFormatResults.definitions.found ? '✓ Found in opening' : '✗ Not found' }
  ];

  afRows.innerHTML = afDims.map(({ label, score, detail }) => {
    const color = getScoreColor(score);
    return `
      <div class="eeat-row">
        <span class="eeat-label">${escHtml(label)}</span>
        <div class="mini-score-bar">
          <div class="mini-score-fill" style="width:${score}%;background:${color}"></div>
        </div>
        <span class="eeat-score-mini" style="color:${color}">${score}</span>
      </div>
      <div style="font-size:10px;color:var(--text-tertiary);padding:0 0 4px 0">${escHtml(detail)}</div>
    `;
  }).join('');
}

// ── Override Modal ─────────────────────────────────────────────────────────────
function openOverrideModal() {
  const currentType = auditResults?.pageType || 'generic';
  const options = document.getElementById('override-options');

  options.innerHTML = Object.entries(PAGE_TYPE_LABELS).map(([value, label]) => `
    <label class="modal-option">
      <input type="radio" name="page-type" value="${escAttr(value)}" ${value === currentType ? 'checked' : ''}>
      <span class="modal-option-label">${escHtml(label)}</span>
    </label>
  `).join('');

  document.getElementById('override-modal').classList.remove('hidden');
}

function closeOverrideModal() {
  document.getElementById('override-modal').classList.add('hidden');
}

async function applyOverride() {
  const selected = document.querySelector('input[name="page-type"]:checked');
  if (!selected) return;
  overridePageType = selected.value;
  closeOverrideModal();
  await runAudit();
}

// ── Schema Generator Modal ─────────────────────────────────────────────────────
function openSchemaGenModal(type, template) {
  document.getElementById('schema-gen-subtitle').textContent =
    `Generated ${type} JSON-LD — copy into your page's <head>`;
  document.getElementById('schema-gen-code').textContent =
    JSON.stringify(template, null, 2);
  document.getElementById('schema-gen-modal').classList.remove('hidden');
}

// ── JSON Export ────────────────────────────────────────────────────────────────

/**
 * Click handler for #export-json-btn.
 * Builds the full audit export object and triggers a .json download.
 */
function exportAuditJson() {
  if (!auditResults || !pageData) return;

  const btn = document.getElementById('export-json-btn');
  const exportObj  = buildAuditExport(auditResults, pageData);
  const filename   = buildExportFilename(pageData.url);
  downloadJson(exportObj, filename);
  flashBtn(btn, '✓ Saved!');
}

/**
 * Assemble the complete, self-contained audit export object.
 * Every number, issue, rec, and raw schema block is included.
 * The `validation` alias on each schema block is deliberately omitted
 * (redundant — errors/warnings/status are already at the top level of
 * each block).
 */
function buildAuditExport(results, pd) {
  const {
    detection, pageType,
    crawlerResults, schemaResults,
    contentResults, eeatResults, answerFormatResults,
    scoreResult, actionPlan
  } = results;

  // ── Schema blocks — spread to capture all fields automatically. ─────────────
  // The `validation` and `valid` aliases on block objects are registered with
  // enumerable: false (Object.defineProperty), so spread skips them already —
  // no explicit exclusion needed. Future fields added to blocks flow through.
  const schemaBlocks = (schemaResults.blocks || [])
    .filter(b => !b.type.startsWith('__'))
    .map(b => ({ ...b }));

  return {
    exportVersion: '1.0',
    exportedAt:    new Date().toISOString(),
    tool: { name: 'GEO Lens', version: '1.0.0' },

    // ── Page identity + detector trace ─────────────────────────────────────
    page: {
      url:                pd.url       || '',
      title:              pd.title     || '',
      detectedPageType:   pageType,
      pageTypeConfidence: detection.confidence,
      // Human-readable signals that fired during detection, e.g.
      // "URL is root path (homepage)", "Organization/WebSite schema detected"
      pageTypeSignals:    detection.signals  || [],
      // Raw score accumulated per type — useful for diagnosing close calls
      pageTypeScores:     detection.scores   || {},
      // The second-place type (null when only one type scored above 0)
      pageTypeRunnerUp:   detection.runnerUp || null
    },

    // ── Composite GEO score ─────────────────────────────────────────────────
    score: {
      overall: scoreResult.overall,
      grade:   scoreResult.grade?.grade,
      label:   scoreResult.grade?.label,
      // Each dimension: { score, weight, weighted (contribution to overall) }
      dimensions: scoreResult.dimensions,
      // Convenience flat map of weights actually used for this page type
      weights: Object.fromEntries(
        Object.entries(scoreResult.dimensions).map(([k, v]) => [k, v.weight])
      )
    },

    // ── Schema analysis ─────────────────────────────────────────────────────
    schema: {
      score:             schemaResults.score,
      summary:           schemaResults.summary           || {},
      blocks:            schemaBlocks,
      graphIssues:       schemaResults.graphIssues        || [],
      consistencyIssues: schemaResults.consistencyIssues  || [],
      plausibilityIssues: schemaResults.plausibilityIssues || [],
      missing:           schemaResults.missing            || [],
      duplicates:        schemaResults.duplicates         || [],
      speakable:         schemaResults.speakable          || null
    },

    // ── Other dimensions (full module output) ───────────────────────────────
    crawlAccess:  crawlerResults,
    content:      contentResults,
    eeat:         eeatResults,
    answerFormat: answerFormatResults,

    // ── Ranked action plan ──────────────────────────────────────────────────
    // Spread each rec so future fields (scope, siteResource, etc.) flow
    // through automatically without needing this list to be updated.
    actionPlan: (actionPlan || []).map(rec => ({ ...rec })),

    // ── Raw extracted data (debug) ──────────────────────────────────────────
    raw: {
      // Original parsed JSON-LD <script> blocks, unmodified
      schemaBlocksFound: pd.jsonLdBlocks   || [],
      // Microdata items extracted from the DOM
      microdataItems:    pd.microdataItems || []
    }
  };
}

/** Build the download filename: geo-lens-{hostname}-{YYYY-MM-DD-HHMM}.json */
function buildExportFilename(url) {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '');
    const now  = new Date();
    const pad  = n => String(n).padStart(2, '0');
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
    return `geo-lens-${hostname}-${date}-${time}.json`;
  } catch {
    return `geo-lens-export-${Date.now()}.json`;
  }
}

/** Serialize obj to a pretty-printed JSON file and trigger a browser download. */
function downloadJson(obj, filename) {
  const json = JSON.stringify(obj, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href     = blobUrl;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke after a short delay so the download has time to start
  setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
}

// ── Tab Switching ──────────────────────────────────────────────────────────────
function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `panel-${tabName}`);
  });
}

// ── UI State Helpers ───────────────────────────────────────────────────────────
function showLoading(text) {
  document.getElementById('loading-state').classList.remove('hidden');
  document.getElementById('error-state').classList.add('hidden');
  document.getElementById('main-content').classList.add('hidden');
  document.getElementById('footer').style.display = 'none';
  setLoading(text);
}

function setLoading(text) {
  const el = document.getElementById('loading-text');
  if (el) el.textContent = text;
}

function setProgress(pct) {
  const bar = document.getElementById('progress-bar');
  if (bar) bar.style.width = pct + '%';
}

function showError(title, message) {
  document.getElementById('loading-state').classList.add('hidden');
  document.getElementById('error-state').classList.remove('hidden');
  document.getElementById('main-content').classList.add('hidden');
  document.getElementById('footer').style.display = 'none';
  document.getElementById('error-title').textContent = title;
  document.getElementById('error-message').textContent = message;
}

function updateHeaderUrl(url) {
  const el = document.getElementById('header-url');
  if (el) {
    try {
      const u = new URL(url);
      el.textContent = u.hostname + u.pathname;
      el.title = url;
    } catch (e) {
      el.textContent = url;
    }
  }
}

// ── Utility ────────────────────────────────────────────────────────────────────
function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escAttr(str) {
  return escHtml(str);
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    // Fallback for restricted contexts
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

function flashBtn(btn, text) {
  const original = btn.textContent;
  btn.textContent = text;
  btn.classList.add('copied');
  setTimeout(() => {
    btn.textContent = original;
    btn.classList.remove('copied');
  }, 1800);
}

function statusEmoji(status) {
  return { allowed: '✅', blocked: '❌', no_rule: '⚠️', unknown: '❓' }[status] || '❓';
}

function statusLabel(status) {
  return { allowed: 'Allowed', blocked: 'Blocked', no_rule: 'No Rule', unknown: 'Unknown' }[status] || status;
}
