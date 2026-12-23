// GEO Lens Pro — compares one page with the pages an AI answer cited.
// Pure functions over the output of pageTraits.js.

import { words, tokens, normalizeText, isStopword, keyTerms } from './text.js';

export const STUDY = {
  name: 'TJ Robertson, 2026 AI citation study',
  url: 'https://tjrobertson.com/ai-citation-study/',
  note: '21,874 cited pages against 4,507 pages that ranked in Google\'s top 10 but were not cited, adjusted for domain rating and page type. These are associations, not proven causes.'
};

/**
 * lift: how much more often pages with the trait were cited in STUDY, in percent.
 * It orders the gaps. opening has no odds figure there (20% of cited pages opened
 * with a direct answer against 5% of the rest), so it is ranked first by hand.
 */
export const TRAITS = [
  { id: 'opening', label: 'Opening covers the question', lift: 100,
    evidence: 'In a published study, 20% of cited pages opened with a direct answer, against 5% of similar pages that were passed over.',
    fix: 'Answer the question in the first two or three sentences under the H1, using its own words. Put background after the answer.' },
  { id: 'yearInTitle', label: 'Current year in the title', lift: 100,
    evidence: 'Pages with a year in the title had more than twice the odds of being cited.',
    fix: 'Review the page for this year, then put the year in the title and H1. Skip this if the topic does not change from year to year.' },
  { id: 'fresh', label: 'Updated in the past 12 months', lift: 88,
    evidence: 'Pages published or updated in the past 12 months had 88% higher odds of being cited.',
    fix: 'Update the facts, prices and examples, then show the new date on the page and in dateModified.' },
  { id: 'table', label: 'Data table', lift: 69,
    evidence: 'Pages with a table had 69% higher odds of being cited, and 88% higher in ChatGPT.',
    fix: 'Put the main comparison or specification in an HTML table with a header row.' },
  { id: 'firstHand', label: 'First-hand experience', lift: 45,
    evidence: 'Pages showing first-hand experience had 45% higher odds of being cited.',
    fix: 'Say what you tested or did, how, and what happened. Only claim work you have really done.' },
  { id: 'prices', label: 'Prices shown', lift: 28,
    evidence: 'Pages showing prices had 28% higher odds of being cited.',
    fix: 'State real prices or a range in the text, with the currency.' },
  { id: 'faq', label: 'FAQ section', lift: 26,
    evidence: 'Pages with an FAQ section had 26% higher odds of being cited.',
    fix: 'Add the follow-up questions buyers ask, each with a short, complete answer.' },
  { id: 'list', label: 'Structured list', lift: 22,
    evidence: 'Pages with a list had 22% higher odds of being cited.',
    fix: 'Turn runs of options, steps or criteria into a bulleted or numbered list.' }
];

const BOILERPLATE = /\b(?:cookie|privacy|policy|subscribe|newsletter|sign|login|log|copyright|reserved|share|facebook|twitter|linkedin|instagram|click|read|menu|skip|comment|reply|email|page|website|article|author|min|affiliate|commission|advertisement)\b/;

export const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

export function normalizePageUrl(url) {
  try {
    const u = new URL(url);
    return hostOf(url) + (u.pathname.replace(/\/+$/, '') || '/') + u.search;
  } catch (e) { return String(url); }
}

/**
 * @param {object} mine  - { url, words, readable, traits, text, robots, renderedWords }
 * @param {object[]} cited - [{ url, status: 'ok'|..., words, readable, traits, text, headings }]
 * @param {object} ctx - { question, engine: { label, bot, rendersJs } }
 */
export function compare(mine, cited, { question, engine }) {
  const usable = cited.filter(p => p.status === 'ok' && p.readable);
  const n = usable.length;

  const rows = TRAITS.map(t => {
    const known = usable.filter(p => p.traits[t.id] !== null);
    const have = known.filter(p => p.traits[t.id]).length;
    return { ...t, mine: mine.traits[t.id], have, of: known.length, cells: usable.map(p => p.traits[t.id]) };
  });

  const blockers = findBlockers(mine, engine);
  // My own page has nothing to compare when its HTML arrives empty.
  const gaps = mine.readable
    ? rows.filter(r => r.mine === false && r.have >= 2 && r.have / r.of >= 0.5)
        .sort((a, b) => (b.have / b.of) * b.lift - (a.have / a.of) * a.lift)
    : [];

  return {
    enough: n >= 2,
    usable: usable.map(p => p.url),
    rows,
    blockers,
    gaps,
    matches: rows.filter(r => r.mine === true && r.have >= 1),
    topics: mine.readable && n >= 2 ? missingTopics(mine, usable, question) : [],
    medianWords: median(usable.map(p => p.words)),
    citedYou: cited.some(p => hostOf(p.url) === hostOf(mine.url)),
    citedThisPage: cited.some(p => normalizePageUrl(p.url) === normalizePageUrl(mine.url))
  };
}

function findBlockers(mine, engine) {
  const out = [];
  if (mine.robots?.status === 'blocked') {
    out.push({
      id: 'robots', label: `robots.txt blocks ${engine.bot}`,
      detail: `${engine.label} relies on ${engine.bot} to find pages. Your robots.txt has "${mine.robots.details.split('\n').pop()}" for it, so nothing else on this list matters until that changes.`,
      fix: `Allow ${engine.bot} to fetch this path in robots.txt.`
    });
  }
  if (!mine.readable) {
    const seen = mine.renderedWords ? `A browser shows about ${mine.renderedWords.toLocaleString('en')} words here, but the HTML itself has ${mine.words}.`
      : `The HTML of this page has ${mine.words} words before any JavaScript runs.`;
    out.push({
      id: 'javascript', label: 'Content is missing from the HTML',
      detail: engine.rendersJs
        ? `${seen} ${engine.bot} can run JavaScript, but this comparison reads HTML only, so the page's content could not be compared.`
        : `${seen} ${engine.bot} is not known to run JavaScript, so it most likely gets an empty page.`,
      fix: 'Render the main content on the server or at build time, so it is in the HTML response.'
    });
  }
  return out;
}

/**
 * Phrases that at least half of the cited pages use and mine does not.
 * Works on two- and three-word phrases, plus single words the cited pages use in headings.
 */
export function missingTopics(mine, pages, question, limit = 12) {
  const myText = normalizeText(`${mine.title || ''} ${(mine.headings || []).join(' ')} ${mine.text}`);
  const asked = new Set(keyTerms(question));
  const brands = new Set(pages.flatMap(p => hostOf(p.url).split('.')).flatMap(tokens));
  const need = Math.max(2, Math.ceil(pages.length / 2));
  const found = new Map();

  pages.forEach((page, i) => {
    const add = ({ gram, written }, inHeading) => {
      const f = found.get(gram) || { written, pages: new Set(), headings: new Set(), count: 0 };
      f.pages.add(i); f.count++;
      if (inHeading) f.headings.add(i);
      found.set(gram, f);
    };
    grams(page.text, 2, 3).forEach(g => add(g, false));
    page.headings.forEach(h => grams(h, 1, 3).forEach(g => add(g, true)));
  });

  const picked = [];
  [...found.entries()]
    .filter(([gram, f]) => {
      const parts = gram.split(' ');
      if (f.pages.size < need || BOILERPLATE.test(gram)) return false;
      if (parts.length === 1 && (f.headings.size < 2 || gram.length < 5)) return false;
      if (parts.every(w => asked.has(w) || /^\d+$/.test(w)) || parts.some(w => brands.has(w))) return false;
      return !myText.includes(` ${gram} `);
    })
    .sort(([a, x], [b, y]) => y.pages.size - x.pages.size || y.headings.size - x.headings.size ||
      y.count - x.count || b.length - a.length)
    .some(([gram, f]) => {
      if (!picked.some(p => ` ${p.gram} `.includes(` ${gram} `) || ` ${gram} `.includes(` ${p.gram} `))) {
        const heading = [...f.headings].map(i => pages[i].headings.find(h => normalizeText(h).includes(` ${gram} `))).find(Boolean) || null;
        picked.push({ gram, phrase: f.written, pages: f.pages.size, of: pages.length, heading });
      }
      return picked.length >= limit;
    });
  return picked;
}

/** Word runs that do not cross punctuation or contain a stopword: matching form and as written. */
function grams(text, min, max) {
  const out = [];
  for (const run of String(text).split(/[.,;:!?()[\]|/"“”–—•\n]+/)) {
    const w = tokens(run);
    const raw = words(run);
    for (let size = min; size <= max; size++) {
      for (let i = 0; i + size <= w.length; i++) {
        const part = w.slice(i, i + size);
        if (part.every(x => x.length > 1 && !isStopword(x))) {
          out.push({ gram: part.join(' '), written: raw.slice(i, i + size).join(' ') });
        }
      }
    }
  }
  return out;
}

/** What changed between two saved runs of the same question and page. */
export function diffRuns(before, after) {
  const ids = run => new Set([...run.blockers, ...run.gaps].map(g => g.id));
  const hosts = run => new Set(run.cited.map(hostOf));
  const [a, b, ha, hb] = [ids(before), ids(after), hosts(before), hosts(after)];
  const label = (run, id) => [...run.blockers, ...run.gaps].find(g => g.id === id).label;
  return {
    since: before.at,
    closed: [...a].filter(id => !b.has(id)).map(id => label(before, id)),
    opened: [...b].filter(id => !a.has(id)).map(id => label(after, id)),
    entered: [...hb].filter(h => !ha.has(h)),
    left: [...ha].filter(h => !hb.has(h)),
    citedBefore: before.citedYou,
    citedNow: after.citedYou
  };
}

/** The part of a comparison worth keeping: findings, not page text. */
export function toRun(result, { question, engineId, myUrl, cited, at }) {
  const slim = g => ({ id: g.id, label: g.label });
  return {
    at, question, engineId, myUrl,
    cited: cited.map(p => p.url),
    citedYou: result.citedYou,
    blockers: result.blockers.map(slim),
    gaps: result.gaps.map(slim)
  };
}

export const runKey = r => `${keyTerms(r.question).sort().join(' ')}|${normalizePageUrl(r.myUrl)}`;

/** Edit brief for a writer or a coding agent. */
export function toMarkdown(result, { question, engineLabel, myUrl, date }) {
  const lines = [`# Edit brief: ${myUrl}`, '', `Question asked: ${question}`, `Answer from: ${engineLabel}, ${date}`,
    `Compared with ${result.usable.length} cited pages:`, ...result.usable.map(u => `- ${u}`), ''];
  if (result.blockers.length) lines.push('## Fix first', '', ...result.blockers.map(b => `- **${b.label}.** ${b.detail} ${b.fix}`), '');
  if (result.gaps.length) lines.push('## Gaps', '', ...result.gaps.map(g => `- **${g.label}** (${g.have} of ${g.of} cited pages have it). ${g.fix}`), '');
  if (result.topics.length) lines.push('## Topics the cited pages share and this page lacks', '',
    ...result.topics.map(t => `- ${t.phrase} (${t.pages} of ${t.of})${t.heading ? `, for example under "${t.heading}"` : ''}`), '');
  lines.push('Cover a topic only where it helps the reader. Do not invent tests, prices or dates.', '');
  return lines.join('\n');
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}
