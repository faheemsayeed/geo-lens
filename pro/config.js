// GEO Lens Pro — sale settings.
// PRODUCT_ID and CHECKOUT_URL come from the Gumroad product page. While either
// is empty, Pro cannot be bought and scripts/package.sh refuses to name the zip
// as a store build.

export const PRODUCT_ID = '';
export const CHECKOUT_URL = '';

export const PRICE_LABEL = '$9 a month or $79 a year';

/** Full comparisons anyone can run before Pro is needed. */
export const FREE_COMPARISONS = 3;

/** Most cited pages fetched in one comparison. */
export const MAX_CITED_PAGES = 8;

export const isOnSale = () => Boolean(PRODUCT_ID && CHECKOUT_URL);
