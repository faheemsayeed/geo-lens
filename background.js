// GEO Lens — Background Service Worker (Manifest V3)
// Handles fetch requests from popup (robots.txt, llms.txt, sitemap.xml)
// IMPORTANT: Do NOT store persistent state here — service worker terminates when idle.

const FETCH_TIMEOUT_MS = 5000;

/**
 * Safe fetch with timeout, returns serializable result.
 */
async function safeFetch(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'Accept': 'text/plain,text/html,application/xml,*/*' }
    });
    clearTimeout(timer);
    const text = await response.text();
    return { ok: response.ok, status: response.status, text, url: response.url, error: null };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      status: 0,
      text: '',
      url,
      error: err.name === 'AbortError' ? 'timeout' : err.message
    };
  }
}

/**
 * Fetch robots.txt, llms.txt (two locations), and sitemap.xml for a given origin.
 * All requests run in parallel for speed.
 */
async function fetchSiteFiles(origin) {
  const urls = {
    robots: `${origin}/robots.txt`,
    llmsTxt: `${origin}/llms.txt`,
    llmsWellKnown: `${origin}/.well-known/llms.txt`,
    llmsFullTxt: `${origin}/llms-full.txt`,
    sitemap: `${origin}/sitemap.xml`
  };

  const [robots, llmsTxt, llmsWellKnown, llmsFullTxt, sitemap] = await Promise.all([
    safeFetch(urls.robots),
    safeFetch(urls.llmsTxt),
    safeFetch(urls.llmsWellKnown),
    safeFetch(urls.llmsFullTxt),
    safeFetch(urls.sitemap)
  ]);

  return { robots, llmsTxt, llmsWellKnown, llmsFullTxt, sitemap };
}

// Message handler — popup sends messages here
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'fetchSiteFiles') {
    const { origin } = message;
    fetchSiteFiles(origin)
      .then(results => sendResponse({ success: true, data: results }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true; // Keep message channel open for async response
  }

  if (message.action === 'ping') {
    sendResponse({ pong: true });
    return false;
  }
});

// Log service worker startup
console.log('[GEO Lens] Background service worker started.');
