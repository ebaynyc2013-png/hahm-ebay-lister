import { test, expect, Page } from "@playwright/test";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
  "base64",
);
async function setup(page: Page) {
  await page.route("**/api/ebay/status", (r) =>
    r.fulfill({ json: { connected: true } }),
  );
  await page.route("**/api/ebay/next-sku", (r) =>
    r.fulfill({ json: { ok: true, nextIndex: 0, connected: true } }),
  );
  await page.route("**/api/models", (r) =>
    r.fulfill({ json: { sortModels: [], analysisModels: [] } }),
  );
  await page.route("**/api/analyze", (r) =>
    r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "Canon R5 Camera",
          description: "Visible scuff. Untested.",
          brand: "Canon",
          item_type: "Camera",
          condition: "GOOD",
          suggested_price: 200,
          item_specifics: { Brand: "Canon", Model: "R5" },
        },
        usage: [],
      },
    }),
  );
  await page.route("**/api/ebay/prepare", (r) => {
    const l = r.request().postDataJSON().listing;
    return r.fulfill({
      json: {
        ok: true,
        listing: { ...l, category_id: "625", ebay_condition: "" },
        preparation: {
          categoryId: "625",
          categoryName: "Cameras",
          aspects: [
            {
              name: "Brand",
              required: true,
              usage: "REQUIRED",
              mode: "FREE_TEXT",
              cardinality: "SINGLE",
              values: [],
            },
          ],
          conditions: [{ value: "USED_EXCELLENT", label: "Used" }],
          expiresAt: Date.now() + 3600000,
          signature: "test",
          issues: [],
        },
      },
    });
  });
  await page.route("**/api/ebay/comps", (r) =>
    r.fulfill({ json: { ok: false, error: "Research unavailable" } }),
  );
  await page.route("**/api/ebay/options", (r) =>
    r.fulfill({
      json: {
        ok: true,
        options: {
          fulfillment: [{ id: "ship", name: "My shipping" }],
          payment: [{ id: "pay", name: "My payment" }],
          returns: [{ id: "ret", name: "My returns" }],
          locations: [{ id: "home", name: "My real origin" }],
        },
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByText("Restoring saved work…")).toBeHidden();
}
async function draft(page: Page) {
  await page.locator("input[type=file]").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: png },
    { name: "label.png", mimeType: "image/png", buffer: png },
  ]);
  await expect(page.locator(".thumb")).toHaveCount(2);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await page.getByRole("button", { name: /Write.*listing/i }).click();
  await expect(page.getByText("Cameras", { exact: true })).toBeVisible();
}
async function shipping(page: Page) {
  await expect(
    page.getByRole("button", { name: "Post this to eBay" }),
  ).toBeDisabled();
  await page
    .getByLabel("eBay condition", { exact: true })
    .selectOption("USED_EXCELLENT");
  await page
    .getByRole("button", { name: "Load my eBay policies and locations" })
    .click();
  await page
    .getByLabel("Shipping policy", { exact: true })
    .selectOption("ship");
  await page.getByLabel("Payment policy", { exact: true }).selectOption("pay");
  await page.getByLabel("Return policy", { exact: true }).selectOption("ret");
  await page
    .getByLabel("Shipping origin", { exact: true })
    .selectOption("home");
  await page
    .getByText("Package weight and dimensions (optional)", { exact: true })
    .click();
  for (const [label, value] of [
    ["Packed weight (oz)", "24"],
    ["Length (in)", "10"],
    ["Width (in)", "8"],
    ["Height (in)", "6"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
}
test("retains good photos when one cannot decode; preserves original blobs across reload", async ({
  page,
}) => {
  await setup(page);
  await page.locator("input[type=file]").setInputFiles([
    { name: "valid.png", mimeType: "image/png", buffer: png },
    { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("bad") },
  ]);
  await expect(page.locator(".thumb")).toHaveCount(1);
  await expect(page.locator(".note-error")).toContainText("broken.png");
  await expect(page.getByRole("status")).toContainText("Saved on this device");
  await page.reload();
  await expect(page.locator(".thumb")).toHaveCount(1);
});
test("restores edited drafts and blocks publication with missing facts", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setup(page);
  await draft(page);
  await page.locator(".title-input").fill("Seller reviewed camera");
  await page.getByLabel("Brand", { exact: true }).fill("");
  await expect(
    page.getByRole("button", { name: "Post this to eBay" }),
  ).toBeDisabled();
  await expect(page.getByRole("status")).toContainText("Saved on this device");
  await page.reload();
  await expect(page.locator(".title-input")).toHaveValue(
    "Seller reviewed camera",
  );
  await expect(page.getByLabel("Brand", { exact: true })).toHaveValue("");
  expect(errors).toEqual([]);
});
test("partial image upload stops publication; retry preserves reviewed fields", async ({
  page,
}) => {
  let calls = 0;
  let fail = true;
  await setup(page);
  await page.route("**/api/ebay/upload-photos", (r) =>
    r.fulfill({
      json: {
        ok: true,
        urls: fail
          ? ["https://i.ebayimg.com/1.jpg"]
          : ["https://i.ebayimg.com/1.jpg", "https://i.ebayimg.com/2.jpg"],
      },
    }),
  );
  await page.route("**/api/ebay/publish", (r) => {
    calls++;
    const b = r.request().postDataJSON();
    expect(b.listing.title).toBe("Canon R5 Camera");
    expect(b.shipping.weightOz).toBe(24);
    expect(b.expectedPhotoCount).toBe(2);
    return r.fulfill({ json: { success: true, listingId: "12345" } });
  });
  await draft(page);
  await shipping(page);
  await page.getByRole("button", { name: "Post this to eBay" }).click();
  await expect(
    page.getByText(/Some selected photos failed to upload/),
  ).toBeVisible();
  expect(calls).toBe(0);
  fail = false;
  await page.getByRole("button", { name: "Post this to eBay" }).click();
  await expect(
    page.getByText("Posted to eBay", { exact: false }),
  ).toBeVisible();
  expect(calls).toBe(1);
});
test("second tab cannot overwrite the active workspace", async ({
  page,
  context,
}) => {
  await setup(page);
  await expect(page.getByText("Saved on this device")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByText(/already open in another tab/)).toBeVisible();
  await other.close();
});

test("late preparation never overwrites a seller edit", async ({ page }) => {
  await setup(page);
  await draft(page);
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let started!: () => void;
  const called = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route("**/api/ebay/prepare", async (r) => {
    started();
    await pending;
    await r.fulfill({
      json: {
        ok: true,
        listing: {
          ...r.request().postDataJSON().listing,
          title: "Stale AI response",
        },
        preparation: {},
      },
    });
  });
  await page
    .getByRole("button", { name: "Prepare category and specifics" })
    .click();
  await called;
  await page.locator(".title-input").fill("My newer correction");
  finish();
  await expect(
    page.getByText(
      "The draft changed while preparing. Prepare it again to keep your edits.",
    ),
  ).toBeVisible();
  await expect(page.locator(".title-input")).toHaveValue("My newer correction");
});
test("phone review fits the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await draft(page);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "test-results/phone-review.png",
    fullPage: true,
  });
});

test("eBay sign-in uses an in-page access form and a user-clicked link", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.prompt = () => {
      throw new Error("prompt() is not supported.");
    };
    window.open = () => {
      throw new Error("Automatic popups are not supported.");
    };
  });
  await setup(page);
  await page.route("**/api/ebay/status", (r) =>
    r.fulfill({ json: { configured: true, connected: false } }),
  );
  await page.route("**/api/ebay/auth", (r) => {
    const valid = r.request().headers()["x-app-secret"] === "test-correct-code";
    return r.fulfill({
      status: valid ? 200 : 401,
      json: valid
        ? { ok: true, url: "https://auth.ebay.com/oauth2/authorize?test=1" }
        : { ok: false, code: "ACCESS_CODE_REQUIRED" },
    });
  });
  await page.reload();
  await page.getByRole("button", { name: "Open eBay" }).click();
  const dialog = page.getByRole("dialog", { name: "App access code" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("input")).toHaveAttribute("type", "password");
  await dialog.locator("input").fill("wrong-code");
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(dialog).toContainText("try again");
  await dialog.locator("input").fill("test-correct-code");
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Continue to eBay" }),
  ).toHaveAttribute("href", "https://auth.ebay.com/oauth2/authorize?test=1");
});

test("cancelling access entry closes the form and allows another attempt", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/ebay/status", (r) =>
    r.fulfill({ json: { configured: true, connected: false } }),
  );
  await page.route("**/api/ebay/auth", (r) =>
    r.fulfill({
      status: 401,
      json: {
        ok: false,
        code: "ACCESS_CODE_REQUIRED",
        error: "Access code required.",
      },
    }),
  );
  await page.reload();
  await page.getByRole("button", { name: "Open eBay" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Open eBay" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("defaults the seller policies and allows review without package measurements", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/ebay/options", (r) =>
    r.fulfill({
      json: {
        ok: true,
        options: {
          fulfillment: [
            {
              id: "usual",
              name: "USPS Ground Advantage ($7.95), 2 day handling",
            },
            { id: "heavy", name: "$9.95" },
          ],
          payment: [{ id: "pay", name: "Managed Payments" }],
          returns: [
            { id: "ret", name: "Returns Accepted,Seller,30 Days,Money Back#1" },
          ],
          locations: [
            { id: "home", name: "Hustle at Home Mom HQ · 84095 · US" },
          ],
        },
      },
    }),
  );
  await draft(page);
  await expect(page.getByLabel("Shipping policy", { exact: true })).toHaveValue(
    "usual",
  );
  await expect(page.getByLabel("Shipping origin", { exact: true })).toHaveValue(
    "home",
  );
  await page
    .getByLabel("eBay condition", { exact: true })
    .selectOption("USED_EXCELLENT");
  await expect(
    page.getByRole("button", { name: "Post this to eBay" }),
  ).toBeEnabled();
  await page
    .getByLabel("Shipping policy", { exact: true })
    .selectOption("heavy");
  await page
    .getByRole("button", { name: "Load my eBay policies and locations" })
    .click();
  await expect(page.getByLabel("Shipping policy", { exact: true })).toHaveValue(
    "heavy",
  );
});

test("shows the AI's category with alternates; tapping one refills that category's fields", async ({
  page,
}) => {
  const sent: any[] = [];
  await setup(page);
  const paths: Record<string, string> = {
    "551": "Art > Paintings",
    "554": "Art > Mixed Media Art & Collage Art",
  };
  await page.route("**/api/ebay/prepare", (r) => {
    const l = r.request().postDataJSON().listing;
    sent.push(l);
    const searched = !l.category_id;
    const id = l.category_id || "551";
    return r.fulfill({
      json: {
        ok: true,
        listing: {
          ...l,
          category_id: id,
          category_path: paths[id],
          ebay_condition: "",
          // What this category's fill would add on top.
          item_specifics: {
            ...l.item_specifics,
            Type: id === "551" ? "Painting" : "Collage",
          },
        },
        preparation: {
          categoryId: id,
          categoryName: paths[id],
          aspects: [],
          conditions: [{ value: "USED_EXCELLENT", label: "Used" }],
          expiresAt: Date.now() + 3600000,
          signature: "test",
          issues: [],
          // Only the Prepare that searched carries the AI's choice.
          ...(searched
            ? {
                categoryChoices: {
                  aiPick: "551",
                  options: [
                    { id: "551", path: paths["551"], warning: "" },
                    {
                      id: "554",
                      path: paths["554"],
                      warning:
                        "Type offers only Assemblage, Collage, Mosaic — none is a painting",
                    },
                  ],
                  reason: "A resin painting on canvas.",
                  confidence: "high",
                },
              }
            : {}),
        },
      },
    });
  });
  await page.locator("input[type=file]").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: png },
    { name: "back.png", mimeType: "image/png", buffer: png },
  ]);
  await expect(page.locator(".thumb")).toHaveCount(2);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await page.getByRole("button", { name: /Write.*listing/i }).click();

  const group = page.getByRole("radiogroup", { name: "Category" });
  await expect(group).toBeVisible();
  const radios = group.getByRole("radio");
  await expect(radios).toHaveCount(2);
  await expect(radios.nth(0)).toBeChecked();
  await expect(group).toContainText("Art > Paintings (551)");
  await expect(group).toContainText("AI’s choice");
  await expect(group).toContainText("none is a painting");
  await expect(group).toContainText("A resin painting on canvas.");
  await page.screenshot({ path: "test-results/category-choices.png", fullPage: true });

  // Tap the alternate: the fields are filled again for it, from the first draft.
  await group.getByText("Art > Mixed Media Art & Collage Art").click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].category_id).toBe("554");
  expect(sent[1].category_path).toBe(paths["554"]);
  expect(sent[1].item_specifics).toEqual({ Brand: "Canon", Model: "R5" });
  await expect(radios.nth(1)).toBeChecked();
  await expect(page.getByLabel("Category ID", { exact: true })).toHaveValue("554");

  // A later Prepare keeps the choices on the card.
  await page.getByRole("button", { name: "Prepare category and specifics" }).click();
  await expect.poll(() => sent.length).toBe(3);
  await expect(radios).toHaveCount(2);

  // And back again.
  await group.getByText("Art > Paintings").click();
  await expect.poll(() => sent.length).toBe(4);
  expect(sent[3].category_id).toBe("551");
  await expect(radios.nth(0)).toBeChecked();
});

test("a written card survives the next batch in Drafts and opens for work", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setup(page);
  await draft(page);
  await expect(page.locator(".title-input")).toHaveValue("Canon R5 Camera");
  await page.locator(".title-input").fill("Canon R5 Camera Body");

  // Start the next item: the work screen is replaced by the new batch.
  await page.getByRole("button", { name: "← Back to items" }).click();
  await page.getByRole("button", { name: "← Back to photos" }).click();
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await expect(page.locator(".title-input")).toHaveCount(0);

  const drafts = page.getByRole("region", { name: "Drafts" });
  await expect(drafts.locator(".drafts-count")).toHaveText("1");
  await drafts.locator(".drafts-button").click();
  await expect(drafts).toContainText("Canon R5 Camera Body");
  await expect(drafts).toContainText("Not on eBay yet");
  // History is only for what is on eBay.
  await expect(page.getByRole("region", { name: "History" })).toHaveCount(0);

  // It is kept on this computer: still there after a reload.
  await page.reload();
  await expect(drafts.locator(".drafts-count")).toHaveText("1");

  // Back to work, with the seller's edit and its photos.
  await drafts.locator(".drafts-button").click();
  await drafts.locator(".drafts-open").click();
  await expect(page.locator(".title-input")).toHaveValue("Canon R5 Camera Body");
  await expect(drafts.locator(".drafts-count")).toHaveText("1");
  await expect(drafts.locator(".drafts-list")).toHaveCount(0);

  // Deleting a saved draft asks Да / Нет first, in a window on the page.
  await page.getByRole("button", { name: "← Back to items" }).click();
  await page.getByRole("button", { name: "← Back to photos" }).click();
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await drafts.locator(".drafts-button").click();
  await drafts.getByRole("button", { name: "Delete" }).click();
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("Вы точно хотите удалить этот черновик?");
  await ask.getByRole("button", { name: "Нет" }).click();
  await expect(drafts).toContainText("Canon R5 Camera Body");
  await drafts.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Да" }).click();
  await expect(drafts.locator(".drafts-count")).toHaveText("0");
  expect(errors).toEqual([]);
});

test("a draft opened a day later gets a fresh category check at no AI cost", async ({
  page,
}) => {
  await page.clock.install();
  await setup(page);
  await draft(page);
  await page.getByRole("button", { name: "← Back to items" }).click();
  await page.getByRole("button", { name: "← Back to photos" }).click();
  await page.getByRole("button", { name: "These photos are one item" }).click();
  const drafts = page.getByRole("region", { name: "Drafts" });
  await expect(drafts.locator(".drafts-count")).toHaveText("1");

  const sent: any[] = [];
  await page.route("**/api/ebay/prepare", (r) => {
    const b = r.request().postDataJSON();
    sent.push(b);
    return r.fulfill({
      json: {
        ok: true,
        listing: b.listing,
        preparation: {
          categoryId: b.listing.category_id,
          categoryName: "Cameras",
          aspects: [],
          conditions: [{ value: "USED_EXCELLENT", label: "Used" }],
          expiresAt: Date.now() + 3600000,
          signature: "fresh",
          issues: [],
        },
      },
    });
  });
  await page.clock.fastForward("25:00:00");
  await drafts.locator(".drafts-button").click();
  await drafts.locator(".drafts-open").click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].enrich).toBe(false);
  expect(sent[0].images).toEqual([]);
  expect(sent[0].listing.category_id).toBe("625");
  await expect(page.locator(".title-input")).toHaveValue("Canon R5 Camera");
});

test("the Drafts list fits a phone screen", async ({ page }) => {
  await setup(page);
  await draft(page);
  await page.getByRole("button", { name: "← Back to items" }).click();
  await page.getByRole("button", { name: "← Back to photos" }).click();
  await page.getByRole("button", { name: "These photos are one item" }).click();
  const drafts = page.getByRole("region", { name: "Drafts" });
  await drafts.locator(".drafts-button").click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await drafts.screenshot({ path: "test-results/drafts-phone.png" });
});

test("a website seen in the photos is shown as a warning, never in the listing", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/analyze", (r) =>
    r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "Colie Bloom Resin Geode Painting",
          description: "Colie Bloom Resin Geode Painting\n\nHallmarks: label reads Colie Bloom.",
          brand: "Colie Bloom",
          item_type: "Painting",
          condition: "EXCELLENT",
          suggested_price: 120,
          contact_seen: ["Photo 3: a website address on the artist's label"],
        },
        usage: [],
      },
    }),
  );
  await draft(page);
  const warning = page.getByRole("alert").filter({ hasText: "Contact details are visible" });
  await expect(warning).toContainText("Photo 3: a website address on the artist's label");
  await expect(warning).toContainText("crop or remove that photo");
});

test("a brand read from several marks waits for the seller's confirmation, then is remembered", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/analyze", (r) =>
    r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "Premier Designs Gold Brown Twisted Cord Pendant Necklace",
          description: "Premier Designs Gold Brown Twisted Cord Pendant Necklace\n\nBrand: Premier Designs",
          brand: "Premier Designs",
          brand_source: "marks",
          brand_confirmed: false,
          maker_marks: [
            "Photo 2: small crown-shaped tag at the end of the extender chain",
            "Photo 2: crown stamped on the cord end caps",
          ],
          item_type: "Necklace",
          condition: "VERY_GOOD",
          suggested_price: 30,
          item_specifics: { Brand: "Premier Designs" },
        },
        usage: [],
      },
    }),
  );
  await draft(page);
  const note = page.getByRole("alert").filter({ hasText: "Maker’s mark seen" });
  await expect(note).toContainText("crown-shaped tag");
  await expect(note).toContainText("read from several marks");
  await note.getByRole("button", { name: "✓ Yes, the brand is Premier Designs" }).click();
  await expect(note).toContainText("Remembered");
  const memory = page.getByRole("region", { name: "Learned maker's marks" });
  await expect(memory).toContainText("Maker’s marks learned from you — 1");
});

test("when the marks do not settle it, the seller picks the maker and the next analysis sees it", async ({
  page,
}) => {
  await setup(page);
  const bodies: any[] = [];
  await page.route("**/api/analyze", (r) => {
    bodies.push(r.request().postDataJSON());
    return r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "Gold Brown Twisted Cord Open Diamond Pendant Necklace",
          description: "Gold Brown Twisted Cord Open Diamond Pendant Necklace\n\nCondition: Very good.",
          brand: "",
          brand_source: "none",
          brand_candidates: [
            { brand: "Premier Designs", why: "crown tag on the extender" },
            { brand: "Juicy Couture", why: "also uses crowns" },
          ],
          maker_marks: ["Photo 2: small crown-shaped tag at the end of the extender chain"],
          item_type: "Necklace",
          condition: "VERY_GOOD",
          suggested_price: 30,
        },
        usage: [],
      },
    });
  });
  await draft(page);
  const note = page.getByRole("alert").filter({ hasText: "Maker’s mark seen" });
  await expect(note).toContainText("The marks do not settle the maker");
  await expect(note.getByRole("button", { name: /Use Juicy Couture/ })).toBeVisible();
  await note.getByRole("button", { name: /Use Premier Designs/ }).click();
  await expect(page.locator(".title-input")).toHaveValue(
    "Premier Designs Gold Brown Twisted Cord Open Diamond Pendant Necklace",
  );
  await expect(note).toContainText("Remembered");

  // The next analysis carries the confirmed mark, with its photo.
  expect(bodies[0].references ?? []).toEqual([]);
  await page.getByRole("button", { name: "Re-analyze selected photos (replaces this draft)" }).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1].references).toHaveLength(1);
  expect(bodies[1].references[0].brand).toBe("Premier Designs");
  expect(bodies[1].references[0].marks[0]).toContain("crown-shaped tag");
  expect(bodies[1].references[0].image?.mediaType).toBe("image/jpeg");
});

test("the description shows its length, and tags for other shops sit apart from it", async ({
  page,
}) => {
  await setup(page);
  const description =
    "Gold Cord Pendant Necklace\n\nBrand: Premier Designs\n\nCondition: Very good.\n\nActual Measurements:\n• Length: 18 in";
  await page.route("**/api/analyze", (r) =>
    r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "Gold Cord Pendant Necklace",
          description,
          description_dropped: ["Occasion"],
          brand: "Premier Designs",
          item_type: "Necklace",
          condition: "VERY_GOOD",
          suggested_price: 25,
          hashtags: ["#pendantnecklace", "#cordnecklace", "#mobwife"],
          hashtags_original: ["#pendantnecklace", "#cordnecklace", "#mobwife"],
          etsy_tags: ["cord necklace", "boho necklace", "gift for her"],
          etsy_tags_original: ["cord necklace", "boho necklace", "gift for her"],
        },
        usage: [],
      },
    }),
  );
  await draft(page);
  await expect(page.getByText(`${description.length}/1000`)).toBeVisible();
  await expect(page.getByText("Left out to fit 1000 characters: Occasion.")).toBeVisible();
  const tags = page.getByRole("region", { name: "Tags for other shops" });
  await expect(tags.getByLabel("Hashtags for Depop, Mercari and Poshmark")).toHaveValue(
    "#pendantnecklace #cordnecklace #mobwife",
  );
  await expect(tags).toContainText("Mercari takes the first 3");
  await expect(tags).toContainText("Etsy · 3 of 13");
  await expect(tags.getByLabel("Etsy tags")).toHaveValue("cord necklace, boho necklace, gift for her");
  await expect(tags.getByRole("button", { name: "📋 Copy Etsy tags" })).toBeVisible();
  // Never part of what eBay receives.
  await expect(page.locator("textarea").first()).not.toHaveValue(/#pendantnecklace/);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await tags.screenshot({ path: "test-results/other-shops-phone.png" });
});

test("the seller corrects the tags, the program remembers, the next analysis follows", async ({
  page,
}) => {
  await setup(page);
  const bodies: any[] = [];
  await page.route("**/api/analyze", (r) => {
    bodies.push(r.request().postDataJSON());
    return r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "Silver Tone Engraved Cigarette Case",
          description: "Silver Tone Engraved Cigarette Case\n\nCondition: Good.",
          item_type: "Cigarette case",
          condition: "GOOD",
          suggested_price: 40,
          hashtags: ["#cigarettecase", "#engravedcigarettecase", "#oldmoney", "#darkacademia"],
          hashtags_original: ["#cigarettecase", "#engravedcigarettecase", "#oldmoney", "#darkacademia"],
          etsy_tags: ["cigarette case"],
          etsy_tags_original: ["cigarette case"],
        },
        usage: [],
      },
    });
  });
  await draft(page);
  const tags = page.getByRole("region", { name: "Tags for other shops" });
  const field = tags.getByLabel("Hashtags for Depop, Mercari and Poshmark");
  await field.fill("#cigarettecase #engravedcigarettecase #oldmoney #retroglam");
  await field.blur();
  await tags.getByLabel("Etsy tags").fill("cigarette case, vintage cigarette case holder");
  await tags.getByLabel("Etsy tags").blur();
  await expect(tags.getByRole("alert")).toContainText("is over 20 characters");
  await tags.getByRole("button", { name: "🧠 Remember my changes" }).click();
  await expect(tags).toContainText("✓ Remembered");
  const memory = page.getByRole("region", { name: "Learned tag corrections" });
  await expect(memory).toContainText("Tag corrections learned from you — 2");

  expect(bodies[0].lessons ?? []).toEqual([]);
  await page.getByRole("button", { name: "Re-analyze selected photos (replaces this draft)" }).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1].lessons.join("\n")).toContain("hashtags: removed #darkacademia; added #retroglam");
  expect(bodies[1].lessons.join("\n")).toContain("Cigarette case");
});

test("each listing gets the seller's least-used phrases, and a used one waits its turn", async ({
  page,
}) => {
  await setup(page);
  const bodies: any[] = [];
  await page.route("**/api/analyze", (r) => {
    const body = r.request().postDataJSON();
    bodies.push(body);
    const ring = body.phrases.find((p: any) => p.kind === "rings");
    return r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "Silver Tone Cocktail Ring Size 7",
          description: "Silver Tone Cocktail Ring Size 7\n\nBrand: Unbranded",
          item_type: "Ring",
          condition: "GOOD",
          suggested_price: 20,
          style_phrase_id: ring.id,
        },
        usage: [],
      },
    });
  });
  await draft(page);
  const firstRings = bodies[0].phrases.filter((p: any) => p.kind === "rings").map((p: any) => p.id);
  expect(firstRings).toEqual(["rings-1", "rings-2", "rings-3", "rings-4", "rings-5", "rings-6"]);
  expect(bodies[0].phrases.some((p: any) => p.kind === "gems")).toBe(true);
  await page.getByRole("button", { name: "Re-analyze selected photos (replaces this draft)" }).click();
  await expect.poll(() => bodies.length).toBe(2);
  const secondRings = bodies[1].phrases.filter((p: any) => p.kind === "rings").map((p: any) => p.id);
  expect(secondRings[0]).toBe("rings-2");
  expect(secondRings).not.toContain("rings-1");
});

// The seller's SKU (Olya, 23 Dec 2026): Dec-2026-1-COG5 — the month the photos
// were taken, the item's number, and what she paid.
function thisMonth() {
  const d = new Date();
  return `${d.toLocaleString("en-US", { month: "short" })}-${d.getFullYear()}`;
}

test("SKU: month, year, the item's number, and the cost of goods", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setup(page);
  const month = thisMonth();
  await expect(page.locator(".sku-hint")).toContainText(
    `${month}-1, ${month}-2`,
  );
  await draft(page);
  const sku = page.getByLabel("SKU", { exact: true });
  await expect(sku).toHaveValue(`${month}-1`);

  const cost = page.getByLabel("Cost of goods", { exact: true });
  await cost.fill("12");
  await expect(sku).toHaveValue(`${month}-1-COG12`);
  await cost.fill("");
  await expect(sku).toHaveValue(`${month}-1`);
  await cost.fill("7");
  await expect(sku).toHaveValue(`${month}-1-COG7`);
  await expect(page.locator(".sku-tag")).toHaveText(`${month}-1-COG7`);

  // The next item that month continues the numbering, not starting over.
  await page.getByRole("button", { name: "← Back to items" }).click();
  await page.getByRole("button", { name: "← Back to photos" }).click();
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await expect(page.getByLabel("Item SKU / bin code")).toHaveValue(`${month}-2`);
  expect(errors).toEqual([]);
});

test("SKU numbering continues after the month's items already on eBay, with nothing in front", async ({
  page,
}) => {
  await setup(page);
  // Registered after setup, so it answers instead of setup's "none yet".
  await page.route("**/api/ebay/next-sku", (r) =>
    r.fulfill({ json: { ok: true, nextIndex: 4, connected: true } }),
  );
  await expect(page.locator("#bin")).toHaveCount(0);
  await page.locator("input[type=file]").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: png },
  ]);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await expect(page.getByLabel("Item SKU / bin code")).toHaveValue(
    `${thisMonth()}-5`,
  );
});

test("the SKU's month is the one in the phone's file name, not today's", async ({ page }) => {
  await setup(page);
  await page.locator("input[type=file]").setInputFiles([
    { name: "20260914_160144.png", mimeType: "image/png", buffer: png },
  ]);
  await expect(page.locator(".thumb")).toHaveCount(1);
  // Still known after the work is saved and opened again.
  await expect(page.getByText("Saved on this device")).toBeVisible();
  await page.reload();
  await expect(page.locator(".thumb")).toHaveCount(1);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await expect(page.getByLabel("Item SKU / bin code")).toHaveValue("Sep-2026-1");
});

// The × on a photo (Olya, 23 Dec 2026, after Vendoo's window): this one, all, or cancel.
test("× on a loose photo: cancel keeps it, one erases one, all erases the rest", async ({ page }) => {
  await setup(page);
  await page.locator("input[type=file]").setInputFiles(
    ["a", "b", "c", "d"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: png })),
  );
  await expect(page.locator(".thumb")).toHaveCount(4);
  const x = page.getByRole("button", { name: "Стереть фото навсегда" }).first();
  const win = page.getByRole("dialog", { name: "Стереть фото навсегда?" });

  await x.click();
  await expect(win.getByRole("button")).toHaveText(["Стереть это фото", "Стереть все фото (4)", "Отмена"]);
  await win.getByRole("button", { name: "Отмена" }).click();
  await expect(win).toHaveCount(0);
  await expect(page.locator(".thumb")).toHaveCount(4);

  await x.click();
  await win.getByRole("button", { name: "Стереть это фото" }).click();
  await expect(page.locator(".thumb")).toHaveCount(3);

  await x.click();
  await win.getByRole("button", { name: "Стереть все фото (3)" }).click();
  await expect(page.locator(".thumb")).toHaveCount(0);

  await expect(page.getByText("Saved on this device")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Restoring saved work…")).toBeHidden();
  await expect(page.locator(".thumb")).toHaveCount(0);
});

// Olya, 24 Dec 2026: the × did nothing on photos sorted into items with no text yet.
test("× on a sorted, not written photo erases that one only; it stays erased", async ({ page }) => {
  await setup(page);
  await page.locator("input[type=file]").setInputFiles(
    ["a", "b", "c"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: png })),
  );
  await expect(page.locator(".thumb")).toHaveCount(3);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await page.getByRole("button", { name: "← Back to photos" }).click();
  await expect(page.locator(".thumb")).toHaveCount(3);

  await page.getByRole("button", { name: "Стереть фото навсегда" }).first().click();
  const win = page.getByRole("dialog", { name: "Стереть фото навсегда?" });
  // No "all" here: a sorted batch never goes at once.
  await expect(win.getByRole("button")).toHaveText(["Стереть это фото", "Отмена"]);
  await win.getByRole("button", { name: "Стереть это фото" }).click();
  await expect(page.locator(".thumb")).toHaveCount(2);

  await expect(page.getByText("Saved on this device")).toBeVisible();
  await page.reload();
  await expect(page.locator(".thumb")).toHaveCount(2);
});

test("× on a draft's photo: one or all leave the draft and go back to the first page; other loose photos stay", async ({
  page,
}) => {
  await setup(page);
  await draft(page);
  const cells = page.locator(".photo-cell");
  await expect(cells).toHaveCount(2);
  const win = page.getByRole("dialog", { name: "Убрать фото из черновика?" });

  await cells.first().hover();
  await page.getByRole("button", { name: "Remove photo 1" }).click();
  await expect(win.getByRole("button")).toHaveText(["Убрать это фото", "Убрать все фото (2)", "Отмена"]);
  await page.keyboard.press("Escape");
  await expect(win).toHaveCount(0);
  await expect(cells).toHaveCount(2);

  await page.getByRole("button", { name: "Remove photo 1" }).click();
  await win.getByRole("button", { name: "Убрать это фото" }).click();
  await expect(cells).toHaveCount(1);
  // One photo left: "all" would say the same thing, so it is not shown.
  await page.getByRole("button", { name: "Remove photo 1" }).click();
  await expect(win.getByRole("button")).toHaveText(["Убрать это фото", "Отмена"]);
  await win.getByRole("button", { name: "Отмена" }).click();

  // The photo taken off is on the first page, and "all" there leaves the draft's photo alone.
  await expect(page.getByText("Saved on this device")).toBeVisible();
  await page.getByRole("button", { name: "← Back to items" }).click();
  await page.getByRole("button", { name: "← Back to photos" }).click();
  await expect(page.locator(".thumb")).toHaveCount(1);
});

test("all of a draft's photos leave it at once; the text stays", async ({ page }) => {
  await setup(page);
  await draft(page);
  await page.getByRole("button", { name: "Remove photo 2" }).click();
  await page.getByRole("button", { name: "Убрать все фото (2)" }).click();
  await expect(page.locator(".photo-cell")).toHaveCount(0);
  await expect(page.locator(".df-title")).toHaveValue("Canon R5 Camera");
  await page.getByRole("button", { name: "← Back to items" }).click();
  await page.getByRole("button", { name: "← Back to photos" }).click();
  await expect(page.locator(".thumb")).toHaveCount(2);
});

test("Size is chosen from eBay's list on the card, even where eBay calls it free text", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/ebay/prepare", (r) => {
    const l = r.request().postDataJSON().listing;
    return r.fulfill({
      json: {
        ok: true,
        listing: {
          ...l,
          category_id: "53159",
          ebay_condition: "",
          item_specifics: { ...l.item_specifics, Size: "M" },
        },
        preparation: {
          categoryId: "53159",
          categoryName: "Tops",
          aspects: [
            {
              name: "Size",
              required: true,
              usage: "REQUIRED",
              mode: "FREE_TEXT",
              cardinality: "SINGLE",
              values: ["S", "M", "L"],
            },
          ],
          conditions: [{ value: "USED_EXCELLENT", label: "Used" }],
          expiresAt: Date.now() + 3600000,
          signature: "test",
          issues: [],
        },
      },
    });
  });
  await page.locator("input[type=file]").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: png },
  ]);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await page.getByRole("button", { name: /Write.*listing/i }).click();
  await expect(page.getByText("Tops", { exact: true })).toBeVisible();
  const size = page.getByRole("combobox", { name: "Size", exact: true });
  await expect(size).toHaveValue("M");
  await expect(size.locator("option")).toHaveText(["Unknown — leave empty", "S", "M", "L"]);
  await size.selectOption("L");
  await expect(size).toHaveValue("L");
});

test("Garment Care is chosen from eBay's three words on the card (31 Oct 2026)", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/ebay/prepare", (r) => {
    const l = r.request().postDataJSON().listing;
    return r.fulfill({
      json: {
        ok: true,
        listing: {
          ...l,
          category_id: "53159",
          ebay_condition: "",
          item_specifics: { ...l.item_specifics, "Garment Care": "Hand Wash Only" },
        },
        preparation: {
          categoryId: "53159",
          categoryName: "Tops",
          aspects: [
            {
              name: "Garment Care",
              required: false,
              usage: "OPTIONAL",
              mode: "FREE_TEXT",
              cardinality: "SINGLE",
              values: ["Dry Clean Only", "Hand Wash Only", "Machine Washable"],
            },
          ],
          conditions: [{ value: "USED_EXCELLENT", label: "Used" }],
          expiresAt: Date.now() + 3600000,
          signature: "test",
          issues: [],
        },
      },
    });
  });
  await page.locator("input[type=file]").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: png },
  ]);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await page.getByRole("button", { name: /Write.*listing/i }).click();
  await expect(page.getByText("Tops", { exact: true })).toBeVisible();
  const care = page.getByRole("combobox", { name: "Garment Care", exact: true });
  await expect(care).toHaveValue("Hand Wash Only");
  await expect(care.locator("option")).toHaveText([
    "Unknown — leave empty",
    "Dry Clean Only",
    "Hand Wash Only",
    "Machine Washable",
  ]);
  await care.selectOption("Machine Washable");
  await expect(care).toHaveValue("Machine Washable");
});

test("Possible vintage: nothing changes until the seller ticks, and unticking puts it back (31 Oct 2026)", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/analyze", (r) =>
    r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "GreenHouse Blue Floral Top",
          description: "GreenHouse Blue Floral Top\n\nBrand: GreenHouse",
          brand: "GreenHouse",
          item_type: "Top",
          condition: "EXCELLENT",
          suggested_price: 25,
          item_specifics: { Theme: "Floral", Style: "Boho" },
          vintage: { source: "clues", era: "90s", reasons: "Photo 3: ILGWU union label", confirmed: false },
        },
        usage: [],
      },
    }),
  );
  await page.route("**/api/ebay/prepare", (r) => {
    const l = r.request().postDataJSON().listing;
    return r.fulfill({
      json: {
        ok: true,
        listing: { ...l, category_id: "53159", ebay_condition: "" },
        preparation: {
          categoryId: "53159",
          categoryName: "Tops",
          aspects: [
            { name: "Vintage", required: false, usage: "RECOMMENDED", mode: "SELECTION_ONLY", cardinality: "SINGLE", values: ["Yes", "No"] },
            { name: "Theme", required: false, usage: "OPTIONAL", mode: "SELECTION_ONLY", cardinality: "MULTI", values: ["80s", "90s", "Floral", "Retro"] },
            { name: "Style", required: false, usage: "OPTIONAL", mode: "SELECTION_ONLY", cardinality: "SINGLE", values: ["Boho", "Casual", "Vintage", "Y2k"] },
          ],
          conditions: [{ value: "USED_EXCELLENT", label: "Used" }],
          expiresAt: Date.now() + 3600000,
          signature: "test",
          issues: [],
        },
      },
    });
  });
  await page.locator("input[type=file]").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: png },
  ]);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await page.getByRole("button", { name: /Write.*listing/i }).click();
  await expect(page.getByText("Tops", { exact: true })).toBeVisible();

  const box = page.getByRole("group", { name: "Possible vintage" });
  await expect(box).toContainText("Possible vintage: 90s");
  await expect(box).toContainText("Photo 3: ILGWU union label");
  const title = page.locator(".title-input");
  await expect(title).toHaveValue("GreenHouse Blue Floral Top");

  await box.screenshot({ path: "test-results/possible-vintage.png" });
  await box.getByRole("checkbox").check();
  await expect(title).toHaveValue("Vintage 90s GreenHouse Blue Floral Top");
  await expect(page.getByRole("combobox", { name: "Vintage", exact: true })).toHaveValue("Yes");
  await expect(page.getByRole("combobox", { name: "Style", exact: true })).toHaveValue("Vintage");
  await expect(page.getByRole("textbox", { name: "Theme", exact: true })).toHaveValue("90s | Retro | Floral");

  await box.getByRole("checkbox").uncheck();
  await expect(title).toHaveValue("GreenHouse Blue Floral Top");
  await expect(page.getByRole("combobox", { name: "Style", exact: true })).toHaveValue("Boho");
  await expect(page.getByRole("textbox", { name: "Theme", exact: true })).toHaveValue("Floral");
});

test("changing the grade on the card moves eBay's menu and both condition texts with it (31 Oct 2026)", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/analyze", (r) =>
    r.fulfill({
      json: {
        ok: true,
        listing: {
          title: "GreenHouse Blue Floral Top",
          description: "GreenHouse Blue Floral Top\n\nCondition: Pre-owned, good, small spot on the left cuff.",
          brand: "GreenHouse",
          item_type: "Top",
          condition: "GOOD",
          condition_notes: "Good pre-owned condition — lightly worn.\n• Small spot on the left cuff\n• Seams intact",
          suggested_price: 25,
        },
        usage: [],
      },
    }),
  );
  await page.route("**/api/ebay/prepare", (r) => {
    const l = r.request().postDataJSON().listing;
    return r.fulfill({
      json: {
        ok: true,
        listing: { ...l, category_id: "53159", ebay_condition: "USED_EXCELLENT" },
        preparation: {
          categoryId: "53159",
          categoryName: "Tops",
          aspects: [],
          conditions: [
            { value: "NEW", label: "NEW (1000)" },
            { value: "PRE_OWNED_EXCELLENT", label: "Pre-owned Excellent (2990)" },
            { value: "USED_EXCELLENT", label: "Pre-owned Good (3000)" },
            { value: "PRE_OWNED_FAIR", label: "PRE OWNED FAIR (3010)" },
          ],
          expiresAt: Date.now() + 3600000,
          signature: "test",
          issues: [],
        },
      },
    });
  });
  await page.locator("input[type=file]").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: png },
  ]);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await page.getByRole("button", { name: /Write.*listing/i }).click();
  await expect(page.getByText("Tops", { exact: true })).toBeVisible();

  const ebay = page.getByLabel("eBay condition", { exact: true });
  await expect(ebay).toHaveValue("USED_EXCELLENT");
  await page.getByLabel("Condition", { exact: true }).selectOption("EXCELLENT");
  await expect(ebay).toHaveValue("PRE_OWNED_EXCELLENT");
  const description = page.locator(".result-field textarea").first();
  await expect(description).toHaveValue(/Condition: Pre-owned, excellent, nothing is wrong with it\./);
  const notes = page.getByLabel("Condition / testing notes");
  await expect(notes).toHaveValue(/^Excellent pre-owned condition — looks great\.\n• Small spot on the left cuff/);
  await expect(page.getByText("Choose an eBay condition.")).toHaveCount(0);

  await ebay.selectOption("PRE_OWNED_FAIR");
  await expect(page.getByLabel("Condition", { exact: true })).toHaveValue("FAIR");
  await expect(description).toHaveValue(/Condition: Pre-owned, fair, small spot on the left cuff\./);
});

test("two eBay accounts: the bar shows which one posts, switching reloads that account's policies (1 Nov 2026)", async ({
  page,
}) => {
  let active = 1;
  const status = () => ({
    configured: true,
    connected: true,
    accounts: [
      { slot: 1, label: "Jewelry", active: active === 1 },
      { slot: 2, label: "Clothing", active: active === 2 },
    ],
    activeLabel: active === 1 ? "Jewelry" : "Clothing",
  });
  await setup(page);
  await page.route("**/api/ebay/status", (r) => r.fulfill({ json: status() }));
  await page.route("**/api/ebay/accounts", (r) => {
    const body = r.request().postDataJSON();
    if (body.action === "switch") active = body.slot;
    return r.fulfill({ json: { ok: true, label: active === 1 ? "Jewelry" : "Clothing" } });
  });
  // Each account has its own policies.
  await page.route("**/api/ebay/options", (r) =>
    r.fulfill({
      json: {
        ok: true,
        options:
          active === 1
            ? {
                fulfillment: [{ id: "ship-j", name: "USPS Ground Advantage ($7.95), 2 day handling" }],
                payment: [{ id: "pay-j", name: "Managed Payments" }],
                returns: [{ id: "ret-j", name: "Returns Accepted,Seller,30 Days,Money Back#1" }],
                locations: [{ id: "loc-j", name: "Hustle at Home Mom HQ" }],
              }
            : {
                fulfillment: [{ id: "ship-c", name: "USPS Ground Advantage ($7.95), 2 day handling" }],
                payment: [{ id: "pay-c", name: "Managed Payments" }],
                returns: [{ id: "ret-c", name: "Returns Accepted,Seller,30 Days,Money Back#1" }],
                locations: [{ id: "loc-c", name: "Hustle at Home Mom HQ" }],
              },
      },
    }),
  );
  await page.reload();
  const picker = page.getByRole("combobox", { name: "eBay account", exact: true });
  await expect(picker).toHaveValue("1");
  await expect(picker.locator("option")).toHaveText(["Jewelry", "Clothing"]);
  await page.locator(".ebay-bar").screenshot({ path: "test-results/ebay-accounts.png" });
  await draft(page);
  await expect(page.getByText("Posts to eBay account Jewelry")).toBeVisible();
  const shipping = page.getByLabel("Shipping policy", { exact: true });
  await expect(shipping).toHaveValue("ship-j");

  await picker.selectOption("2");
  await expect(picker).toHaveValue("2");
  await expect(page.getByText("Posts to eBay account Clothing")).toBeVisible();
  await expect(shipping).toHaveValue("ship-c");
});

test("adding an account: name it, sign in on eBay with that account, paste the address back (1 Nov 2026)", async ({
  page,
}) => {
  let accounts = [{ slot: 1, label: "Jewelry", active: true }];
  await setup(page);
  await page.route("**/api/ebay/status", (r) =>
    r.fulfill({
      json: {
        configured: true,
        connected: true,
        accounts,
        activeLabel: accounts.find((a) => a.active)?.label,
      },
    }),
  );
  let authLabel = "";
  await page.route("**/api/ebay/auth", (r) => {
    authLabel = r.request().postDataJSON()?.label ?? "";
    return r.fulfill({ json: { ok: true, url: "https://auth.ebay.com/oauth2/authorize?prompt=login" } });
  });
  let connectLabel = "";
  await page.route("**/api/ebay/connect", (r) => {
    connectLabel = r.request().postDataJSON()?.label ?? "";
    accounts = [
      { slot: 1, label: "Jewelry", active: false },
      { slot: 2, label: "Clothing", active: true },
    ];
    return r.fulfill({ json: { ok: true, label: "Clothing" } });
  });
  await page.reload();
  await page.getByRole("button", { name: "+ Add account" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input").fill("Clothing");
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("sign in on eBay with the account for Clothing")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue to eBay" })).toHaveAttribute(
    "href",
    /prompt=login/,
  );
  expect(authLabel).toBe("Clothing");
  await page.locator("#ebay-paste").fill("https://auth2.ebay.com/oauth2/ThirdPartyAuthSucessFailure?isAuthSuccessful=true&code=v%5E1.1abc");
  await page.getByRole("button", { name: "Finish connecting" }).click();
  await expect(page.getByText("eBay account Clothing connected — now posting to it.")).toBeVisible();
  expect(connectLabel).toBe("Clothing");
  await expect(page.getByRole("combobox", { name: "eBay account", exact: true })).toHaveValue("2");
});

test("Allow offers is on by default; the minimum offer goes to eBay and must be under the price (1 Nov 2026)", async ({
  page,
}) => {
  await setup(page);
  let sent: unknown = null;
  await page.route("**/api/ebay/upload-photos", (r) => {
    const n = r.request().postDataJSON().images.length;
    return r.fulfill({ json: { ok: true, urls: Array.from({ length: n }, (_, i) => `https://i.ebayimg.com/p${i}.jpg`) } });
  });
  await page.route("**/api/ebay/publish", (r) => {
    sent = r.request().postDataJSON().offers;
    return r.fulfill({ json: { success: true, listingId: "1234567890" } });
  });
  await draft(page);
  // Right under the price, where the seller looks (1 Nov 2026).
  await expect(page.locator(".stat .offer-row").getByRole("checkbox", { name: "Allow offers" })).toBeVisible();
  await page.locator(".stat").filter({ has: page.locator(".price-input") }).last().screenshot({ path: "test-results/offers-under-price.png" });
  await shipping(page);
  const allow = page.getByRole("checkbox", { name: "Allow offers" });
  await expect(allow).toBeChecked();
  const minimum = page.getByLabel("Minimum offer amount");
  await minimum.fill("250");
  await expect(page.getByText(/Minimum offer amount \(\$250\.00\) must be less than the price/).first()).toBeVisible();
  await minimum.fill("150");
  await page.getByRole("button", { name: "🚀 Post this to eBay" }).click();
  await expect(page.getByText(/Posted to eBay/)).toBeVisible();
  expect(sent).toEqual({ allow: true, minimum: 150 });
});

test("an empty Theme asks the seller to choose, with eBay's style words as examples (1 Nov 2026)", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/ebay/prepare", (r) => {
    const l = r.request().postDataJSON().listing;
    return r.fulfill({
      json: {
        ok: true,
        listing: { ...l, category_id: "63863", ebay_condition: "" },
        preparation: {
          categoryId: "63863",
          categoryName: "Pants",
          aspects: [
            { name: "Theme", required: false, usage: "OPTIONAL", mode: "FREE_TEXT", cardinality: "MULTI", values: ["Flower", "Preppy", "Retro", "Skull"] },
            { name: "Lining", required: false, usage: "OPTIONAL", mode: "FREE_TEXT", cardinality: "SINGLE", values: [] },
          ],
          conditions: [{ value: "USED_EXCELLENT", label: "Used" }],
          expiresAt: Date.now() + 3600000,
          signature: "test",
          issues: [],
        },
      },
    });
  });
  await page.locator("input[type=file]").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: png },
  ]);
  await page.getByRole("button", { name: "These photos are one item" }).click();
  await page.getByRole("button", { name: /Write.*listing/i }).click();
  await expect(page.getByText("Pants", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Theme", exact: true })).toHaveAttribute(
    "placeholder",
    "Nothing fits — choose yourself, e.g. Preppy | Retro",
  );
  // Theme shows even where eBay calls it optional; other optional fields do not.
  await expect(page.getByRole("textbox", { name: "Lining", exact: true })).toHaveCount(0);
});
