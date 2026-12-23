// GEO Lens Pro — Citation Gap page: collect inputs, fetch pages, render the report.

import { ENGINES } from './engines.js';
import { extractTraits } from './pageTraits.js';
import { compare, diffRuns, toRun, runKey, toMarkdown, hostOf, normalizePageUrl, STUDY } from './gapAnalysis.js';
import { isPro, activate, deactivate, freeComparisonsLeft, countFreeComparison, LICENSE_ORIGIN } from './license.js';
import { CHECKOUT_URL, PRICE_LABEL, FREE_COMPARISONS, MAX_CITED_PAGES, isOnSale } from './config.js';
import { parseRobotsTxt, checkCrawlerInRobots } from '../utils/fetchHelpers.js';

const FETCH_TIMEOUT_MS = 15000;
const MAX_HTML_CHARS = 4 * 1024 * 1024;
const MAX_SAVED_RUNS = 200;

const $ = id => document.getElementById(id);
let pro = false;
let handedPage = null;   // { url, renderedWords } from a popup audit

/** Build DOM from data. Page text only ever goes in as text, never as HTML. */
function h(tag, props = {}, ...children) {
  const { class: cls, ...rest } = props;
  const el = Object.assign(document.createElement(tag), rest);
  if (cls) el.className = cls;
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const showDate = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const shortUrl = url => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

// ── Setup form ─────────────────────────────────────────────────────────────────
init();

async function init() {
  $('engine').append(...Object.entries(ENGINES).map(([value, e]) => h('option', { value, textContent: e.label })));
  $('setup').addEventListener('submit', onSubmit);
  $('sources').addEventListener('change', updatePicked);
  $('extra').addEventListener('input', updatePicked);
  $('open-pro').addEventListener('click', () => openPro());

  const { gapAnswer, gapPage } = await chrome.storage.session.get(['gapAnswer', 'gapPage']);
  handedPage = gapPage || null;
  if (gapPage) $('my-url').value = gapPage.url;
  if (gapAnswer) {
    $('question').value = gapAnswer.question;
    $('engine').value = gapAnswer.engineId;
    gapAnswer.sources.forEach((s, i) => $('sources').append(
      h('label', { class: 'source', title: s.url },
        h('input', { type: 'checkbox', value: s.url, checked: i < MAX_CITED_PAGES }),
        h('span', {}, shortUrl(s.url)))));
    // The answer is kept while the user moves on to their own page, so say where it came from.
    const time = new Date(gapAnswer.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    $('from-answer').append(`Question and links are from the ${ENGINES[gapAnswer.engineId].label} answer you opened at ${time}. `,
      h('button', { type: 'button', class: 'link', onclick: clearAnswer }, 'Clear them'));
    $('from-answer').hidden = false;
  }
  updatePicked();
  await refreshPlan();
}

async function clearAnswer() {
  await chrome.storage.session.remove('gapAnswer');
  $('question').value = '';
  $('sources').replaceChildren();
  $('from-answer').hidden = true;
  updatePicked();
  $('question').focus();
}

async function refreshPlan() {
  pro = await isPro();
  $('plan').textContent = pro ? 'Pro is active' : `${plural(await freeComparisonsLeft(), 'free comparison')} left`;
  $('open-pro').textContent = pro ? 'Licence' : 'Get Pro';
  await renderHistory();
}

function pickedUrls() {
  const ticked = [...$('sources').querySelectorAll('input:checked')].map(i => i.value);
  const typed = $('extra').value.split(/\s+/).filter(Boolean);
  const byPage = new Map();
  [...ticked, ...typed].map(publicUrl).filter(Boolean).forEach(u => byPage.set(normalizePageUrl(u), u));
  return [...byPage.values()];
}

function updatePicked() {
  $('picked').textContent = `(${pickedUrls().length} of up to ${MAX_CITED_PAGES})`;
}

/** https URL on a public host name, or null. Cited links never justify reading a local network. */
function publicUrl(value) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`); } catch (e) { return null; }
  if (!u.hostname.includes('.') || /^[\d.]+$/.test(u.hostname) || u.hostname.startsWith('[') || /\.(?:local|internal|lan|home|localhost)$/.test(u.hostname)) return null;
  if (u.port || u.username) return null;
  u.protocol = 'https:';
  u.hash = '';
  return u.href;
}

/** Both the www and bare host, because either often redirects to the other. */
function originsFor(urls) {
  const hosts = new Set(urls.flatMap(u => {
    const bare = new URL(u).hostname.replace(/^www\./, '');
    return [bare, `www.${bare}`];
  }));
  return [...hosts].map(host => `https://${host}/*`);
}

// ── Run ────────────────────────────────────────────────────────────────────────
async function onSubmit(event) {
  event.preventDefault();
  const fail = msg => { $('setup-error').textContent = msg; };
  fail('');
  $('setup-note').hidden = true;

  const question = $('question').value.trim();
  const myUrl = publicUrl($('my-url').value.trim());
  const citedUrls = pickedUrls();
  const engineId = $('engine').value;
  if (!myUrl) return fail('Your page needs a public web address, such as https://example.com/page.');
  if (citedUrls.length < 2) return fail('Choose at least two cited pages. One page is not enough to show a pattern.');
  if (citedUrls.length > MAX_CITED_PAGES) return fail(`Choose up to ${MAX_CITED_PAGES} cited pages.`);

  // Must be the first await: Chrome only shows the prompt straight after a click.
  const origins = originsFor([myUrl, ...citedUrls]);
  const granted = await chrome.permissions.request({ origins });
  if (!granted) return fail('GEO Lens cannot compare the pages without permission to read them. Click Compare pages to try again.');

  try {
    if (!pro && await freeComparisonsLeft() === 0) { openPro(); return; }
    $('run').disabled = true;
    $('report').hidden = true;
    $('progress').hidden = false;
    await runComparison({ question, myUrl, citedUrls, engineId });
  } catch (e) {
    fail(`The comparison stopped: ${e.message}`);
  } finally {
    $('run').disabled = false;
    $('progress').hidden = true;
    await chrome.permissions.remove({ origins }).catch(() => {});
  }
}

async function runComparison({ question, myUrl, citedUrls, engineId }) {
  const engine = ENGINES[engineId];
  let done = 0;
  const step = () => { $('progress').textContent = `Reading pages: ${done} of ${citedUrls.length + 1}`; };
  step();
  const read = async url => { const page = await fetchPage(url, question); done++; step(); return page; };

  const [mine, robotsText, ...cited] = await Promise.all([
    read(myUrl), fetchRobots(myUrl), ...citedUrls.map(read)
  ]);
  if (mine.status !== 'ok') throw new Error(`your page could not be read (${mine.reason}).`);

  mine.robots = robotsText ? checkCrawlerInRobots(engine.bot, parseRobotsTxt(robotsText), myUrl) : null;
  if (handedPage && normalizePageUrl(handedPage.url) === normalizePageUrl(myUrl)) mine.renderedWords = handedPage.renderedWords;

  const result = compare(mine, cited, { question, engine });
  if (!result.enough) {
    const why = cited.filter(p => !(p.status === 'ok' && p.readable)).map(p => `${hostOf(p.url)}: ${p.reason || 'no text in the HTML'}`);
    throw new Error(`only ${result.usable.length} of ${cited.length} cited pages could be read (${why.join('; ')}). This did not use a free comparison. Try other cited pages.`);
  }

  const ctx = { question, engineId, engineLabel: engine.label, myUrl, cited, at: new Date().toISOString() };
  let change = null;
  if (pro) change = await saveRun(toRun(result, ctx));
  else await countFreeComparison();

  await renderReport(result, mine, ctx, change);
  await refreshPlan();
}

async function fetchText(url, accept) {
  // No cookies: a crawler has none, and the page should not be personalised.
  const res = await fetch(url, { credentials: 'omit', headers: { Accept: accept }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  return { res, text: (await res.text()).slice(0, MAX_HTML_CHARS) };
}

async function fetchPage(url, question) {
  try {
    const { res, text } = await fetchText(url, 'text/html');
    if (!res.ok) return { url, status: 'failed', reason: `HTTP ${res.status}` };
    if (!/html/i.test(res.headers.get('content-type') || 'text/html')) return { url, status: 'failed', reason: 'not an HTML page' };
    const page = extractTraits(new DOMParser().parseFromString(text, 'text/html'), question);
    if (!page.readable && /just a moment|verify you are human|access denied|captcha|unusual traffic/i.test(`${page.title} ${page.text.slice(0, 500)}`)) {
      return { url, status: 'failed', reason: 'the site asked for a human check' };
    }
    return { url, status: 'ok', ...page };
  } catch (e) {
    return { url, status: 'failed', reason: e.name === 'TimeoutError' ? 'timed out' : 'blocked or redirected to another site' };
  }
}

async function fetchRobots(url) {
  try {
    const { res, text } = await fetchText(new URL('/robots.txt', url).href, 'text/plain');
    return res.ok && !/^\s*</.test(text) ? text : '';
  } catch (e) { return ''; }
}

// ── Report ─────────────────────────────────────────────────────────────────────
async function renderReport(result, mine, ctx, change) {
  const { branding = {} } = pro ? await chrome.storage.local.get('branding') : {};
  document.documentElement.style.setProperty('--accent', branding.color || '');
  const n = result.usable.length;
  const report = $('report');

  report.replaceChildren(...[
    brandBlock(branding),
    h('h1', {}, `Citation gap: “${ctx.question}”`),
    h('p', { class: 'meta' }, `${shortUrl(ctx.myUrl)}, compared with ${plural(n, 'page')} cited by ${ctx.engineLabel}. ${showDate(ctx.at)}.`),
    h('p', { class: 'verdict' }, verdict(result, ctx)),
    change && changeBlock(change),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'plain', onclick: () => window.print() }, 'Save as PDF'),
      h('button', { type: 'button', class: 'plain', onclick: e => copyBrief(e.target, result, ctx) }, 'Copy edit brief')),

    result.blockers.length > 0 && section('Fix first', result.blockers.map(b => finding(b.label, '', b.detail, b.fix))),
    result.gaps.length > 0 && section('What the cited pages have and yours lacks',
      result.gaps.map(g => finding(g.label, `${g.have} of ${g.of} cited pages`, g.evidence, g.fix))),
    result.topics.length > 0 && section('Topics they share and you do not mention',
      h('ul', { class: 'topics' }, result.topics.map(t => h('li', {}, t.phrase, ' ',
        h('span', {}, `${t.pages} of ${t.of} pages${t.heading ? `, for example “${t.heading}”` : ''}`)))),
      h('p', { class: 'hint' }, 'Found by matching words, so a topic you cover in other words can still appear here.')),
    section('Side by side', matrix(result, mine, ctx)),
    unread(ctx.cited),
    method(),
    pro ? brandingForm(branding, () => renderReport(result, mine, ctx, change)) : freeNote()
  ].filter(Boolean));

  report.hidden = false;
  report.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function verdict(result, ctx) {
  const cited = result.citedThisPage ? `${ctx.engineLabel} already cites this page.`
    : result.citedYou ? `${ctx.engineLabel} cites your site, but a different page.`
    : `${ctx.engineLabel} did not cite your site among the pages compared.`;
  const [top] = [...result.blockers, ...result.gaps];
  if (!top) return `${cited} Your page has every trait that most of the cited pages share. What separates you is more likely the site's search ranking and mentions elsewhere than this page's layout.`;
  const count = result.blockers.length + result.gaps.length;
  return `${cited} ${count === 1 ? 'One difference stands' : `${count} differences stand`} out. Start with “${top.label}”.`;
}

const section = (title, ...body) => h('section', {}, h('h2', {}, title), ...body);

function finding(title, side, why, fix) {
  return h('div', { class: 'finding' }, h('header', {}, h('h3', {}, title), h('span', {}, side)),
    h('p', {}, fix), h('p', { class: 'why' }, why));
}

function matrix(result, mine, ctx) {
  const mark = v => v === null ? h('td', { class: 'u' }, 'n/a') : h('td', { class: v ? 'y' : 'n' }, v ? 'Yes' : 'No');
  const pages = result.usable.map(url => ctx.cited.find(p => p.url === url));
  return h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Trait'), h('th', { class: 'site me' }, 'Your page'),
      pages.map(p => h('th', { class: 'site' }, h('a', { href: p.url, target: '_blank', rel: 'noreferrer' }, hostOf(p.url)))))),
    h('tbody', {},
      result.rows.map(r => h('tr', {}, h('th', { scope: 'row' }, r.label), mark(mine.readable ? r.mine : null), r.cells.map(mark))),
      h('tr', {}, h('th', { scope: 'row' }, 'Last updated'), [mine, ...pages].map(p => h('td', {}, p.updated ? showDate(p.updated) : 'No date'))),
      h('tr', {}, h('th', { scope: 'row' }, 'Words in the HTML'), [mine, ...pages].map(p => h('td', {}, p.words.toLocaleString('en')))))));
}

function unread(cited) {
  const failed = cited.filter(p => p.status !== 'ok' || !p.readable);
  return failed.length > 0 && h('p', { class: 'hint' }, 'Left out because they could not be read: ' +
    failed.map(p => `${hostOf(p.url)} (${p.reason || 'no text in the HTML'})`).join(', ') + '.');
}

function method() {
  return h('p', { class: 'method' },
    'How this works: each page was fetched once from this browser without cookies, and only its HTML was read. A trait counts as a gap when at least half of the cited pages have it and yours does not. Gaps are ordered by how many cited pages have the trait and by the odds reported in the ',
    h('a', { href: STUDY.url, target: '_blank', rel: 'noreferrer' }, STUDY.name), ` (${STUDY.note}) `,
    'Closing these gaps does not guarantee a citation: search ranking and mentions on other sites also matter, and AI answers change from run to run.');
}

function changeBlock(c) {
  const line = (label, items) => items.length > 0 && h('li', {}, `${label}: ${items.join(', ')}`);
  const cited = !c.citedBefore && c.citedNow ? 'Your site is now cited. It was not last time.'
    : c.citedBefore && !c.citedNow ? 'Your site was cited last time and is not now.'
    : c.citedNow ? 'Your site is still cited.' : 'Your site is still not cited.';
  const items = [line('Closed', c.closed), line('New gaps', c.opened), line('Newly cited sites', c.entered), line('No longer cited', c.left)].filter(Boolean);
  return h('div', { class: 'change' }, h('h3', {}, `Since ${showDate(c.since)}`), cited,
    h('ul', {}, items.length ? items : h('li', {}, 'Nothing else changed.')));
}

async function copyBrief(btn, result, ctx) {
  await navigator.clipboard.writeText(toMarkdown(result, { ...ctx, date: showDate(ctx.at) }));
  btn.textContent = 'Copied';
  setTimeout(() => { btn.textContent = 'Copy edit brief'; }, 1500);
}

// ── Branding (Pro) ─────────────────────────────────────────────────────────────
function brandBlock(b) {
  if (!pro) return h('p', { class: 'brand' }, 'GEO Lens');
  if (!b.logo && !b.name) return null;
  return h('div', { class: 'brand' }, b.logo && h('img', { src: b.logo, alt: b.name || 'Logo' }), b.name && h('span', {}, b.name));
}

function brandingForm(b, redraw) {
  const save = async patch => {
    Object.assign(b, patch);
    await chrome.storage.local.set({ branding: b });
    await redraw();
  };
  return h('div', { class: 'branding' },
    h('h2', {}, 'Your branding on reports'),
    h('label', { htmlFor: 'b-name' }, 'Agency name'),
    h('input', { id: 'b-name', type: 'text', value: b.name || '', onchange: e => save({ name: e.target.value.trim() }) }),
    h('label', { htmlFor: 'b-logo' }, 'Logo (PNG or JPEG, up to 300 KB)'),
    h('input', { id: 'b-logo', type: 'file', accept: 'image/png,image/jpeg', onchange: e => readLogo(e.target, save) }),
    b.logo && h('button', { type: 'button', class: 'link', onclick: () => save({ logo: '' }) }, 'Remove logo'),
    h('label', { htmlFor: 'b-color' }, 'Accent colour'),
    h('input', { id: 'b-color', type: 'color', value: b.color || '#4f46e5', onchange: e => save({ color: e.target.value }) }));
}

function readLogo(input, save) {
  const file = input.files[0];
  if (!file) return;
  input.setCustomValidity(file.size > 300 * 1024 ? 'This file is over 300 KB. Choose a smaller one.' : '');
  if (!input.reportValidity()) return;
  const reader = new FileReader();
  reader.onload = () => save({ logo: reader.result });
  reader.readAsDataURL(file);
}

function freeNote() {
  return h('p', { class: 'hint screen-only' }, 'Pro saves each comparison, shows what changed the next time you run it, and puts your own logo on the PDF. ',
    h('button', { type: 'button', class: 'link', onclick: () => openPro() }, 'See Pro'));
}

// ── History (Pro) ──────────────────────────────────────────────────────────────
async function saveRun(run) {
  const { runs = [] } = await chrome.storage.local.get('runs');
  const previous = runs.find(r => runKey(r) === runKey(run) && r.engineId === run.engineId);
  await chrome.storage.local.set({ runs: [run, ...runs].slice(0, MAX_SAVED_RUNS) });
  return previous ? diffRuns(previous, run) : null;
}

async function renderHistory() {
  const { runs = [] } = pro ? await chrome.storage.local.get('runs') : {};
  $('history').hidden = runs.length === 0;
  $('history-list').replaceChildren(...runs.slice(0, 30).map(r => h('div', { class: 'run' },
    h('div', {}, r.question, h('small', {}, `${shortUrl(r.myUrl)} · ${ENGINES[r.engineId].label} · ${showDate(r.at)} · ` +
      `${plural(r.blockers.length + r.gaps.length, 'gap')} · ${r.citedYou ? 'cited' : 'not cited'}`)),
    h('button', { type: 'button', class: 'link', onclick: () => loadRun(r) }, 'Run again'))));
}

function loadRun(r) {
  $('question').value = r.question;
  $('my-url').value = r.myUrl;
  $('engine').value = r.engineId;
  $('sources').replaceChildren();
  $('extra').value = r.cited.join('\n');
  updatePicked();
  $('setup').scrollIntoView();
  $('setup-note').hidden = false;
  $('setup-note').textContent = `These are the pages cited on ${showDate(r.at)}. To see whether you are cited now, ask ${ENGINES[r.engineId].label} again and click the GEO Lens icon on the new answer.`;
}

// ── Pro dialog ─────────────────────────────────────────────────────────────────
async function openPro() {
  const left = await freeComparisonsLeft();
  const body = $('pro-body');
  if (pro) {
    body.replaceChildren(h('p', {}, 'Pro is active in this browser.'),
      h('button', { type: 'button', class: 'plain', onclick: async () => { await deactivate(); await refreshPlan(); $('pro-dialog').close(); } }, 'Remove licence from this browser'));
  } else {
    const key = h('input', { id: 'key', type: 'text', autocomplete: 'off', spellcheck: false });
    const message = h('p', { class: 'error', role: 'alert' });
    const button = h('button', { type: 'submit', class: 'plain' }, 'Activate');
    body.replaceChildren(...[
      left === 0 && h('p', {}, `You have used your ${FREE_COMPARISONS} free comparisons.`),
      h('ul', {}, h('li', {}, 'Unlimited comparisons'),
        h('li', {}, 'Every comparison saved, with what changed since the last run'),
        h('li', {}, 'PDF reports with your name, logo and colour')),
      h('p', {}, 'The page audit stays free.'),
      isOnSale()
        ? h('p', {}, h('a', { class: 'primary as-link', href: CHECKOUT_URL, target: '_blank', rel: 'noreferrer' }, 'Get Pro'), h('br'), PRICE_LABEL, '. Sold by the developer through Gumroad.')
        : h('p', {}, 'Pro is not on sale yet.'),
      isOnSale() && h('form', { onsubmit: e => { e.preventDefault(); onActivate(key, message, button); } },
        h('label', { htmlFor: 'key' }, 'Licence key from your receipt'), key, message, button)
    ].filter(Boolean));
  }
  if (!$('pro-dialog').open) $('pro-dialog').showModal();
}

async function onActivate(key, message, button) {
  message.textContent = '';
  const granted = await chrome.permissions.request({ origins: [LICENSE_ORIGIN] });
  if (!granted) { message.textContent = 'Checking the key needs access to api.gumroad.com. Click Activate to try again.'; return; }
  button.disabled = true;
  const status = await activate(key.value);
  button.disabled = false;
  if (status === 'active') { await refreshPlan(); $('pro-dialog').close(); return; }
  message.textContent = status === 'invalid'
    ? 'This key is not valid, or its subscription has ended. Check it against your Gumroad receipt.'
    : 'Gumroad did not answer. Your key was not rejected, so try again in a few minutes.';
}
