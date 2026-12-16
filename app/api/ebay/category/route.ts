// The eBay category, chosen while the online search runs (Olya, 16 Dec 2026:
// "шаги одновременно"). The same choice Prepare used to make after the
// search — same photos, same model, same rules — only earlier. Prepare uses
// it when the search left eBay's candidate categories as they were, and
// chooses again otherwise (see lib/category-pick.ts).
import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/api-guard";
import {
  imagesSchema,
  parseDraftListing,
  routerImagesSchema,
  validationMessage,
} from "@/lib/validation";
import {
  buildCategoryQueries,
  rememberedCategoriesSchema,
  selectBestLeafCategory,
} from "@/lib/ebay/categorySelect";
import { withDeadline } from "@/lib/network";
import { collectUsage, currentUsage } from "@/lib/ai-usage";

export const maxDuration = 90;

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;
  return (
    await collectUsage(() =>
      withDeadline(75_000, async () => {
        try {
          const body = await req.json();
          const listing = parseDraftListing(body.listing);
          // The small on-screen copies when the screen has them (the same
          // ones Prepare would use for the category); otherwise the photos.
          const small = routerImagesSchema.safeParse(body.categoryImages ?? []);
          const photos =
            small.success && small.data.length ? small.data : imagesSchema.parse(body.images);
          const selection = await selectBestLeafCategory(
            listing,
            photos,
            rememberedCategoriesSchema.safeParse(body.categories ?? []).data ?? [],
          );
          return NextResponse.json({
            ok: true,
            pick: { queries: buildCategoryQueries(listing), selection },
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
