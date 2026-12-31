import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { applyShippingDefaults, type RememberedChoice } from "@/lib/shipping-defaults";
import { loadPolicyChoices, policyMemoryKey, rememberPolicyChoice } from "@/lib/policy-memory";

// Returns, Payment and Ship from are always the same for her, so a draft
// fills them by itself; Shipping she picks herself (the seller, 31 Dec 2026).

const one = {
  fulfillment: [{ id: "ship-1", name: "Free shipping" }],
  payment: [{ id: "pay-1", name: "eBay Payments" }],
  returns: [{ id: "ret-1", name: "30 days, buyer pays" }],
  locations: [{ id: "home", name: "Home · 55318 · US" }],
};
const many = {
  fulfillment: [
    { id: "ship-1", name: "Free shipping" },
    { id: "ship-2", name: "Calculated" },
  ],
  payment: [
    { id: "pay-1", name: "eBay Payments" },
    { id: "pay-2", name: "Old payments" },
  ],
  returns: [
    { id: "ret-1", name: "30 days, buyer pays" },
    { id: "ret-2", name: "60 days, free" },
  ],
  locations: [
    { id: "home", name: "Home · 55318 · US" },
    { id: "old", name: "Old place · 11229 · US" },
  ],
};
const pick = (field: RememberedChoice["field"], id: string, savedAt: number): RememberedChoice => ({ field, id, savedAt });

describe("the three menus that are always the same", () => {
  it("take the only option of the account, whatever it is called", () => {
    expect(applyShippingDefaults({}, one)).toEqual({
      paymentPolicyId: "pay-1",
      returnPolicyId: "ret-1",
      locationKey: "home",
    });
  });

  it("stay empty when the account has several and nothing says which is hers", () => {
    expect(applyShippingDefaults({}, many)).toEqual({});
  });

  it("take what she picked by hand last", () => {
    const remembered = [
      pick("returnPolicyId", "ret-1", 100),
      pick("returnPolicyId", "ret-2", 200),
      pick("paymentPolicyId", "pay-2", 50),
      pick("locationKey", "home", 10),
    ];
    expect(applyShippingDefaults({}, many, { remembered })).toEqual({
      returnPolicyId: "ret-2",
      paymentPolicyId: "pay-2",
      locationKey: "home",
    });
  });

  it("pass over a pick that belongs to another eBay account", () => {
    const remembered = [pick("locationKey", "other-account-place", 900), pick("locationKey", "old", 100)];
    expect(applyShippingDefaults({}, many, { remembered }).locationKey).toBe("old");
    expect(applyShippingDefaults({}, many, { remembered: [remembered[0]] })).toEqual({});
  });

  it("follow most of her other items when she has picked nothing by hand yet", () => {
    const others = [
      { returnPolicyId: "ret-2", paymentPolicyId: "pay-1", locationKey: "old" },
      undefined,
      { returnPolicyId: "ret-1", paymentPolicyId: "pay-1", locationKey: "home" },
      { returnPolicyId: "ret-1", locationKey: "home", fulfillmentPolicyId: "ship-2" },
      { returnPolicyId: "gone", paymentPolicyId: "gone", locationKey: "gone" },
    ];
    expect(applyShippingDefaults({}, many, { others })).toEqual({
      returnPolicyId: "ret-1",
      paymentPolicyId: "pay-1",
      locationKey: "home",
    });
  });

  it("on a tie take the later item of the screen", () => {
    const others = [{ locationKey: "old" }, { locationKey: "home" }];
    expect(applyShippingDefaults({}, many, { others }).locationKey).toBe("home");
    expect(applyShippingDefaults({}, many, { others: [...others].reverse() }).locationKey).toBe("old");
  });

  it("put her own pick before what the other items have", () => {
    const others = [{ locationKey: "old" }, { locationKey: "old" }, { locationKey: "old" }];
    expect(
      applyShippingDefaults({}, many, { remembered: [pick("locationKey", "home", 1)], others }).locationKey,
    ).toBe("home");
  });

  it("never replace what a draft already has", () => {
    const current = { returnPolicyId: "ret-2", locationKey: "old" };
    expect(
      applyShippingDefaults(current, many, {
        remembered: [pick("returnPolicyId", "ret-1", 5), pick("locationKey", "home", 5), pick("paymentPolicyId", "pay-1", 5)],
      }),
    ).toEqual({ returnPolicyId: "ret-2", locationKey: "old", paymentPolicyId: "pay-1" });
  });
});

describe("Shipping stays hers to pick", () => {
  it("is not taken from the only option, her picks or her other items", () => {
    const remembered = [{ field: "fulfillmentPolicyId", id: "ship-2", savedAt: 9 } as unknown as RememberedChoice];
    const others = [{ fulfillmentPolicyId: "ship-2" }, { fulfillmentPolicyId: "ship-2" }];
    expect(applyShippingDefaults({}, one)).not.toHaveProperty("fulfillmentPolicyId");
    expect(applyShippingDefaults({}, many, { remembered, others })).not.toHaveProperty("fulfillmentPolicyId");
  });

  it("keeps the shipping she chose", () => {
    expect(applyShippingDefaults({ fulfillmentPolicyId: "ship-2" }, one).fulfillmentPolicyId).toBe("ship-2");
  });
});

describe("her picks are kept beside the drafts", () => {
  it("remembers Returns, Payment and Ship from, and nothing else", async () => {
    await rememberPolicyChoice("returnPolicyId", "ret-2");
    await rememberPolicyChoice("paymentPolicyId", "pay-1");
    await rememberPolicyChoice("locationKey", "home");
    await rememberPolicyChoice("fulfillmentPolicyId", "ship-2");
    await rememberPolicyChoice("locationKey", "");
    const saved = await loadPolicyChoices();
    expect(saved.map((c) => `${c.field}=${c.id}`).sort()).toEqual([
      "locationKey=home",
      "paymentPolicyId=pay-1",
      "returnPolicyId=ret-2",
    ]);
    expect(applyShippingDefaults({}, many, { remembered: saved })).toEqual({
      returnPolicyId: "ret-2",
      paymentPolicyId: "pay-1",
      locationKey: "home",
    });
  });

  it("a later pick of the same menu wins", async () => {
    await rememberPolicyChoice("locationKey", "old");
    await new Promise((r) => setTimeout(r, 5));
    await rememberPolicyChoice("locationKey", "home");
    expect(applyShippingDefaults({}, many, { remembered: await loadPolicyChoices() }).locationKey).toBe("home");
    await new Promise((r) => setTimeout(r, 5));
    await rememberPolicyChoice("locationKey", "old");
    expect(applyShippingDefaults({}, many, { remembered: await loadPolicyChoices() }).locationKey).toBe("old");
  });

  it("uses names the cloud accepts for its records", () => {
    const cloudKey = /^[\w:.\-]{1,200}$/;
    expect(policyMemoryKey("locationKey", "Home Office #1 / Chaska")).toMatch(cloudKey);
    expect(policyMemoryKey("returnPolicyId", "6189052000")).toBe("policymemory:returnPolicyId:6189052000");
    expect(policyMemoryKey("locationKey", "x".repeat(500))).toMatch(cloudKey);
  });
});
