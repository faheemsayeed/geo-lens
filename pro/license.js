// GEO Lens Pro — licence key check against Gumroad, and the free comparison count.
// The only thing sent is the licence key, and only to api.gumroad.com.

import { PRODUCT_ID, FREE_COMPARISONS } from './config.js';

const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';
export const LICENSE_ORIGIN = 'https://api.gumroad.com/*';

const DAY = 24 * 60 * 60 * 1000;
const RECHECK_MS = 3 * DAY;
const OFFLINE_GRACE_MS = 14 * DAY;

/**
 * Read a Gumroad verify response. Refunded and disputed sales keep a working
 * key, so a key that exists is not enough. A cancelled subscription stays valid
 * until subscription_ended_at is set.
 * @returns {'active'|'invalid'|'unknown'} unknown = Gumroad could not answer
 */
export function readLicense(status, body) {
  if (status === 404 || (status === 200 && body?.success === false)) return 'invalid';
  if (status !== 200 || !body?.success) return 'unknown';
  const p = body.purchase || {};
  if (p.refunded || p.chargebacked || (p.disputed && !p.dispute_won)) return 'invalid';
  if (p.subscription_ended_at || p.subscription_failed_at) return 'invalid';
  return 'active';
}

/** Decide from the stored record alone: 'pro', 'free', or 'recheck'. */
export function licenseState(rec, now = Date.now()) {
  if (!rec?.key || rec.status !== 'active') return 'free';
  return now - rec.checkedAt < RECHECK_MS ? 'pro' : 'recheck';
}

async function verify(key) {
  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      body: new URLSearchParams({ product_id: PRODUCT_ID, license_key: key, increment_uses_count: 'false' }),
      signal: AbortSignal.timeout(10000)
    });
    return readLicense(res.status, await res.json().catch(() => null));
  } catch (e) {
    return 'unknown';
  }
}

export async function activate(key) {
  const trimmed = key.trim();
  if (!trimmed) return 'invalid';
  const status = await verify(trimmed);
  if (status === 'active') {
    await chrome.storage.local.set({ license: { key: trimmed, status, checkedAt: Date.now() } });
  }
  return status;
}

export async function deactivate() {
  await chrome.storage.local.remove('license');
}

export async function isPro() {
  const { license } = await chrome.storage.local.get('license');
  const state = licenseState(license);
  if (state !== 'recheck') return state === 'pro';

  const status = await verify(license.key);
  if (status === 'unknown') return Date.now() - license.checkedAt < OFFLINE_GRACE_MS;
  await chrome.storage.local.set({ license: { ...license, status, checkedAt: Date.now() } });
  return status === 'active';
}

export async function freeComparisonsLeft() {
  const { freeUsed = 0 } = await chrome.storage.local.get('freeUsed');
  return Math.max(0, FREE_COMPARISONS - freeUsed);
}

export async function countFreeComparison() {
  const { freeUsed = 0 } = await chrome.storage.local.get('freeUsed');
  await chrome.storage.local.set({ freeUsed: freeUsed + 1 });
}
