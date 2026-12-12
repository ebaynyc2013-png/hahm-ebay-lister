import { PHOTO_FACT_SCHEMA } from "./photo-facts";
const string = { type: "string" };
const strings = { type: "array", items: string };

// The model writes these fields in exactly this order and cannot look ahead.
// The title used to come first — before the model had even said what the item
// was — and a denim shirt dress came back titled "Dress Shirt" while its own
// item_type, a line further down, said Dress. Facts now come first; the title
// is built last, out of them; the description, which opens with the title
// word for word, comes after it.
export const AI_LISTING_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    // What the item is, said FIRST (the seller, 12 Dec 2026): her Notes "TOUS
    // eyeglass case, not a jewelry box" fixed only the title, because
    // category and category_hint came first and had already said jewelry box.
    // Moved, not added: the answer form is at Anthropic's size limit (see
    // "statement" below), so no new field.
    item_type: string,
    category: string,
    category_hint: string,
    // Looked for before the brand is named: a mark seen first is a mark the
    // brand has to answer to (never "Unbranded" with a maker's mark in view).
    maker_marks: strings,
    brand: string,
    brand_source: {
      type: "string",
      enum: ["label", "note", "marks", "none"],
    },
    // Possible makers when the marks do not settle it; the seller picks.
    brand_candidates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { brand: string, why: string },
        required: ["brand", "why"],
      },
    },
    color: strings,
    size: string,
    material: string,
    condition: {
      type: "string",
      enum: [
        "EXCELLENT",
        "VERY_GOOD",
        "GOOD",
        "FAIR",
        "FOR_PARTS_OR_NOT_WORKING",
      ],
    },
    condition_notes: string,
    key_features: strings,
    // Named style aesthetics the item genuinely shows — the words buyers
    // browse by. Empty is a normal answer for a plain item.
    aesthetics: strings,
    // A statement piece or not — only by a measurement (the seller's rule,
    // 15 Nov 2026), and before the title: it decides the words the title,
    // the description and the tags may use. ONE plain string, "answer:
    // measure", read by the program. The answer form is at Anthropic's size
    // limit: a nested object with a list of answers, and then even two extra
    // strings, were refused ("The compiled grammar is too large") and every
    // listing on the test copy failed (29 Nov 2026). The old "measurements"
    // field, always empty, was taken out to make room.
    statement: string,
    photo_views: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          photo: { type: "integer" },
          view: { type: "string", enum: ["front", "back", "side", "detail", "label", "note", "other"] },
        },
        required: ["photo", "view"],
      },
    },
    detail_places: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          detail: string,
          place: { type: "string", enum: ["front", "back", "side", "unknown"] },
          photos: { type: "array", items: { type: "integer" } },
        },
        required: ["detail", "place", "photos"],
      },
    },
    // Vintage and its era: from the seller's note, or — when the note says
    // nothing — dating clues seen on labels and construction, which the
    // seller confirms on the card before anything changes (31 Oct 2026).
    vintage: {
      type: "object",
      additionalProperties: false,
      properties: {
        source: { type: "string", enum: ["note", "clues", "none"] },
        era: string,
        reasons: string,
      },
      required: ["source", "era", "reasons"],
    },
    // Websites, phones, emails, @handles or QR codes readable in the photos —
    // reported here and written nowhere else (eBay hides listings showing them).
    contact_seen: strings,
    specifics: {
      type: "array",
      items: PHOTO_FACT_SCHEMA,
    },
    search_terms: strings,
    seo_keywords: strings,
    suggested_price: { type: "number" },
    // No maxLength here: a hard limit in the answer's form cut a title off in
    // the middle of a word (13 Nov 2026). The prompt asks for 80 at most, and
    // fitTitle drops whole words from the end of a longer one.
    title: { type: "string" },
    // Which of the seller's phrases the opening sentence is modelled on.
    style_phrase_id: string,
    description: string,
    // For Depop/Mercari and Etsy — shown on the card, never sent to eBay.
    hashtags: strings,
    etsy_tags: strings,
    // What it was not sure of — the seller picks with one click (12 Nov 2026).
    doubts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { field: string, options: strings, why: string },
        required: ["field", "options", "why"],
      },
    },
  },
  required: [
    "item_type",
    "category",
    "category_hint",
    "maker_marks",
    "brand",
    "brand_source",
    "brand_candidates",
    "color",
    "size",
    "material",
    "condition",
    "condition_notes",
    "key_features",
    "aesthetics",
    "statement",
    "photo_views",
    "detail_places",
    "vintage",
    "contact_seen",
    "specifics",
    "search_terms",
    "seo_keywords",
    "suggested_price",
    "title",
    "style_phrase_id",
    "description",
    "hashtags",
    "etsy_tags",
    "doubts",
  ],
};

/** Fields that must be settled before the title is written. */
export const FACTS_BEFORE_TITLE = [
  "brand",
  "item_type",
  "color",
  "size",
  "material",
  "condition",
  "aesthetics",
  "statement",
  "photo_views",
  "detail_places",
  "vintage",
  "specifics",
  "search_terms",
] as const;
