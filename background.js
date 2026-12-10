// GEO Lens — Background Service Worker (Manifest V3)
// Handles fetch requests from popup (robots.txt, llms.txt, sitemaps)
// IMPORTANT: Do NOT store persistent state here — service worker terminates when idle.

const FETCH_TIMEOUT_MS = 5000;

// Read caps: enough to analyse each file without downloading multi-MB bodies.
const CAP_TEXT = 512 * 1024;          // robots.txt, llms.txt
const CAP_LLMS_FULL = 64 * 1024;      // llms-full.txt: only presence + header are checked
const CAP_SITEMAP = 10 * 1024 * 1024; // sitemap files (50 MB max by spec; most are far smaller)
const MAX_SITEMAP_CANDIDATES = 8;
const MAX_CHILD_SITEMAPS = 15;

/**
 * Fetch with timeout and a byte cap. Reads the body as a stream and stops at
 * maxBytes, so a huge file never gets downloaded in full. Gzipped bodies
 * (e.g. sitemap.xml.gz served as application/gzip) are decompressed.
 */
async function safeFetch(url, maxBytes = CAP_TEXT) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'Accept': 'text/plain,text/html,application/xml,*/*' }
    });
    const contentType = response.headers.get('content-type') || '';
    const { bytes, truncated } = await readCapped(response, maxBytes, controller);
    clearTimeout(timer);

    let data = bytes;
    if (data.length > 2 && data[0] === 0x1f && data[1] === 0x8b) {
      data = await gunzip(data, maxBytes);
    }
    const text = new TextDecoder('utf-8').decode(data);
    return { ok: response.ok, status: response.status, text, url: response.url, contentType, truncated, error: null };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      status: 0,
      text: '',
      url,
      contentType: '',
      truncated: false,
      error: err.name === 'AbortError' ? 'timeout' : err.message
    };
  }
}

async function readCapped(response, maxBytes, controller) {
  if (!response.body) return { bytes: new Uint8Array(0), truncated: false };
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
    if (total >= maxBytes) {
      truncated = true;
      try { await reader.cancel(); } catch (e) { /* ignore */ }
      break;
    }
  }
  const bytes = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const c of chunks) {
    const take = Math.min(c.length, bytes.length - offset);
    bytes.set(c.subarray(0, take), offset);
    offset += take;
    if (offset >= bytes.length) break;
  }
  return { bytes, truncated };
}

async function gunzip(bytes, maxBytes) {
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const { bytes: out } = await readCapped(new Response(stream), maxBytes);
    return out;
  } catch (e) {
    return bytes;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function looksLikeHtml(res) {
  const head = (res.text || '').trimStart().slice(0, 200).toLowerCase();
  return /text\/html/i.test(res.contentType || '') ||
    head.startsWith('<!doctype html') || head.startsWith('<html');
}

/** A robots.txt response that is really an HTML "not found" page counts as missing. */
function validRobots(res) {
  return res.ok && !!res.text && !looksLikeHtml(res);
}

function sitemapKind(text) {
  if (!text) return null;
  const head = text.slice(0, 5000);
  if (/<sitemapindex[\s>]/i.test(head)) return 'index';
  if (/<urlset[\s>]/i.test(head)) return 'urlset';
  return null;
}

function extractLocs(text) {
  const out = [];
  for (const m of text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*(.*?)\s*(?:\]\]>)?\s*<\/loc>/gi)) {
    out.push(m[1].trim().replace(/&amp;/g, '&'));
  }
  return out;
}

function normalizeUrl(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, '') || '/';
    return `${u.host.replace(/^www\./, '')}${path}${u.search}`.toLowerCase();
  } catch (e) {
    return String(url).toLowerCase();
  }
}

function robotsSitemapUrls(robotsText) {
  const urls = [];
  for (const line of robotsText.split(/\r?\n/)) {
    const m = line.match(/^\s*sitemap\s*:\s*(\S+)/i);
    if (m) urls.push(m[1]);
  }
  return urls;
}

/** Rank child sitemaps so the ones most likely to hold the current page are checked first. */
function rankChildren(children, pageUrl) {
  let segs = [];
  try { segs = new URL(pageUrl).pathname.split('/').filter(Boolean).map(s => s.toLowerCase()); } catch (e) { /* ignore */ }
  const score = loc => {
    const l = loc.toLowerCase();
    let s = 0;
    for (const seg of segs.slice(0, 2)) if (seg.length > 1 && l.includes(seg)) s += 3;
    if (/page|post|product|article|blog|news|categor|service/.test(l)) s += 1;
    if (/image|video|author|tag/.test(l)) s -= 1;
    return s;
  };
  return children
    .map((loc, i) => ({ loc, i, s: score(loc) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(x => x.loc);
}

/**
 * Find the site's sitemap(s) and check whether the current page is listed.
 * Looks at robots.txt Sitemap: lines, /sitemap.xml and /sitemap_index.xml,
 * and follows sitemap indexes into their child sitemaps.
 *
 * currentPageIncluded is true / false only when the answer is certain;
 * null means "could not verify" (e.g. a large index where only some child
 * sitemaps were checked, or a sitemap on another host the browser blocks).
 */
async function discoverSitemaps(origin, robotsText, pageUrls) {
  const declared = robotsText ? robotsSitemapUrls(robotsText) : [];
  // Subdirectory installs (e.g. WordPress at /blog/) keep their own sitemap there.
  let subdir = [];
  try {
    const seg = new URL(pageUrls[0]).pathname.split('/').filter(Boolean)[0];
    if (seg && !seg.includes('.')) subdir = [`${origin}/${seg}/sitemap_index.xml`, `${origin}/${seg}/sitemap.xml`];
  } catch (e) { /* ignore */ }
  const candidates = [...new Set([...declared.slice(0, 4), `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, ...subdir])]
    .slice(0, MAX_SITEMAP_CANDIDATES);

  const fetched = await Promise.all(candidates.map(u => safeFetch(u, CAP_SITEMAP)));
  const valid = [];
  const unreadableDeclared = [];
  fetched.forEach((res, i) => {
    const kind = res.ok ? sitemapKind(res.text) : null;
    if (kind) valid.push({ url: res.url || candidates[i], kind, res });
    else if (declared.includes(candidates[i])) unreadableDeclared.push(candidates[i]);
  });

  const targets = new Set(pageUrls.filter(Boolean).map(normalizeUrl));
  const seenUrlsets = new Set();
  let urlCount = 0;
  let included = false;
  let incomplete = false;
  let isIndex = false;
  let childTotal = 0;
  let childChecked = 0;

  const scanUrlset = (url, text, truncated) => {
    if (seenUrlsets.has(url)) return;
    seenUrlsets.add(url);
    const locs = extractLocs(text);
    urlCount += locs.length;
    if (truncated) incomplete = true;
    if (!included && locs.some(l => targets.has(normalizeUrl(l)))) included = true;
  };

  const children = [];
  for (const v of valid) {
    if (v.kind === 'urlset') scanUrlset(v.url, v.res.text, v.res.truncated);
    else {
      isIndex = true;
      children.push(...extractLocs(v.res.text));
      if (v.res.truncated) incomplete = true;
    }
  }

  const uniqueChildren = [...new Set(children)].filter(c => !seenUrlsets.has(c));
  childTotal = uniqueChildren.length;
  if (!included && uniqueChildren.length) {
    const toCheck = rankChildren(uniqueChildren, pageUrls[0]).slice(0, MAX_CHILD_SITEMAPS);
    const childRes = await Promise.all(toCheck.map(u => safeFetch(u, CAP_SITEMAP)));
    childRes.forEach((res, i) => {
      if (res.ok && sitemapKind(res.text) === 'urlset') {
        childChecked++;
        scanUrlset(toCheck[i], res.text, res.truncated);
      } else {
        incomplete = true;
      }
    });
    if (toCheck.length < uniqueChildren.length) incomplete = true;
  }

  const found = valid.length > 0 || unreadableDeclared.length > 0;
  let currentPageIncluded;
  if (included) currentPageIncluded = true;
  else if (valid.length === 0 || incomplete) currentPageIncluded = null;
  else currentPageIncluded = false;

  return {
    found,
    url: valid[0]?.url || unreadableDeclared[0] || null,
    declaredInRobots: declared,
    readable: valid.length > 0,
    isSitemapIndex: isIndex,
    childSitemaps: childTotal,
    childSitemapsChecked: childChecked,
    urlCount,
    currentPageIncluded,
    error: found ? null : 'not_found'
  };
}

/**
 * Fetch robots.txt, llms.txt (two locations), llms-full.txt and sitemaps for a given origin.
 */
async function fetchSiteFiles(origin, pageUrl, canonicalUrl) {
  const [robots, llmsTxt, llmsWellKnown, llmsFullTxt] = await Promise.all([
    safeFetch(`${origin}/robots.txt`, CAP_TEXT),
    safeFetch(`${origin}/llms.txt`, CAP_TEXT),
    safeFetch(`${origin}/.well-known/llms.txt`, CAP_TEXT),
    safeFetch(`${origin}/llms-full.txt`, CAP_LLMS_FULL)
  ]);

  const robotsOk = validRobots(robots);
  if (!robotsOk) robots.ok = false; // soft-404 HTML page → treat as missing

  const sitemap = await discoverSitemaps(origin, robotsOk ? robots.text : '', [pageUrl, canonicalUrl]);

  return { robots, llmsTxt, llmsWellKnown, llmsFullTxt, sitemap };
}

// Message handler — popup sends messages here
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'fetchSiteFiles') {
    const { origin, pageUrl, canonicalUrl } = message;
    fetchSiteFiles(origin, pageUrl || origin + '/', canonicalUrl)
      .then(results => sendResponse({ success: true, data: results }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true; // Keep message channel open for async response
  }

  if (message.action === 'ping') {
    sendResponse({ pong: true });
    return false;
  }
});
