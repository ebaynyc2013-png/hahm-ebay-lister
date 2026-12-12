/**
 * Does this page still exist? (the seller, 10 Dec 2026: the lister showed her
 * a Pandora link that opened on "PAGE NOT FOUND".)
 *
 * Only a page that answers "there is nothing here" — 404 or 410 — or a host
 * that cannot be reached at all counts as dead. A shop that refuses our robot
 * (403), asks to slow down (429) or wants a sign-in (401) is alive: the page
 * is there, it just will not talk to a program, and dropping those would throw
 * away good links.
 *
 * Server-side only: it makes outbound requests.
 */

const AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const GONE = new Set([404, 410]);

async function status(url: string, method: "HEAD" | "GET", ms: number): Promise<number | null> {
  try {
    const r = await fetch(url, {
      method,
      redirect: "follow",
      signal: AbortSignal.timeout(ms),
      headers: { "user-agent": AGENT, accept: "text/html,*/*" },
    });
    // Sent somewhere else that is not this item: as good as gone.
    if (r.redirected && r.url && lostTheItem(url, r.url)) return 404;
    return r.status;
  } catch {
    return null;
  }
}

/**
 * A page whose item is gone often does not say 404: the shop sends the visitor
 * to its home page, a category or a search instead (the seller, 12 Dec 2026:
 * a Pandora price link opened Pandora's rings in general). The item's own last
 * part of the address — its number or name — is then missing from where it
 * ended up, or it ended up on a list page.
 */
export function lostTheItem(from: string, to: string): boolean {
  try {
    const a = new URL(from);
    const b = new URL(to);
    const path = b.pathname.replace(/\/+$/, "");
    if (!path) return true;
    if (/\/(?:search|sch|market|browse|category|categories)(?:\/|$)/i.test(path)) return true;
    const last = (a.pathname.split("/").filter(Boolean).pop() ?? "").replace(/\.html?$/i, "").toLowerCase();
    if (last.length < 4) return false;
    return !decodeURIComponent(b.pathname + b.search).toLowerCase().includes(last);
  } catch {
    return false;
  }
}

/** True only when the page is certainly not there. */
export async function isDeadLink(url: string): Promise<boolean> {
  if (!/^https?:\/\//i.test(url)) return true;
  const head = await status(url, "HEAD", 4000);
  if (head === null) {
    // No answer at all: ask once more with a real page request before judging.
    const get = await status(url, "GET", 6000);
    return get === null ? true : GONE.has(get);
  }
  // Some shops answer HEAD with 404/405 though the page is there.
  if (GONE.has(head)) {
    const get = await status(url, "GET", 6000);
    return get === null || GONE.has(get);
  }
  return false;
}

/** The ones that are certainly not there, as a set of URLs. */
export async function deadLinks(urls: string[]): Promise<Set<string>> {
  const list = [...new Set(urls.filter(Boolean))].slice(0, 12);
  const dead = await Promise.all(list.map((u) => isDeadLink(u).catch(() => false)));
  return new Set(list.filter((_, i) => dead[i]));
}
