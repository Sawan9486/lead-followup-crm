/** The one page that emails link to: the prices on this very site. */
export const priceList = (site: string): string => `${new URL(site).origin}/#prices`;
