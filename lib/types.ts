import type { AspectMeta } from "./ebay/taxonomy";
import type { AiUsage } from "./ai-usage";
import type { ShippingSelection } from "./validation";
import type { VintageInfo } from "./vintage";
// Shape of a generated listing. Mirrors the JSON the model returns in the
// Python script's analyze_photos(), plus the routed profile.

export interface ListingResult {
  title: string;
  category?: string;
  category_hint?: string;
  category_id?: string;
  /**
   * eBay's path for category_id ("… > Women > Women's Shoes > Heels"), kept
   * beside it. Department is read off this path, and it is only known when
   * the app searches for the category itself — so without it, a second
   * Prepare or a category picked from the suggestions loses the Department.
   * Cleared whenever the ID is typed by hand, since it would then be stale.
   */
  category_path?: string;
  ebay_condition?: string;
  evidence?: Record<string, number[]>;
  brand?: string;
  item_type?: string;
  color?: string[] | string;
  size?: string;
  material?: string;
  condition?: string;
  condition_notes?: string;
  /** Her typed notes the listing was written or updated from. */
  seller_notes?: string;
  /** The sizes from her notes that already stand in the description (typed-sizes.ts). */
  notes_sizes?: string;
  /** Facts from the item's own product page online — evidence like her notes. */
  web_facts?: string;
  /**
   * What the writer was not sure of, or where the texts disagree — shown at
   * the top of the draft with a button for each choice (12 Nov 2026).
   */
  doubts?: ListingDoubt[];
  /** Fields whose doubt the seller settled — not asked again. */
  doubts_resolved?: string[];
  measurements?: string;
  description: string;
  suggested_price?: number | string;
  search_terms?: string[];
  seo_keywords?: string[];
  key_features?: string[];
  /** Named style aesthetics the item shows — what buyers browse by. */
  aesthetics?: string[];
  /**
   * Whether a piece of jewellery is a statement piece — decided only by a
   * measurement (the seller's rule, 15 Nov 2026; see statement.ts).
   */
  statement?: StatementInfo;
  /**
   * Contact details seen in the photos (a website on a label, a phone on a
   * tag) or taken out of the text. Never published — shown to the seller so
   * she crops or removes the photo; eBay hides listings that show them.
   */
  contact_seen?: string[];
  /** Maker's marks seen in the photos (stamp, logo, signature tag), with the photo. */
  maker_marks?: string[];
  /**
   * Where the brand came from: read on the piece ("label"), the seller's note,
   * several agreeing maker's marks ("marks"), the seller herself, or nowhere.
   */
  brand_source?: "label" | "note" | "marks" | "seller" | "none";
  /** Possible makers when the marks do not settle it — the seller picks. */
  brand_candidates?: { brand: string; why: string }[];
  /**
   * False while a brand named from marks waits for the seller's word; true
   * once she confirms it, picks a candidate or types the brand herself.
   */
  brand_confirmed?: boolean;
  /** This card's mark has been kept in the brand memory. */
  brand_remembered?: boolean;
  /**
   * Sections left out of the description to keep it within 1000 characters
   * (eBay shows that much in full on a phone). Shown on the card.
   */
  description_dropped?: string[];
  /**
   * For the seller's other shops, shown on the card for copying and never
   * sent to eBay: up to 5 hashtags for Depop and Mercari (most important
   * first — Mercari and Poshmark take 3, Depop 5), and 13 Etsy tags.
   */
  hashtags?: string[];
  etsy_tags?: string[];
  /**
   * The tags as the analysis wrote them. What the seller changes is measured
   * against these when she presses Remember, so the program learns from her.
   */
  hashtags_original?: string[];
  /** Which of the seller's phrases the opening sentence was modelled on. */
  style_phrase_id?: string;
  etsy_tags_original?: string[];
  item_specifics?: Record<string, string>;
  item_profile?: string;
  /**
   * Vintage from the seller's note, or "Possible vintage" from dating clues
   * in the photos, waiting for her tick (see vintage.ts).
   */
  vintage?: VintageInfo;
}

export interface AnalyzeRequestBody {
  // Browser-resized JPEG data URLs or raw base64 strings.
  images: { mediaType: string; data: string }[];
  profile: string;
  // Optional model overrides; server falls back to its defaults when omitted.
  analysisModel?: string;
  routerModel?: string;
  /**
   * The same photos as `images`, in the same order, as the small on-screen
   * copies (~360px). Only the first step — telling what kind of thing this is —
   * looks at these: it needs the shape, not the tags, and small copies cost a
   * fraction. Optional: when missing or not matching, that step uses `images`.
   */
  routerImages?: { mediaType: string; data: string }[];
  /** Maker's marks the seller confirmed before (see brand-memory.ts). */
  references?: {
    brand: string;
    marks: string[];
    image?: { mediaType: string; data: string };
  }[];
  /** The seller's corrections to tags on earlier cards (see tag-memory.ts). */
  lessons?: string[];
  /** The seller's own phrases, in turn (see style-rotation.ts). */
  phrases?: { id: string; kind: string; stone?: string; scale?: "small" | "statement"; text: string }[];
  /** What she typed in the item's Notes box: facts she knows (12 Nov 2026). */
  sellerNotes?: string;
  /** Rules learned from her corrections of earlier cards (18 Nov 2026). */
  sellerRules?: import("./learn-diff").SellerRule[];
}

export interface AnalyzeResponse {
  ok: boolean;
  listing?: ListingResult;
  error?: string;
  /** Every AI call of the run, failed ones included — they were paid for. */
  usage?: import("./ai-usage").AiUsage[];
}

export interface SortResponse {
  ok: boolean;
  groups?: { name: string; photoIndices: number[] }[];
  orphanIndices?: number[];
  error?: string;
}

// ── Client-side working model for the bulk flow ──────────────────────────────

export interface Photo {
  id: string;
  previewUrl: string;
  mediaType: string;
  original?: Blob;
  uploadData?: string;
  analysisSelected?: boolean;
  /** The month it was taken, "2026-12", when the file said so — see lib/photo-month.ts. */
  takenMonth?: string;
  data: string; // base64, no prefix
}

/** "queued": waiting in the cheap queue, written by morning at half price (18 Nov 2026). */
export type ItemStatus = "idle" | "writing" | "queued" | "done" | "error";

export type PostStatus = "idle" | "posting" | "posted" | "error";

// Market price check from active eBay comps (see lib/ebay/comps.ts). Advisory:
// shown beside the AI's estimate so the seller prices with real data in view.
export interface CompsSource {
  id: string;
  title: string;
  url: string;
  price: number;
  shipping?: number;
  total?: number;
  condition: string;
  /** The listing's own picture on eBay, to compare with hers (26 Dec 2026). */
  image?: string;
}

export interface CompsSummary {
  ok: boolean;
  /** The prices are of this very item (its name or number), or only of similar ones (24 Dec 2026). */
  level?: "same" | "similar";
  sources?: CompsSource[];
  /** The same brand and kind only: to look at, never counted into the figures (24 Dec 2026). */
  more?: CompsSource[];
  /** Listings whose title carries her model's name or number, in any size and condition (26 Dec 2026). */
  same?: CompsSource[];
  /** What eBay finds by her photo. Alike, not proven the same: shown with pictures to compare. */
  looks?: CompsSource[];
  /** Her model's name or number, as looked for; empty when it is not known. */
  model?: string[];
  checkedAt?: string;
  matchBasis?: string;
  query: string;
  count: number;
  median?: number;
  trimmedMean?: number;
  low?: number;
  high?: number;
  confidence: number;
  basis: string;
  // Median with the deployment's PRICE_MARKUP_PERCENT applied — what the
  // "use median" button should set. Absent when no markup is configured.
  listPrice?: number;
}

export interface ItemGroup {
  id: string;
  sku: string; // "Dec-2026-1-COG5" — see lib/sku.ts
  /** What the seller paid for the item, in dollars; ends the SKU as -COG12. */
  cost?: number | "";
  name: string;
  /**
   * The Notes box on the items screen and the draft: what the seller knows
   * about the item that the photos may not show ("copper flower, bronze
   * disc"). The listing is written from it like from her photographed note.
   */
  notes?: string;
  /** The listing as the program first wrote it, to learn her corrections from (18 Nov 2026). */
  learnBase?: import("./learn-diff").LearnBase;
  /** "Now" or "By morning · half price", chosen per item on the items screen (18 Nov 2026). */
  writeMode?: import("./write-queue").WriteMode;
  /** While it waits in the cheap queue: what is needed to finish it. */
  queue?: import("./write-queue").QueuedWrite;
  /** The item looked up online after writing (12 Nov 2026). */
  lookup?: import("./product-lookup").ProductLookup;
  photoIds: string[];
  /**
   * Photos this item had that were found neither on this computer nor in the
   * cloud (Olya, 15 Dec 2026: a draft came back from History with 0 photos).
   * They no longer take places out of 12 or stop posting, but their ids stay
   * with the item, so the cloud never throws those photos away and "Return to
   * work" can still bring them back if they turn up.
   */
  lostPhotoIds?: string[];
  listing?: ListingResult;
  /**
   * The version the last Re-analyze replaced, kept as one spare copy with a
   * "Вернуть старую" button (Olya, 15 Dec 2026). See lib/previous-version.ts.
   */
  previousVersion?: import("./previous-version").PreviousVersion;
  /** Shown on the draft when a new writing failed and the old text stayed (16 Dec 2026). */
  rewriteNote?: string;
  status: ItemStatus;
  error?: string;
  analysisPhotoIds?: string[];
  /**
   * The item specifics (and their photo citations) exactly as the listing was
   * first written, before any category shaped them. Switching to another
   * category starts again from these, so the new category is filled as if it
   * had been chosen in the first place.
   */
  analysisSpecifics?: Record<string, string>;
  analysisEvidence?: Record<string, number[]>;
  preparation?: PreparedCategory;
  /** eBay's categories for the title as it reads now (24 Dec 2026; category-words.ts). */
  categorySearch?: CategorySearch;
  preparationError?: string;
  usage?: AiUsage[];
  /** How long each step of the last writing took (Olya, 16 Dec 2026). */
  timing?: import("./step-times").StepTiming;
  compsStatus?: "loading" | "unavailable" | "ready" | "stale";
  shipping?: Partial<ShippingSelection>;
  imageUrls?: string[];
  uploadedPhotoIds?: string[];
  publicationAttemptSku?: string;
  evidencePhotoIds?: string[];
  // Market price check (fetched right after the listing is written)
  comps?: CompsSummary;
  /** The words the comps were found by (lib/similar-listings.ts). */
  compsFor?: string;
  // eBay posting state (Phase 2)
  postStatus?: PostStatus;
  listingId?: string;
  postError?: string;
  // Non-fatal quality warnings from the last publish (e.g. schema unavailable)
  postWarnings?: string[];
  /**
   * Post with the listing's start delayed, instead of live at once. eBay offers
   * no way to create a Seller Hub draft through its API, and its own suggested
   * item specifics only appear on Revise — so a delayed start is the window in
   * which the seller can open it on eBay and accept them before it goes live.
   */
  scheduleStart?: boolean;
  /** The start time the seller picked for this draft (local "YYYY-MM-DDTHH:mm"), when scheduling. */
  scheduleAt?: string;
  /** When a delayed listing goes live (ISO time), as eBay was told. */
  scheduledFor?: string;
  /** The seller's name for the eBay account it was posted to ("Jewelry"). */
  postedAccount?: string;
  /** "Allow offers" — on unless she turns it off (1 Nov 2026). */
  allowOffers?: boolean;
  /** "Minimum offer amount": eBay declines lower offers. Empty = none. */
  minOffer?: number | "";
  /** The price that minimum was typed for; a new price brings back 30% below it (12 Dec 2026). */
  minOfferPrice?: number;
}

/** The eBay account posts go to now; `key` changes on every switch. */
export interface EbayAccountInfo {
  label: string;
  slot: number | null;
  key: number;
}

/** One category the seller can pick on the card. */
export interface CategoryOption {
  id: string;
  path: string;
  /** Empty, or the AI's caution: a required field may have no word for the item. */
  warning?: string;
}

/**
 * The AI's category choice, kept on the card: its pick first, then 0–3
 * alternates, best first. It is produced only when the app searches for the
 * category itself (right after a listing is written), so the card carries it
 * forward through every later Prepare instead of losing it.
 */
export interface CategoryChoices {
  aiPick: string;
  options: CategoryOption[];
  reason: string;
  confidence: "high" | "medium" | "low";
}

/** The words eBay's category list was last searched for, and what it gave. */
export interface CategorySearch {
  key: string;
  options: CategoryOption[];
}

export interface PreparedCategory {
  suggestions?: import("./ebay/taxonomy").CategorySuggestion[];
  categoryChoices?: CategoryChoices;
  categoryId: string;
  categoryName: string;
  aspects: AspectMeta[];
  conditions: { value: string; label: string }[];
  expiresAt: number;
  signature: string;
  /**
   * One sentence on what the photo-analysis pass did. It is best-effort and
   * silent on failure, so without this the seller cannot tell a considered
   * "nothing to add" from a field that was never looked at.
   */
  fill?: string;
  issues: string[];
}

/**
 * A statement piece or not: "yes" / "no" from a measurement or the seller,
 * "unsure" while nothing measures a piece that may be big (she is asked),
 * "not_jewelry" for anything else. `measure`: which measurement, from where.
 */
export interface StatementInfo {
  answer: "yes" | "no" | "unsure" | "not_jewelry";
  measure: string;
}

/** One thing the writer was not sure of — the field and the choices. */
export interface ListingDoubt {
  field: string;
  options: string[];
  why: string;
}
