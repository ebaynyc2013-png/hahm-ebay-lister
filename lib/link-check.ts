/**
 * Does this page still exist? (the seller, 10 Dec 2026: the lister showed her
 * a Pandora link that opened on "PAGE NOT FOUND".)
 *
 * Dead: a page that answers "there is nothing here" — 404, 410, or a page
 * whose title says "not found" — or a host that cannot be reached at all. A
 * shop that refuses our robot (403), asks to slow down (429) or wants a
 * sign-in (401) is "unsure": the page may be there, it just will not talk to
 * a program.
 *
 * Server-side only: it makes outbound requests.
 */

const AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const GONE = new Set([404, 410]);

/** What opening a link showed: the page is there, it is certainly gone, or the shop would not say. */
export type LinkState = "open" | "dead" | "unsure";

/**
 * A page can answer 200 and still say "page not found" (the seller, 12 Dec
 * 2026: Pandora's page opened for the check and showed her PAGE NOT FOUND).
 * The page's own title tells.
 */
const NOT_FOUND_TITLE =
  /\b(?:page not found|not found|404|page (?:is )?(?:no longer )?(?:available|unavailable)|no longer available|does ?n[o']t exist|does not exist|something went wrong)\b/i;

export function saysNotFound(html: string): boolean {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return Boolean(m && NOT_FOUND_TITLE.test(m[1].replace(/\s+/g, " ")));
}

/** The first part of the page, enough to hold its title. */
async function head(r: Response, max = 120_000): Promise<string> {
  try {
    const body = (r as { body?: ReadableStream<Uint8Array> | null }).body;
    if (!body || typeof body.getReader !== "function") return "";
    const reader = body.getReader();
    const dec = new TextDecoder();
    let out = "";
    while (out.length < max) {
      const { done, value } = await reader.read();
      if (done) break;
      out += dec.decode(value, { stream: true });
      if (/<\/title>/i.test(out)) break;
    }
    reader.cancel().catch(() => undefined);
    return out;
  } catch {
    return "";
  }
}

async function open(url: string, ms: number): Promise<number | null> {
  try {
    const r = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(ms),
      headers: { "user-agent": AGENT, accept: "text/html,*/*" },
    });
    // Sent somewhere else that is not this item: as good as gone.
    if (r.redirected && r.url && lostTheItem(url, r.url)) return 404;
    if (r.status >= 200 && r.status < 300 && saysNotFound(await head(r))) return 404;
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

/**
 * Opens the page once (twice when nothing answers). "open": it answered and
 * is no "not found" page. "dead": 404/410, a "not found" page, a jump away
 * from the item, or no answer twice. "unsure": the shop refused a program
 * (403, 401, 429…) — the page may be there, nobody can say.
 */
export async function linkState(url: string): Promise<LinkState> {
  if (!/^https?:\/\//i.test(url)) return "dead";
  let code = await open(url, 5000);
  if (code === null) code = await open(url, 6000);
  if (code === null || GONE.has(code)) return "dead";
  return code >= 200 && code < 400 ? "open" : "unsure";
}

/** True only when the page is certainly not there. */
export async function isDeadLink(url: string): Promise<boolean> {
  return (await linkState(url)) === "dead";
}

/** Each link with what opening it showed. */
export async function linkStates(urls: string[]): Promise<Map<string, LinkState>> {
  const list = [...new Set(urls.filter(Boolean))].slice(0, 12);
  const states = await Promise.all(list.map((u) => linkState(u).catch((): LinkState => "unsure")));
  return new Map(list.map((u, i) => [u, states[i]]));
}

/** The ones that are certainly not there, as a set of URLs. */
export async function deadLinks(urls: string[]): Promise<Set<string>> {
  const states = await linkStates(urls);
  return new Set([...states].filter(([, s]) => s === "dead").map(([u]) => u));
}
