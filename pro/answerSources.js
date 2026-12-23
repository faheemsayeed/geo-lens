// GEO Lens Pro — reads the question and cited links from an AI answer page.
// Injected into the active tab after the user clicks the extension icon.
// Answer pages change their markup often, so this falls back to every outside
// link in the page's main area, and the user reviews the list before anything runs.

(function () {
  'use strict';

  const last = sel => { const all = document.querySelectorAll(sel); return all[all.length - 1] || null; };
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const host = location.hostname.replace(/^www\./, '');

  let answer = null;
  let question = '';

  if (host === 'chatgpt.com') {
    const reply = last('[data-message-author-role="assistant"]');
    answer = reply && (reply.closest('[data-testid^="conversation-turn"]') || reply);
    question = clean(last('[data-message-author-role="user"]')?.textContent);
  } else if (host === 'gemini.google.com') {
    answer = last('model-response');
    question = clean(last('user-query')?.textContent);
  } else if (host === 'claude.ai') {
    question = clean(last('[data-testid="user-message"]')?.textContent);
  } else if (host === 'copilot.microsoft.com') {
    answer = last('[data-content="ai-message"]');
    question = clean(last('[data-content="user-message"]')?.textContent);
  } else if (host === 'perplexity.ai') {
    question = clean(document.querySelector('main h1, h1')?.textContent) || clean(document.title.replace(/[-|–]\s*Perplexity.*$/i, ''));
  } else if (/^google\./.test(host)) {
    question = clean(new URLSearchParams(location.search).get('q'));
  }

  const scoped = !!(answer && answer.querySelector('a[href^="http"]'));
  const root = scoped ? answer : (document.querySelector('main, [role="main"]') || document.body);

  // Links that belong to the engine itself (help, policies, account), not sources.
  // Google is matched by name: the last two labels of google.co.uk are just "co.uk".
  const onGoogle = /(^|\.)google\./.test(host);
  const site = host.split('.').slice(-2).join('.');
  const own = h => onGoogle
    ? /(^|\.)(google\.(com?\.)?[a-z]{2,3}|gstatic\.com|googleusercontent\.com)$/.test(h)
    : h === site || h.endsWith('.' + site) ||
      (host === 'chatgpt.com' && /^(help|auth|chat|status)\.openai\.com$/.test(h)) ||
      (host === 'claude.ai' && /^(support|status)\.(anthropic|claude)\.com$/.test(h));

  const seen = new Map();
  root.querySelectorAll('a[href]').forEach(a => {
    let u;
    try { u = new URL(a.href); } catch (e) { return; }
    if (/(^|\.)google\./.test(u.hostname) && u.pathname === '/url') {
      try { u = new URL(u.searchParams.get('q') || u.searchParams.get('url')); } catch (e) { return; }
    }
    if (!/^https?:$/.test(u.protocol) || own(u.hostname.replace(/^www\./, ''))) return;
    u.hash = '';
    [...u.searchParams.keys()].filter(k => /^utm_/i.test(k)).forEach(k => u.searchParams.delete(k));
    if (!seen.has(u.href)) seen.set(u.href, { url: u.href, label: clean(a.textContent).slice(0, 120) });
  });

  return { question: question.slice(0, 300), sources: [...seen.values()].slice(0, 40), scoped, capturedAt: new Date().toISOString() };
})();
