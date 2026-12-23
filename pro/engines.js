// GEO Lens Pro — which tabs hold an AI answer, and which crawler feeds each engine.

/**
 * bot: the crawler whose robots.txt access decides whether the engine's search
 * can use a page. rendersJs: whether that crawler runs JavaScript.
 */
export const ENGINES = {
  chatgpt:    { label: 'ChatGPT',        bot: 'OAI-SearchBot',    rendersJs: false },
  perplexity: { label: 'Perplexity',     bot: 'PerplexityBot',    rendersJs: false },
  claude:     { label: 'Claude',         bot: 'Claude-SearchBot', rendersJs: false },
  google:     { label: 'Google AI Mode', bot: 'Googlebot',        rendersJs: true },
  gemini:     { label: 'Gemini',         bot: 'Googlebot',        rendersJs: true },
  copilot:    { label: 'Copilot',        bot: 'Bingbot',          rendersJs: true }
};

/** Engine id when the URL is an answer page, else null (marketing pages audit normally). */
export function detectEngine(url) {
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  const host = u.hostname.replace(/^www\./, '');
  const path = u.pathname;
  if (host === 'chatgpt.com' && /^\/(c\/|g\/|share\/|$)/.test(path)) return 'chatgpt';
  if (host === 'perplexity.ai' && /^\/(search|page)\//.test(path)) return 'perplexity';
  if (host === 'claude.ai' && /^\/(chat|share)\//.test(path)) return 'claude';
  if (host === 'gemini.google.com' && /^\/(app|share|u\/\d+\/app)(\/|$)/.test(path)) return 'gemini';
  if (host === 'copilot.microsoft.com' && /^\/(chats\/|shares\/|$)/.test(path)) return 'copilot';
  // Only AI Mode: an ordinary results page mixes cited and merely ranked links.
  if (/^google\.[a-z.]{2,6}$/.test(host) && path === '/search' && u.searchParams.get('udm') === '50') return 'google';
  return null;
}
