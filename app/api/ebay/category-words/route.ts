// eBay's own categories for a draft's new words (Olya, 24 Dec 2026): the menu
// follows a corrected title. eBay's category search only: no AI, no cost.
// See lib/category-words.ts.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { guardApiRequest } from "@/lib/api-guard";
import { validationMessage } from "@/lib/validation";
import { categoriesForWords } from "@/lib/ebay/categorySelect";
import { withDeadline } from "@/lib/network";

export const maxDuration = 30;

const bodySchema = z.object({ queries: z.array(z.string().trim().min(1).max(180)).min(1).max(3) });

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;
  return withDeadline(25_000, async () => {
    try {
      const { queries } = bodySchema.parse(await req.json());
      return NextResponse.json({ ok: true, options: await categoriesForWords(queries) });
    } catch (e) {
      return NextResponse.json({ ok: false, error: validationMessage(e) }, { status: 422 });
    }
  });
}
