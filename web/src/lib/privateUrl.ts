/**
 * Remove what must not leave the site from an address.
 *
 * A shared invoice's address is the only key to it, and reset and invitation
 * links carry tokens in the query. Analytics and error reports get the shape of
 * the page, not the key.
 */
export function privateUrl(url: string): string {
  return url.replace(/[?#].*$/s, "").replace(/\/(i|share)\/[^/]+/g, "/$1/[token]");
}
