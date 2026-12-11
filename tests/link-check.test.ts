import { afterEach, describe, expect, it, vi } from "vitest";
import { deadLinks, isDeadLink } from "@/lib/link-check";

// The seller, 10 Dec 2026: the lister showed a Pandora link that opened on
// "PAGE NOT FOUND".
const answer = (status: number) => ({ status }) as Response;

afterEach(() => vi.unstubAllGlobals());

describe("a link is dropped only when the page is certainly not there", () => {
  it("404 is dead, 200 is alive", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(404)));
    expect(await isDeadLink("https://uk.pandora.net/en/gone.html")).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => answer(200)));
    expect(await isDeadLink("https://ca.pandora.net/en/ring/190986CZ.html")).toBe(false);
  });
  it("a shop that refuses robots is alive, not dead", async () => {
    for (const code of [403, 401, 429, 405, 500]) {
      vi.stubGlobal("fetch", vi.fn(async () => answer(code)));
      expect(await isDeadLink("https://www.macys.com/shop/product/x")).toBe(false);
    }
  });
  it("no answer at all: asked a second time before being called dead", async () => {
    const f = vi.fn(async () => {
      throw new Error("network");
    });
    vi.stubGlobal("fetch", f);
    expect(await isDeadLink("https://nowhere.example/x")).toBe(true);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("anything that is not a web address is dead", async () => {
    expect(await isDeadLink("javascript:alert(1)")).toBe(true);
    expect(await isDeadLink("")).toBe(true);
  });
  it("a list comes back as the set of dead ones", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => answer(url.includes("gone") ? 404 : 200)),
    );
    const dead = await deadLinks(["https://a.example/gone", "https://a.example/here", "https://a.example/here"]);
    expect([...dead]).toEqual(["https://a.example/gone"]);
  });
});
