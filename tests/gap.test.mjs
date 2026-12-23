import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, diffRuns, toRun, runKey, missingTopics } from '../pro/gapAnalysis.js';
import { readLicense, licenseState } from '../pro/license.js';
import { detectEngine, ENGINES } from '../pro/engines.js';
import { parseRobotsTxt, checkCrawlerInRobots } from '../utils/fetchHelpers.js';

const none = { opening: false, fresh: false, yearInTitle: false, table: false, list: false, faq: false, prices: false, firstHand: false };
const page = (url, traits = {}, extra = {}) => ({ url, status: 'ok', readable: true, words: 900, title: '', headings: [], text: '', traits: { ...none, ...traits }, ...extra });
const ctx = { question: 'best invoicing software', engine: ENGINES.chatgpt };

test('a gap needs half of the cited pages, and at least two', () => {
  const r = compare(page('https://me.com/a'), [page('https://a.com/', { table: true, faq: true }), page('https://b.com/', { table: true }), page('https://c.com/')], ctx);
  assert.deepEqual(r.gaps.map(g => g.id), ['table']); // table 2/3, faq 1/3
});

test('gaps are ordered by share times lift', () => {
  // list 3/3 x 22 = 22; table 2/3 x 69 = 46; fresh 2/3 x 88 = 58.7
  const r = compare(page('https://me.com/a'), [page('https://a.com/', { list: true, table: true, fresh: true }), page('https://b.com/', { list: true, table: true, fresh: true }), page('https://c.com/', { list: true })], ctx);
  assert.deepEqual(r.gaps.map(g => g.id), ['fresh', 'table', 'list']);
});

test('unreadable cited pages are left out, and one readable page is not enough', () => {
  const r = compare(page('https://me.com/a'), [page('https://a.com/', { table: true }), page('https://b.com/', { table: true }, { readable: false }), { url: 'https://c.com/', status: 'failed' }], ctx);
  assert.equal(r.enough, false);
  assert.deepEqual(r.usable, ['https://a.com/']);
});

test('an empty page of mine gives one blocker instead of a list of false gaps', () => {
  const cited = [page('https://a.com/', { table: true }), page('https://b.com/', { table: true })];
  const r = compare(page('https://me.com/a', {}, { readable: false, words: 4 }), cited, ctx);
  assert.deepEqual(r.blockers.map(b => b.id), ['javascript']);
  assert.equal(r.gaps.length + r.topics.length, 0);
});

test('missing topics are shared by the cited pages, absent from mine, and never brand names', () => {
  const cited = ['https://acme.com/', 'https://zeta.io/'].map(u => page(u, {}, { text: 'Acme supports recurring billing. Late payment reminders help. Acme invoice templates.' }));
  const phrases = missingTopics(page('https://me.com/', {}, { text: 'We send late payment reminders.' }), cited, ctx.question).map(t => t.phrase);
  assert.ok(phrases.some(p => p.includes('recurring billing')));
  assert.ok(!phrases.some(p => /acme|late payment/.test(p)));
});

test('a later run reports what closed and whether the site is now cited', () => {
  const cited = [page('https://a.com/', { table: true }), page('https://b.com/', { table: true })];
  const meta = { question: 'Best invoicing software?', engineId: 'chatgpt', myUrl: 'https://me.com/a', at: '2026-12-01T00:00:00Z' };
  const before = toRun(compare(page('https://me.com/a'), cited, ctx), { ...meta, cited });
  const citedNow = [...cited, page('https://www.me.com/a/', { table: true })];
  const after = toRun(compare(page('https://me.com/a', { table: true }), citedNow, ctx), { ...meta, question: 'best invoicing software', myUrl: 'https://www.me.com/a/', cited: citedNow });
  assert.equal(runKey(before), runKey(after));
  const d = diffRuns(before, after);
  assert.deepEqual([d.closed, d.entered, d.citedBefore, d.citedNow], [['Data table'], ['me.com'], false, true]);
});

test('licence: refunded, disputed and ended sales are refused; cancelled but paid-up is not', () => {
  const sale = p => readLicense(200, { success: true, purchase: p });
  assert.equal(sale({}), 'active');
  assert.equal(sale({ subscription_cancelled_at: '2026-12-01' }), 'active');
  for (const p of [{ refunded: true }, { chargebacked: true }, { disputed: true }, { subscription_ended_at: 'x' }, { subscription_failed_at: 'x' }]) assert.equal(sale(p), 'invalid');
  assert.equal(readLicense(404, { success: false }), 'invalid');
  assert.equal(readLicense(500, null), 'unknown');
  const day = 864e5;
  assert.equal(licenseState({ key: 'k', status: 'active', checkedAt: 0 }, 2 * day), 'pro');
  assert.equal(licenseState({ key: 'k', status: 'active', checkedAt: 0 }, 4 * day), 'recheck');
  assert.equal(licenseState(undefined), 'free');
});

test('answer pages are recognised; marketing pages of the same sites are not', () => {
  assert.equal(detectEngine('https://chatgpt.com/c/123'), 'chatgpt');
  assert.equal(detectEngine('https://www.perplexity.ai/search/x-1'), 'perplexity');
  assert.equal(detectEngine('https://www.google.com/search?q=a&udm=50'), 'google');
  for (const u of ['https://www.google.com/search?q=a', 'https://www.perplexity.ai/hub/blog', 'https://chatgpt.com/pricing', 'https://example.com/']) assert.equal(detectEngine(u), null);
});

test('robots.txt: the longest match wins whatever the order, and Allow wins a tie', () => {
  const status = (txt, path = '/blog/post', bot = 'GPTBot') => checkCrawlerInRobots(bot, parseRobotsTxt(txt), `https://me.com${path}`).status;
  assert.equal(status('User-agent: *\nDisallow: /\nAllow: /blog/'), 'allowed');
  assert.equal(status('User-agent: *\nAllow: /\nDisallow: /blog/'), 'blocked');
  assert.equal(status('User-agent: *\nDisallow: /blog/\nAllow: /blog/'), 'allowed');
  assert.equal(status('User-agent: *\nDisallow:'), 'allowed');
  assert.equal(status('User-agent: *\nDisallow: /\n\nUser-agent: GPTBot\nDisallow: /private/'), 'allowed');
  assert.equal(status('User-agent: *\nDisallow: /*.pdf$', '/a.pdf'), 'blocked');
  assert.equal(status('User-agent: *\nDisallow: /*?sort=', '/list?sort=price'), 'blocked');
});
