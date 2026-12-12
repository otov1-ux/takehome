// Links out of the app. Pure, so they can be unit-tested.

/**
 * Phone browsers can't run wallet extensions. Phantom's documented "browse" deeplink opens a page
 * inside Phantom's own browser, where the wallet is available and Connect works. Both parts must be
 * URL-encoded. https://docs.phantom.com/phantom-deeplinks/other-methods/browse
 */
export function phantomBrowseLink(siteUrl: string): string {
  const site = siteUrl.replace(/\/+$/, "");
  return `https://phantom.app/ul/browse/${encodeURIComponent(`${site}/`)}?ref=${encodeURIComponent(site)}`;
}
