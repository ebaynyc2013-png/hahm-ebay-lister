import { conditionMenuLabel, pickEbayCondition } from "@/lib/condition-sync";
import {
  applyDefaultAntique,
  applyDefaultHandmade,
  applyDefaultWholesale,
  applyDefaultPendantType,
  applyDefaultVintage,
  applyListingDefaults,
  applyJewelryFeatures,
  applyMeasuredDimensions,
  clearStoneSizes,
  clearUncountedStones,
  applyNamedStyle,
  dropImportedCountry,
  applyRhinestones,
  applySignedFromMarks,
  applySportsTheme,
} from "@/lib/listing-defaults";
import {
  applyDefaultDepartment,
  expectedDepartment,
  departmentFromCategoryPath,
} from "@/lib/category-selection";
import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/api-guard";
import {
  parseDraftListing,
  imagesSchema,
  validationMessage,
} from "@/lib/validation";
import {
  categoryAspects,
  acceptedConditionIds,
} from "@/lib/ebay/taxonomy";
import {
  buildCategoryQueries,
  categoryCandidates,
  selectBestLeafCategory,
} from "@/lib/ebay/categorySelect";
import { categoryPhotos, categoryPickSchema, reusablePick } from "@/lib/category-pick";
import { itemKind, rulesFor, sellerRulesSchema } from "@/lib/learn-diff";
import { rememberedCategoriesSchema } from "@/lib/ebay/categorySelect";
import {
  buildAspects,
  reconcileAspects,
  CONDITION_ID_ENUM,
} from "@/lib/ebay/publish";
import {
  applyAspectAliases,
  enforceCardinality,
  sanitizeNumericAspects,
} from "@/lib/ebay/aspects";
import { fillShoeSizes } from "@/lib/shoe-sizes";
import { pickSizeFromList } from "@/lib/clothing-size";
import { womensForeignSize } from "@/lib/foreign-size";
import { applyVintageAspects, isVintage } from "@/lib/vintage";
import { applyStatementStyle } from "@/lib/statement";
import { applyRingSize } from "@/lib/ring-size";
import { applyClipEarrings } from "@/lib/clip-earrings";
import { otherSizeForList } from "@/lib/size-conversions";
import {
  describeFill,
  fillRecommendedAspects,
  withoutSettledRefusals,
} from "@/lib/ebay/aspectFill";
import { validateAspects } from "@/lib/ebay/draft";
import { accessTokenFromCookie } from "@/lib/ebay/session";
import { activeSealed } from "@/lib/ebay/accounts";
import { ebayJar } from "@/lib/ebay/cloud-accounts";
import { signReview } from "@/lib/review";
import { withDeadline } from "@/lib/network";
import { collectUsage, currentUsage } from "@/lib/ai-usage";
export const maxDuration = 180;

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;
  return (
    await collectUsage(() =>
      withDeadline(150_000, async () => {
        try {
          const body = await req.json();
          // Her title may still be over 80 here — the check bar keeps Post
          // shut until she shortens it (21 Nov 2026).
          const listing = parseDraftListing(body.listing);
          const images =
            body.enrich === true ? imagesSchema.parse(body.images) : [];
          // The categories she moved this kind of item to before (18 Nov 2026).
          const remembered =
            rememberedCategoriesSchema.safeParse(body.categories ?? []).data ?? [];
          // Chosen while the online search ran (16 Dec 2026); used only when
          // the search left eBay's candidates as they were.
          const earlierPick = listing.category_id
            ? null
            : await reusablePick(
                categoryPickSchema.safeParse(body.categoryPick).data,
                listing,
                buildCategoryQueries,
                (l) => categoryCandidates(l, remembered),
              );
          const categoryReused = !!earlierPick;
          const categorySelection = listing.category_id
  ? null
  : earlierPick ?? await selectBestLeafCategory(
      listing,
      // The small on-screen copies are enough to tell what kind of thing it
      // is; the full photos stay for the item specifics (12 Dec 2026, point 3
      // of the review: about a sixth of the photo cost of this step).
      categoryPhotos(body, images),
      remembered,
    );

const suggestions = categorySelection?.suggestions ?? [];

const id =
  listing.category_id || categorySelection?.selected.id;

if (!id)
  throw new Error(
    "Could not determine a verified eBay leaf category for this item.",
  );

// eBay's path for the chosen leaf, e.g. "… > Women > Women's Shoes > Sandals".
// Found by this run's own category search when there was one; otherwise the
// path kept beside the ID from an earlier Prepare or from the suggestion the
// seller picked. Without that last source a second Prepare lost the
// Department every time, because nothing looked the category up again. Empty
// only when the ID was typed by hand.
const categoryPath =
  categorySelection?.selected.path ||
  suggestions.find((c) => c.id === id)?.path ||
  listing.category_path ||
  "";
          const token = await accessTokenFromCookie(
            activeSealed(await ebayJar(req)),
          );
          const [meta, ids] = await Promise.all([
            categoryAspects(id),
            acceptedConditionIds(id, token ?? undefined),
          ]);
          if (!meta.length || !ids.size)
            throw new Error(
              "Category specifics or conditions could not be loaded. Connect eBay and retry.",
            );
          const departmentMeta = meta.find((a) => a.name === "Department");
          const expected = expectedDepartment(listing);
          if (
            expected &&
            departmentMeta?.mode === "SELECTION_ONLY" &&
            !departmentMeta.values.includes(expected)
          )
            throw new Error(
              `This category does not accept Department ${expected}. Choose the correct category.`,
            );
          // Read the department off eBay's category path rather than the
          // photos. `expected` being set means the seller (or an earlier pass)
          // already chose one, and that choice is never overwritten.
          if (departmentMeta && !expected) {
            const derived = departmentFromCategoryPath(
              categoryPath,
              departmentMeta.values,
            );
            if (derived)
              listing.item_specifics = {
                ...listing.item_specifics,
                Department: derived,
              };
          }
          applyListingDefaults(listing, meta, ids);
          const aspects = buildAspects(listing, listing.category || "", meta);
          // Twice, and deliberately. The first pass renames the analysis
          // model's keys to eBay's own and throws out values eBay has no word
          // for, which is what leaves an aspect empty for the vision pass to
          // fill from eBay's real list. The second holds whatever that pass
          // added to the same standard — it ran after the first and would
          // otherwise reach the listing unchecked. The call is idempotent, so
          // a value already in eBay's words survives both.
          const dropped = reconcileAspects(
            aspects,
            meta,
            listing,
            listing.category || "",
          );
          // Reported back to the screen. This pass is best-effort by design
          // and says nothing when it fails, which leaves the seller unable to
          // tell a considered "nothing to add" from a field never looked at.
          let fill = "not run — photo analysis was switched off for this run";
          let fillReport: Awaited<ReturnType<typeof fillRecommendedAspects>> | null = null;
          if (body.enrich === true) {
            // The height, width and depth she typed go in before the photos
            // are read: her size wins over the ruler (Olya, 24 Dec 2026).
            if (listing.seller_notes)
              applyMeasuredDimensions(aspects, meta, { seller_notes: listing.seller_notes, description: "" });
            fillReport = await fillRecommendedAspects(
              listing,
              aspects,
              meta,
              "draft",
              images,
              [],
              // Her rules for this kind of item's specifics (18 Nov 2026).
              rulesFor(
                sellerRulesSchema.safeParse(body.rules ?? []).data ?? [],
                itemKind(categoryPath, listing),
                "item_specifics",
              ),
            );
            reconcileAspects(aspects, meta, listing, listing.category || "");
          }
          // Handmade: No unless the note or a label said handmade (the
          // seller's rule, 31 Oct 2026) — after the photo pass, so her
          // "handmade" still comes through as Yes.
          applyDefaultHandmade(aspects, meta);
          // Wholesale: always No — she never sells wholesale (10 Nov 2026).
          applyDefaultWholesale(aspects, meta);
          // Vintage — her note, or her tick on "Possible vintage": Vintage
          // Yes, the era's Theme and Style, a jewellery Era (31 Oct 2026).
          if (isVintage(listing))
            applyVintageAspects(aspects, meta, listing.vintage?.era ?? "");
          // Otherwise Vintage is No (1 Nov 2026), like Handmade.
          else applyDefaultVintage(aspects, meta);
          // Antique No, Signed from the marks on the piece, rhinestones as
          // Crystal / Rhinestone — the seller's rules of 6 Nov 2026, after
          // the photo pass so its answers come first.
          applyDefaultAntique(aspects, meta);
          applySignedFromMarks(aspects, meta, listing);
          applyRhinestones(aspects, meta, listing);
          // Theme: never "3D" from letters printed on the item; "Sports" for
          // sportswear (the seller, 10 Nov 2026).
          applySportsTheme(aspects, meta, listing, categoryPath);
          // Jewellery Features: Nickel-Free for silver, gold and stainless
          // steel; Engraved only for letters (the seller, 12 Nov 2026).
          applyJewelryFeatures(aspects, meta, listing, categoryPath);
          // Style "Statement" only for a piece measured as one, or that she
          // said is one (15 Nov 2026).
          applyStatementStyle(aspects, meta, listing);
          // Clip-on earrings: never Style "Stud"; "Clip-On" in the field
          // whose eBay list has it (the seller, 16 Nov 2026).
          applyClipEarrings(aspects, meta, listing, categoryPath);
          // Height / width / depth from her notes or the measurement line;
          // "Imported" is never a country (12 Nov 2026).
          applyMeasuredDimensions(aspects, meta, listing);
          clearStoneSizes(aspects);
          // No counting stones off a photo; Style takes the title's own word
          // when eBay's list has it (10 Dec 2026).
          clearUncountedStones(aspects, listing);
          applyNamedStyle(aspects, meta, listing);
          dropImportedCountry(aspects);
          if (fillReport) fill = describeFill(withoutSettledRefusals(fillReport, aspects));
          // Nothing is put back. A word eBay has no entry for filters nothing
          // and searches nothing, so an empty aspect is the honest result —
          // and it is not silent: validateAspects below reports a missing
          // REQUIRED aspect as "Enter <name>" in the preparation issues, where
          // the seller can supply eBay's own word before publishing.
          if (Object.keys(dropped).length)
            console.log(
              `[ebay/prepare] left empty, no eBay value: ${Object.entries(dropped)
                .map(([k, v]) => `${k}=${v.join("/")}`)
                .join(", ")}`,
            );
          // Path, then photos, then the seller's note have all had their turn
          // at Department by now. Her rule for whatever is still undecided:
          // Women, where eBay offers it in this category.
          applyDefaultDepartment(aspects, meta);
          // Same idea for an ordinary pendant: Charm, when nothing more
          // specific was found (the seller's rule, 28 Oct 2026).
          applyDefaultPendantType(aspects, meta, listing);
          fillShoeSizes(aspects, meta, listing.size);
          // Size from eBay's own list ("M", not "M Medium"), or empty so the
          // card asks — the seller's rule, 31 Oct 2026.
          pickSizeFromList(aspects, meta, listing.size, womensForeignSize(listing) ?? otherSizeForList(listing));
          // Ring Size: the nearest value on eBay's list to the American size
          // (the seller, 16 Nov 2026).
          applyRingSize(aspects, meta, listing);
          applyAspectAliases(aspects, meta);
          enforceCardinality(aspects, meta);
          sanitizeNumericAspects(aspects, meta);
          // Names a seller reads, in every category (12 Nov 2026).
          const accepted = [...ids].map((id) => CONDITION_ID_ENUM[id]).filter(Boolean);
          const conditions = [...ids]
            .filter((id) => CONDITION_ID_ENUM[id])
            .map((id) => ({
              value: CONDITION_ID_ENUM[id],
              label: conditionMenuLabel(CONDITION_ID_ENUM[id], accepted),
            }));
          listing.category_id = id;
          // Kept with the ID so the next Prepare can still read Department
          // off it without searching for the category again.
          listing.category_path = categoryPath;
          listing.item_specifics = Object.fromEntries(
            Object.entries(aspects).map(([k, v]) => [k, v.join(" | ")]),
          );
          // Her choice when this category takes it; otherwise the one that
          // matches the grade — every category, never empty when one fits
          // (the seller, 12 Dec 2026).
          listing.ebay_condition = pickEbayCondition(listing.ebay_condition, listing.condition, accepted);
          const expiresAt = Date.now() + 23 * 3600_000;
          return NextResponse.json({
            ok: true,
            listing,
            preparation: {
              categoryId: id,
              categoryName: categoryPath || `Category ${id}`,
suggestions,
              aspects: meta,
              conditions,
              expiresAt,
              signature: signReview(id, expiresAt),
              fill,
              ...(categorySelection
                ? {
                    categoryChoices: {
                      aiPick: categorySelection.selected.id,
                      options: [
                        {
                          id: categorySelection.selected.id,
                          path: categorySelection.selected.path,
                          warning: "",
                        },
                        ...categorySelection.alternatives.map((a) => ({
                          id: a.id,
                          path: a.path,
                          warning: a.warning,
                        })),
                      ],
                      reason: categorySelection.reason,
                      confidence: categorySelection.confidence,
                    },
                  }
                : {}),
              issues: validateAspects(aspects, meta),
            },
            // The choice made during the online search was used (16 Dec 2026).
            categoryReused,
            usage: currentUsage(),
          });
        } catch (e) {
          return NextResponse.json(
            { ok: false, error: validationMessage(e), usage: currentUsage() },
            { status: 422 },
          );
        }
      }),
    )
  ).result;
}
