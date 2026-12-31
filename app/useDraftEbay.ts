"use client";
// The eBay side of one draft — category, fields, policies, market check —
// taken out of DraftControls so the new two-half draft screen (11 Nov 2026)
// can put its pieces on the left and on the right. Same logic as before.
import { useEffect, useRef, useState } from "react";
import { loadRules, rulesToSend } from "@/lib/listing-memory";
import type { CategoryOption, ItemGroup, Photo } from "@/lib/types";
import type { AccountOptions } from "@/lib/ebay/publish";
import { applyShippingDefaults } from "@/lib/shipping-defaults";
import { loadPolicyChoices } from "@/lib/policy-memory";
import type { ShippingSelection } from "@/lib/validation";
import { apiPost } from "@/lib/api-client";
import { similarKey, similarPhotos, similarToSearch } from "@/lib/similar-listings";
import { categorySearchFrom, restartForCategory, wordsToSearch } from "@/lib/category-words";

// She stopped typing the title: long enough not to search mid-word.
const WORDS_PAUSE_MS = 1500;

export function useDraftEbay(
  g: ItemGroup,
  photoById: (id: string) => Photo | undefined,
  onGroupEdit: (id: string, patch: Partial<ItemGroup>) => void,
  accountKey = 0,
  /** What her other items have in the policy menus (31 Dec 2026). */
  otherShipping?: () => (Partial<ShippingSelection> | undefined)[],
) {
  const [busy, setBusy] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [options, setOptions] = useState<AccountOptions>();
  const [error, setError] = useState("");
  const latest = useRef(g);
  latest.current = g;
  const others = useRef(otherShipping);
  others.current = otherShipping;
  // Once per card and eBay account: another account has other policies.
  const defaultsRequested = useRef<number | null>(null);
  useEffect(() => {
    if (g.listing && defaultsRequested.current !== accountKey) {
      defaultsRequested.current = accountKey;
      void loadOptions();
    }
  }, [Boolean(g.listing), accountKey]);
  // Her corrected title brings eBay's categories for it into the menu, free
  // (Olya, 24 Dec 2026). The category itself waits for her.
  const search = wordsToSearch(g);
  useEffect(() => {
    if (!search) return;
    const { key, queries } = search;
    const timer = setTimeout(async () => {
      try {
        const d = await (await apiPost("/api/ebay/category-words", { queries })).json();
        const now = latest.current;
        // An answer for words she has changed since is not hers any more.
        if (!d.ok || now.id !== g.id || wordsToSearch(now)?.key !== key) return;
        onGroupEdit(g.id, { categorySearch: categorySearchFrom(key, d.options ?? []) });
      } catch {
        // The menu stays as it was; opening the draft again asks once more.
      }
    }, WORDS_PAUSE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.id, search?.key]);
  // Similar eBay listings under Price: asked once for her words, free, also on
  // drafts written before; the old list stays until the new answer (24 Dec 2026).
  const photosFor = (x: ItemGroup) => similarPhotos(x, photoById);
  const similar = similarToSearch(g, photosFor(g));
  const [similarAsk, setSimilarAsk] = useState<"" | "looking" | "failed">("");
  useEffect(() => {
    setSimilarAsk(similar ? "looking" : "");
    if (!similar) return;
    const timer = setTimeout(async () => {
      const stillHers = () => latest.current.id === g.id && similarToSearch(latest.current, photosFor(latest.current)) === similar;
      try {
        const d = await (
          await apiPost("/api/ebay/comps", { listing: latest.current.listing, photos: photosFor(latest.current).map((p) => p.image) })
        ).json();
        if (!stillHers()) return;
        if (!d.ok || !d.comps) return setSimilarAsk("failed");
        onGroupEdit(g.id, { comps: d.comps, compsStatus: d.comps.ok ? "ready" : "unavailable", compsFor: similar });
      } catch {
        if (stillHers()) setSimilarAsk("failed");
      }
    }, WORDS_PAUSE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.id, similar]);
  const l = g.listing!;
  const edit = (patch: Partial<typeof l>) => {
    const next = { ...l, ...patch };
    if (patch.item_specifics) {
      for (const [key, field] of [
        ["Brand", "brand"],
        ["Size", "size"],
        ["Material", "material"],
        ["Type", "item_type"],
      ] as const)
        if (key in patch.item_specifics)
          next[field] = patch.item_specifics[key];
      // The seller typing the brand herself is her word on it.
      if ("Brand" in patch.item_specifics) next.brand_confirmed = true;
      next.evidence = {};
    }
    onGroupEdit(g.id, { listing: next });
  };
  const specifics = l.item_specifics ?? {};
  // eBay states per category whether a Department applies and which values it
  // takes — Women/Men for adult clothing and shoes, Boys/Girls/Baby for kids,
  // nothing at all for lighters, art or most jewellery. Surfacing it up top
  // only when eBay actually asks for it keeps a dead "department" control off
  // the screen for everything else.
  const departmentMeta = g.preparation?.aspects.find(
    (a) => a.name === "Department",
  );
  const showDepartmentPicker =
    departmentMeta?.mode === "SELECTION_ONLY" && departmentMeta.values.length > 0;
  const names = [
    ...new Set([
      ...(g.preparation?.aspects ?? [])
        // Theme always shows, optional or not: it is always filled (the
        // seller's rule, 1 Nov 2026), so an empty one must be seen.
        .filter((a) => a.required || a.usage === "RECOMMENDED" || /^theme$/i.test(a.name))
        .map((a) => a.name),
      ...Object.keys(specifics),
    ]),
    // Shown by the picker above; a second control for the same value would
    // only invite the two to look out of step.
  ].filter((name) => !(showDepartmentPicker && name === "Department"));
  // The AI's category pick and its alternates. They come only from the
  // Prepare that searched for the category, so they are carried forward here.
  const choices = g.preparation?.categoryChoices;
  /**
   * Switch to another category and fill its fields at once. The fields start
   * again from what the listing was first written with, so the new category is
   * filled as if it had been the first choice — not from words the old
   * category put there. What she put right since stays right (24 Dec 2026).
   */
  function switchCategory(o: CategoryOption) {
    if (busy || o.id === l.category_id) return;
    const { specifics: restart, itemType } = restartForCategory(g);
    const next: typeof l = {
      ...l,
      category_id: o.id,
      category_path: o.path,
      ebay_condition: "",
      item_specifics: restart,
      item_type: itemType,
      evidence: { ...(g.analysisEvidence ?? {}) },
    };
    for (const [key, field] of [
      ["Brand", "brand"],
      ["Size", "size"],
      ["Material", "material"],
      ["Type", "item_type"],
    ] as const)
      if (key in restart) next[field] = restart[key];
    // The next switch starts from the corrected fields too.
    onGroupEdit(g.id, { listing: next, analysisSpecifics: restart });
    setSwitching(true);
    void prepare(next).finally(() => setSwitching(false));
  }
  async function prepare(listing: typeof l = l) {
    setBusy(true);
    setError("");
    try {
      const images = (g.analysisPhotoIds ?? g.photoIds)
        .map(photoById)
        .filter((p): p is Photo => Boolean(p) && p!.analysisSelected !== false)
        .map((p) => ({ mediaType: p.mediaType, data: p.data }));
      const r = await apiPost("/api/ebay/prepare", {
        listing,
        images,
        // Every press re-reads the photos, not just the first. The fill only
        // touches aspects that are still empty, so edits already made survive.
        enrich: true,
        // Her rules for this kind of item (18 Nov 2026).
        rules: rulesToSend(await loadRules().catch(() => [])),
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error);
      if (latest.current.listing !== listing)
        throw new Error(
          "The draft changed while preparing. Prepare it again to keep your edits.",
        );
      onGroupEdit(g.id, {
        // A Type read again for the new category is what the item is now.
        listing: d.listing.item_type
          ? d.listing
          : { ...d.listing, item_type: d.listing.item_specifics?.Type ?? "" },
        preparation: {
          ...d.preparation,
          categoryChoices:
            d.preparation?.categoryChoices ??
            latest.current.preparation?.categoryChoices,
        },
        preparationError: undefined,
        usage: [...(g.usage ?? []), ...(d.usage ?? [])],
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function loadOptions() {
    setBusy(true);
    setError("");
    try {
      const r = await apiPost("/api/ebay/options", {});
      const d = await r.json();
      if (!d.ok) throw new Error(d.error);
      setOptions(d.options);
      // Returns, Payment and Ship from fill by themselves: the only option, her
      // last pick, or what her other items have. Shipping stays hers to pick
      // (the seller, 31 Dec 2026). Her picks unread: the menus wait as before.
      const remembered = await loadPolicyChoices().catch(() => []);
      const current = latest.current;
      const shipping = applyShippingDefaults(current.shipping ?? {}, d.options, {
        remembered,
        others: others.current?.(),
      });
      if (JSON.stringify(shipping) !== JSON.stringify(current.shipping ?? {}))
        onGroupEdit(g.id, { shipping });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function research() {
    setBusy(true);
    setError("");
    try {
      const photos = photosFor(g);
      const r = await apiPost("/api/ebay/comps", { listing: l, photos: photos.map((p) => p.image) });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error);
      if (latest.current.listing !== l) return;
      onGroupEdit(g.id, {
        comps: d.comps,
        compsStatus: d.comps?.ok ? "ready" : "unavailable",
        compsFor: similarKey(l, photos),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return {
    l,
    specifics,
    edit,
    prepare,
    switchCategory,
    loadOptions,
    research,
    options,
    busy,
    switching,
    similarAsk,
    error,
    choices,
    departmentMeta,
    showDepartmentPicker,
  };
}

export type DraftEbay = ReturnType<typeof useDraftEbay>;
