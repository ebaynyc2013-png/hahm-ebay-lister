// A size the seller types is the size (Olya, 24 Dec 2026: "5.5 H x 4.0 W cm"
// came out as 5.7 x 3.8; "if he gave one size and I write him another, he must
// correct it in the description to mine"). Plain code, no AI, free:
//   - her own numbers stand in the description exactly as she typed them; only
//     the other unit is worked out from them (inches to the nearest quarter,
//     her rule of 12 Nov 2026; under 1 inch two decimals);
//   - they win over a ruler, a label, a store page and the writer's own words;
//   - the eBay size fields and the title follow.
// Where it is not clear which measurement her number belongs to, nothing is
// changed. A number with no unit (a year, 925, a price, a ring size) is never
// a size.
//
// Client-safe: no server imports.

import { isJewelry, isRing } from "./jewelry-title";
import type { ListingResult, StatementInfo } from "./types";

type Letter = "H" | "W" | "D" | "L";
type Unit = "in" | "cm" | "mm";

/** One side as she typed it. */
export interface TypedSide {
  n: string;
  unit: Unit;
  letter: Letter | "";
  /** The same side in the other system, when she typed both. */
  also?: { n: string; unit: Unit };
}

/** One size in her words: "chain 45 cm", "5.5 H x 4.0 W cm". */
export interface TypedSize {
  sides: TypedSide[];
  /** Every other word beside it, in English, small letters: "chain", "scratch". */
  words: string[];
}

interface FieldMeta {
  name: string;
  values: string[];
}

// ── Reading what she typed ───────────────────────────────────────────────────

const RUSSIAN: [RegExp, string][] = [
  [/^высот/, "height"], [/^ширин/, "width"], [/^глубин/, "depth"], [/^толщин/, "depth"], [/^длин/, "length"],
  [/^диаметр/, "diameter"], [/^(?:кулон|подвеск|подвес)/, "pendant"], [/^цеп/, "chain"], [/^(?:ожерель|колье)/, "necklace"],
  [/^браслет/, "bracelet"], [/^сер(?:ьг|ёж|еж)/, "earring"], [/^(?:кольц|кольцо)/, "ring"], [/^брош/, "brooch"],
  [/^(?:камен|камн)/, "stone"], [/^жемчуж/, "pearl"], [/^ремеш|^ремн|^ремен/, "strap"], [/^ручк/, "handle"], [/^каблук/, "heel"],
  [/^сумк/, "bag"], [/^рукав/, "sleeve"], [/^тали/, "waist"], [/^груд/, "chest"], [/^б[её]д[её]?р/, "hip"], [/^плеч/, "shoulder"],
  [/^(?:размер|измерени|примерно|около|приблизительно|это|вещь|весь|вся|всего|точно|и|в|мой|мои|общ)/, "size"],
];

const DIMENSION: Record<string, Letter> = {
  h: "H", height: "H", high: "H", tall: "H",
  w: "W", width: "W", wide: "W",
  d: "D", depth: "D", deep: "D", thick: "D", thickness: "D",
  l: "L", length: "L", long: "L",
};

// Words that say nothing about which part is measured.
const FILLER =
  /^(?:sizes?|measure(?:s|d|ment|ments)?|dimensions?|actual|exact(?:ly)?|real|correct|true|right|my|is|are|it|its|it's|this|the|a|an|of|in|at|and|with|about|approx|approximately|around|total|overall|whole|full|item|piece|by|to|ruler|please|new|should|be|flat|across|laid|laying|lying)$/;

// The parts a line of the description is named for.
const PART =
  /^(?:pendant|charm|locket|medallion|medal|cross|face|top|earring|ring|brooch|pin|clip|stone|pearl|bead|crystal|chain|cord|necklace|choker|bracelet|bangle|cuff|band|clasp|bail|extender|strap|handle|drop|flap|pocket|lid|base|bowl|blade|dial|case|heel|shaft|sole|insole|platform|chest|bust|waist|hip|inseam|rise|shoulder|sleeve|thigh|hem|leg|collar|neck|pit|buckle|belt|frame|box|mirror|bag|diameter|circumference)$/;

const singular = (w: string) => (w.length > 3 && /s$/.test(w) && !/(?:ss|us|is)$/.test(w) ? w.slice(0, -1) : w);

/** The words of a phrase in small English letters, one form each. */
function wordsOf(s: string): string[] {
  return (String(s ?? "").toLowerCase().match(/[\p{L}][\p{L}']*/gu) ?? [])
    .map((w) => (/[а-яё]/.test(w) ? (RUSSIAN.find(([re]) => re.test(w))?.[1] ?? w) : w))
    .map(singular);
}

const UNIT_WORDS = String.raw`(?:centimet(?:er|re)s?|cm|millimet(?:er|re)s?|mm|inches|inch|in|"|'')`;
const DIM_WORDS = "(?:height|high|tall|width|wide|depth|deep|thickness|thick|length|long|h|w|d|l)";
const LINK = String.raw`(?:\s*(?:[:=\-]|is|of|approximately|approx\.?|about))*\s*`;
const BEFORE = new RegExp(String.raw`(${DIM_WORDS})(?![\p{L}])${LINK}(\d+(?:\.\d+)?)\s*(?:(${UNIT_WORDS})(?!\p{L}))?`, "iuy");
const AFTER = new RegExp(
  String.raw`(\d+(?:\.\d+)?)\s*(?:(${UNIT_WORDS})(?!\p{L}))?(?:\s*(?:in\s+)?(${DIM_WORDS})(?!\p{L}))?(?:\s*(${UNIT_WORDS})(?!\p{L}))?`,
  "iuy",
);
// `5.5"H`: the mark needs no space or word end after it.
const AFTER_MARK = new RegExp(String.raw`(\d+(?:\.\d+)?)\s*("|'')\s*(?:(${DIM_WORDS})(?!\p{L}))?`, "iuy");
const TIMES = /\s*(?:x|×|\*|by)\s*/iuy;

const unitOf = (u: string | undefined): Unit | "" =>
  !u ? "" : /^(?:c)/i.test(u) ? "cm" : /^m/i.test(u) ? "mm" : "in";

/** One spelling for marks, commas, fractions and Russian units. */
function plain(text: string): string {
  return String(text ?? "")
    .replace(/[”“″]|''/g, '"')
    .replace(/(\d)\s*(?:сантиметр\p{L}*|см)(?!\p{L})/giu, "$1 cm ")
    .replace(/(\d)\s*(?:миллиметр\p{L}*|мм)(?!\p{L})/giu, "$1 mm ")
    .replace(/(\d)\s*дюйм\p{L}*/giu, "$1 in ")
    .replace(/(?<![\p{L}])(?:сантиметр\p{L}*|см)(?!\p{L})/giu, "cm")
    .replace(/(?<![\p{L}])(?:миллиметр\p{L}*|мм)(?!\p{L})/giu, "mm")
    .replace(/(?<![\p{L}])высот\p{L}*/giu, "height")
    .replace(/(?<![\p{L}])ширин\p{L}*/giu, "width")
    .replace(/(?<![\p{L}])(?:глубин|толщин)\p{L}*/giu, "depth")
    .replace(/(?<![\p{L}])длин\p{L}*/giu, "length")
    // "5.5 на 4", a Russian "х" between numbers.
    .replace(/(?<=[\d"mHWDLhwdl])\s*(?:х|на)\s*(?=\d|[HWDL]\b)/giu, " x ")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/(\d)\s*¼/g, "$1.25").replace(/(\d)\s*½/g, "$1.5").replace(/(\d)\s*¾/g, "$1.75")
    .replace(/¼/g, "0.25").replace(/½/g, "0.5").replace(/¾/g, "0.75")
    .replace(/(?<![\d./])(?:(\d+)[\s-]+)?(\d{1,2})\/(2|4|8|16)(?![\d/])/g, (m, whole, a, b) =>
      Number(a) < Number(b) ? String(Number(whole ?? 0) + Number(a) / Number(b)) : m,
    );
}

interface Found {
  start: number;
  end: number;
  sides: TypedSide[];
}

/** Every size with a unit in the text, where it stands. */
function findSizes(t: string): Found[] {
  const out: Found[] = [];
  const side = (at: number): { end: number; n: string; unit: Unit | ""; letter: Letter | "" } | null => {
    for (const [re, order] of [
      [BEFORE, "before"],
      [AFTER_MARK, "mark"],
      [AFTER, "after"],
    ] as const) {
      re.lastIndex = at;
      const m = re.exec(t);
      if (!m) continue;
      if (order === "before") return { end: re.lastIndex, n: m[2], unit: unitOf(m[3]), letter: DIMENSION[m[1].toLowerCase()] ?? "" };
      const letter = m[3] ? (DIMENSION[m[3].toLowerCase()] ?? "") : "";
      return { end: re.lastIndex, n: m[1], unit: unitOf(m[2]) || unitOf(m[4]), letter };
    }
    return null;
  };
  let i = 0;
  while (i < t.length) {
    // A number inside a word, a price, a mark or a model number is no size.
    const starts = /[\p{L}\d]/u.test(t[i]) && !/[\p{L}\d.$#/€£]/u.test(t[i - 1] ?? " ");
    const first = starts ? side(i) : null;
    if (!first) {
      i++;
      continue;
    }
    const sides = [first];
    let end = first.end;
    for (;;) {
      TIMES.lastIndex = end;
      if (!TIMES.exec(t)) break;
      const next = side(TIMES.lastIndex);
      if (!next) break;
      sides.push(next);
      end = next.end;
    }
    // "35-40 cm": a range is not one size.
    const range = /\d\s*(?:-|–|to)\s*$/i.test(t.slice(0, i)) || /^\s*(?:-|–|to\b)\s*\d/i.test(t.slice(end));
    // The unit after the last side is every side's ("5.5 x 4.0 cm").
    for (let k = sides.length - 2; k >= 0; k--) sides[k].unit ||= sides[k + 1].unit;
    for (let k = 1; k < sides.length; k++) sides[k].unit ||= sides[k - 1].unit;
    const letters = sides.map((s) => s.letter).filter(Boolean);
    // "bought in 1985 in Santa Fe", "3 in 1": the word "in", not inches.
    const word = /in\s*$/i.test(t.slice(i, end)) && (/^\s*\d/.test(t.slice(end)) || /^(?:1[89]|20)\d\d$/.test(sides[0].n));
    const good =
      !range &&
      !word &&
      sides.length <= 3 &&
      sides.every((s) => s.unit && Number(s.n) > 0 && Number(s.n) < 10000) &&
      new Set(letters).size === letters.length;
    if (good) out.push({ start: i, end, sides: sides.map((s) => ({ n: s.n, unit: s.unit as Unit, letter: s.letter })) });
    i = Math.max(end, i + 1);
  }
  return out;
}

const inchesOf = (s: { n: string; unit: Unit }) =>
  s.unit === "in" ? Number(s.n) : s.unit === "cm" ? Number(s.n) / 2.54 : Number(s.n) / 25.4;

/** The sizes in her words, each with the words that stand beside it. */
export function typedSizes(text: string | undefined): TypedSize[] {
  const t = plain(String(text ?? ""));
  const found = findSizes(t);
  const cut = /[,;\n()]|\.(?=\s|$)|\s\+\s|\sand\s|\sи\s/giu;
  const out: (TypedSize & { clause: number; end: number })[] = [];
  found.forEach((f, k) => {
    const prevEnd = k ? found[k - 1].end : 0;
    const nextStart = found[k + 1]?.start ?? t.length;
    const before = t.slice(prevEnd, f.start);
    const after = t.slice(f.end, nextStart);
    const cuts = [...before.matchAll(cut)];
    const lastCut = cuts.length ? cuts[cuts.length - 1] : null;
    const firstCut = [...after.matchAll(cut)][0];
    const own = lastCut ? before.slice(lastCut.index + lastCut[0].length) : before;
    // No comma between two sizes: "chain 45 cm pendant 5 cm" names each before
    // its number, "45 cm chain 5 cm pendant" after it.
    const same = k > 0 && !lastCut ? out[out.length - 1] : null;
    const names = (s: string) => wordsOf(s).filter((w) => !FILLER.test(w));
    const leads = names(own);
    const takesBefore = !same || same.words.some((w) => w.startsWith("<"));
    const words = [
      ...(takesBefore ? leads.map((w) => `<${w}`) : []),
      ...(!firstCut && k + 1 < found.length && takesBefore && leads.length
        ? []
        : names(firstCut ? after.slice(0, firstCut.index) : after)),
    ];
    // `2.25" (5.7 cm)`: the same size in both systems is one size.
    const twin = out[out.length - 1];
    const between = t.slice(prevEnd, f.start);
    if (
      twin && k > 0 && /^\s*[(/=,]?\s*$/.test(between) && twin.sides.length === f.sides.length &&
      twin.sides.every((s, i) => (s.unit === "in") !== (f.sides[i].unit === "in") && !s.also &&
        Math.abs(inchesOf(s) - inchesOf(f.sides[i])) <= 0.07 * inchesOf(s) + 0.13)
    ) {
      twin.sides.forEach((s, i) => {
        s.also = { n: f.sides[i].n, unit: f.sides[i].unit };
        s.letter ||= f.sides[i].letter;
      });
      twin.words.push(...words.filter((w) => !w.startsWith("<")));
      twin.end = f.end;
      return;
    }
    out.push({ sides: f.sides, words, clause: k, end: f.end });
  });
  // "5.5 cm high, 4 cm wide" is one size with two sides.
  const merged: TypedSize[] = [];
  for (const s of out) {
    const size: TypedSize = { sides: s.sides, words: s.words.map((w) => w.replace(/^</, "")) };
    const last = merged[merged.length - 1];
    const lettered = (x: TypedSize) => x.sides.every((y) => /^[HWD]$/.test(y.letter));
    if (
      last && lettered(last) && lettered(size) && last.sides.length + size.sides.length <= 3 &&
      (!size.words.length || size.words.join(" ") === last.words.join(" ")) &&
      !size.sides.some((y) => last.sides.some((z) => z.letter === y.letter))
    )
      last.sides.push(...size.sides);
    else merged.push(size);
  }
  // Her order: height, width, depth (12 Nov 2026).
  for (const s of merged)
    if (s.sides.length > 1 && s.sides.every((x) => /^[HWD]$/.test(x.letter)))
      s.sides.sort((a, b) => "HWD".indexOf(a.letter) - "HWD".indexOf(b.letter));
  return merged;
}

/** The sizes as one short line — to see whether they changed. */
export function sizesKey(sizes: TypedSize[]): string {
  return sizes
    .map((s) => `${s.words.join(" ")} ${s.sides.map((x) => `${x.letter}${x.n}${x.unit}`).join("x")}`.trim())
    .join("; ")
    .slice(0, 300);
}

/** The sizes for the line under Notes: "5.5 x 4.0 cm". */
export function sayFor(sizes: TypedSize[]): string {
  return sizes
    .map((s) => {
      const one = new Set(s.sides.map((x) => x.unit)).size === 1;
      return one ? `${s.sides.map((x) => x.n).join(" x ")} ${s.sides[0].unit}` : s.sides.map((x) => `${x.n} ${x.unit}`).join(" x ");
    })
    .join(", ");
}

/** Height, width and depth in inches from her words, for eBay's fields. */
export function typedDimensions(text: string | undefined): Partial<Record<"H" | "W" | "D", number>> {
  const out: Partial<Record<"H" | "W" | "D", number>> = {};
  for (const s of typedSizes(text)) {
    if (s.words.some((w) => PART.test(w) && !/^(?:pendant|charm|brooch|pin|earring|bag|box|case)$/.test(w))) continue;
    for (const x of s.sides)
      if (x.letter && x.letter !== "L" && out[x.letter] === undefined) out[x.letter] = inchesOf(x);
  }
  return out;
}

/** Does one of the sides typed in centimetres come to this many inches (to the quarter)? */
export function holdsInches(text: string, inches: number): boolean {
  return typedSizes(text).some((s) => s.sides.some((x) => x.unit !== "in" && Number(inchText(inchesOf(x))) === inches));
}

// ── The lines of the description ─────────────────────────────────────────────

/** One side as a line writes it: 2.25" and 5.5 cm. */
interface Side {
  inch: string;
  metric: string;
  unit: "cm" | "mm";
  letter: Letter | "";
  /** She typed inches: the metric number is only worked out. */
  counted?: boolean;
}

interface Line {
  at: number;
  label: string;
  part: string[];
  letter: Letter | "";
  sides: Side[];
  tail: string;
}

const tidy = (n: number, digits: number) => String(Number(n.toFixed(digits)));
/** Inches the way her listings write them: to the quarter, under 1 inch two decimals. */
const inchText = (n: number) => (n < 1 ? tidy(n, 2) : tidy(Math.round(n * 4) / 4, 2));

function sideOf(x: TypedSide): Side {
  const n = inchesOf(x);
  if (x.unit !== "in") return { inch: x.also?.unit === "in" ? x.also.n : inchText(n), metric: x.n, unit: x.unit, letter: x.letter };
  if (x.also && x.also.unit !== "in") return { inch: x.n, metric: x.also.n, unit: x.also.unit, letter: x.letter };
  return n < 1
    ? { inch: x.n, metric: tidy(n * 25.4, 0), unit: "mm", letter: x.letter, counted: true }
    : { inch: x.n, metric: tidy(n * 2.54, 1), unit: "cm", letter: x.letter, counted: true };
}

/** The value of a measurement line in her format (12 and 29 Nov 2026). */
function valueText(sides: Side[], jewelry: boolean): string {
  const many = sides.length > 1;
  const letters = many && !jewelry && sides.every((s) => s.letter);
  const inches = sides.map((s) => `${s.inch}"${letters ? s.letter : ""}`).join(" x ");
  const one = new Set(sides.map((s) => s.unit)).size === 1;
  const metric =
    many && !jewelry && one
      ? `${sides.map((s) => `${s.metric}${letters ? ` ${s.letter}` : ""}`).join(" x ")} ${sides[0].unit}`
      : sides.map((s) => `${s.metric} ${s.unit}${letters ? ` ${s.letter}` : ""}`).join(" x ");
  return `${inches} (${metric})`;
}

const NOT_MEASURED = /^(?:size|ring size|marked size|tagged size|shoe size|weight|brand|condition|colou?r|materials?|style|model|hallmarks?|details|etsy tags?|tags?)$/i;
const NUMBER = String.raw`\d+(?:\.\d+)?`;
const LINE = new RegExp(
  String.raw`^\s*(?:[•*-]\s*)?(\p{L}[\p{L} /&'-]{0,40}?)\s*:\s*((?:approximately|approx\.?|about)\s*)?(${NUMBER}\s*(?:"|in\b|inch(?:es)?\b|cm\b|mm\b|[HWDL]\b|x\b).*)$`,
  "iu",
);

/** What a label or an eBay field is named for: its part and its dimension. */
function named(label: string): { part: string[]; letter: Letter | "" } {
  const part: string[] = [];
  let letter: Letter | "" = "";
  for (const w of wordsOf(label)) {
    if (DIMENSION[w]) letter = DIMENSION[w];
    else if (PART.test(w) && !part.includes(w)) part.push(w);
  }
  return { part, letter };
}

function readLines(description: string): Line[] {
  const out: Line[] = [];
  description.split("\n").forEach((raw, at) => {
    const m = plain(raw).match(LINE);
    if (!m || NOT_MEASURED.test(m[1].trim())) return;
    const sizes = typedSizesOfLine(m[3]);
    if (!sizes) return;
    out.push({ at, label: m[1].trim(), ...named(m[1]), ...sizes });
  });
  return out;
}

function typedSizesOfLine(value: string): { sides: Side[]; tail: string } | null {
  const found = findSizes(value);
  if (!found.length || found[0].start > 0) return null;
  const [a, b] = found;
  const twin =
    b && b.sides.length === a.sides.length && /^\s*\(\s*$/.test(value.slice(a.end, b.start)) && a.sides[0].unit !== b.sides[0].unit
      ? b
      : null;
  const sides = a.sides.map((s, i) =>
    sideOf({ ...s, letter: s.letter || twin?.sides[i].letter || "", ...(twin ? { also: twin.sides[i] } : {}) }),
  );
  const rest = value.slice(twin ? twin.end : a.end);
  return { sides, tail: twin ? rest.replace(/^[^)]*\)/, "") : rest };
}

// ── Which line is hers ───────────────────────────────────────────────────────

/** The words the item itself is called: "Pendant Necklace" → pendant, necklace. */
function itemWords(l: ListingResult): string[] {
  return wordsOf(String(l.item_type ?? ""));
}
const itemNoun = (l: ListingResult) => itemWords(l).pop() ?? "";

const ONE_PIECE = /^(?:pendant|charm|locket|medallion|medal|cross|earring|brooch|pin|clip)$/;
const LONG_PIECE = /^(?:necklace|choker|chain|bracelet|bangle|cuff|belt|strap|lariat)$/;
const WHOLE_LABEL = /^(?:measurements?|dimensions?|actual measurements|overall|item|piece|size)$/i;

interface Target {
  /** null: not clear what is measured. */
  part: string[] | null;
  letter: Letter | "";
}

/** What her size is of: the whole item ([]), a named part, or not clear (null). */
function targetOf(size: TypedSize, l: ListingResult): Target {
  const item = itemWords(l);
  const known = new Set(wordsOf(`${l.brand ?? ""} ${l.item_specifics?.Brand ?? ""}`));
  const title = new Set(wordsOf(`${l.title ?? ""} ${l.item_type ?? ""}`));
  let letter: Letter | "" = "";
  const rest: string[] = [];
  for (const w of size.words) {
    if (DIMENSION[w]) letter = DIMENSION[w];
    else if (!known.has(w)) rest.push(w);
  }
  if (!rest.length) return { part: [], letter };
  const parts = [...new Set(rest.filter((w) => PART.test(w)))];
  const item1 = rest.includes(itemNoun(l));
  // "scratch 1 cm", "fits a 7 in wrist": a word that is neither a part nor
  // in the title says something else.
  if (rest.some((w) => !PART.test(w) && !item.includes(w) && !title.has(w))) return { part: null, letter };
  if (item1) return { part: parts.length > 1 ? parts.filter((p) => p !== itemNoun(l)) : [], letter };
  return parts.length ? { part: parts, letter } : { part: null, letter };
}

interface Change {
  old?: Side;
  now: Side;
  part: string[];
  letter: Letter | "";
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const SMALL_PART = /^(?:stone|pearl|bead|crystal|chain|cord|clasp|bail|extender|strap|handle|drop|heel|shaft|platform|sleeve)$/;

/** The place of a side in a line: by its letter, or by her order in jewellery. */
function placeOf(line: Line, letter: Letter | "", jewelry: boolean): number {
  if (!letter) return -1;
  if (line.sides.length > 1 && line.sides.some((s) => s.letter)) return line.sides.findIndex((s) => s.letter === letter);
  if (line.sides.length === 1) return line.letter === letter ? 0 : -1;
  if (!jewelry) return -1;
  const at = "HWD".indexOf(letter);
  return at < line.sides.length ? at : -1;
}

interface Put {
  lines: Line[];
  added: { label: string; sides: Side[] }[];
  changes: Change[];
}

function putOne(size: TypedSize, l: ListingResult, state: Put, mayAdd: boolean): boolean {
  const jewelry = isJewelry(l);
  const noun = itemNoun(l);
  const { part, letter } = targetOf(size, l);
  if (!part) return false;
  const sides = size.sides.map(sideOf);
  const whole = part.length === 0;
  const about = whole ? itemWords(l).filter((w) => PART.test(w)) : part;
  const ofItem = (x: Line) =>
    whole
      ? !x.part.some((p) => SMALL_PART.test(p) && !about.includes(p)) || !x.part.length
      : sameSet(x.part, part) || (part.length === 1 && x.part.includes(part[0]) && !x.part.some((p) => SMALL_PART.test(p) && p !== part[0]));
  let lines = state.lines.filter(ofItem);
  // A necklace's chain is its length, when no line is named for the chain.
  if (!lines.length && /^(?:chain|necklace)$/.test(part.join(" ")) && /^(?:necklace|chain)$/.test(noun))
    lines = state.lines.filter((x) => !x.part.length && x.letter === "L");
  // A pendant's or an earring's length is its height (12 Nov 2026).
  const tallIsLong = jewelry && ONE_PIECE.test(whole ? noun : part[0]);
  const say = (old: Side | undefined, now: Side, as: Letter | "" = now.letter) =>
    state.changes.push({ old, now, part: about, letter: as });
  const letterAt = (i: number, n: number): Letter | "" => (jewelry && n > 1 ? (["H", "W", "D"] as const)[i] : "");

  if (sides.length > 1) {
    const lettered = sides.every((s) => s.letter);
    let many = lines.filter((x) => x.sides.length > 1);
    // Two such lines: the one named for the item itself.
    if (many.length > 1) many = many.filter((x) => x.part.includes(noun) || WHOLE_LABEL.test(x.label));
    if (many.length > 1) return false;
    if (many.length === 1) {
      const line = many[0];
      const places = lettered ? sides.map((s) => placeOf(line, s.letter, jewelry)) : [];
      if (lettered && sides.length < line.sides.length && places.every((p) => p >= 0)) {
        sides.forEach((s, i) => {
          say(line.sides[places[i]], s);
          line.sides[places[i]] = s;
        });
        return true;
      }
      if (sides.length < line.sides.length) return false;
      // Close to the old numbers in the same order: the letters still hold.
      const near = sides.length === line.sides.length && sides.every((s, i) => Math.abs(Number(s.inch) - Number(line.sides[i].inch)) <= 0.25 * Number(line.sides[i].inch));
      if (!lettered && near) sides.forEach((s, i) => (s.letter ||= line.sides[i].letter));
      sides.forEach((s, i) => {
        const p = lettered ? placeOf(line, s.letter, jewelry) : i;
        say(line.sides[p], s, s.letter || letterAt(i, sides.length));
      });
      line.sides = sides;
      return true;
    }
    // Each side on a line of its own ("Height: …", "Width: …").
    if (lettered || jewelry) {
      // Without letters jewellery is height x width x depth (29 Nov 2026).
      const as = sides.map((s, i) => s.letter || (["H", "W", "D"] as const)[i]);
      const own = as.map((a) => lines.filter((x) => x.sides.length === 1 && (x.letter === a || (tallIsLong && a === "H" && x.letter === "L"))));
      if (own.every((x) => x.length === 1)) {
        sides.forEach((s, i) => {
          say(own[i][0].sides[0], s, as[i]);
          s.letter = "";
          own[i][0].sides = [s];
        });
        return true;
      }
    }
    // One single number for the whole piece becomes the whole size.
    const single = lines.filter((x) => x.sides.length === 1);
    const long = LONG_PIECE.test(noun);
    if (single.length === 1 && state.lines.length === 1 && !(whole && long)) {
      const line = single[0];
      say(line.sides[0], sides[0], sides[0].letter || letterAt(0, sides.length));
      sides.slice(1).forEach((s, i) => say(undefined, s, s.letter || letterAt(i + 1, sides.length)));
      line.label = labelFor(l, part, "");
      line.sides = sides;
      return true;
    }
    if (single.length || (whole && long) || !mayAdd) return false;
    state.added.push({ label: labelFor(l, part, ""), sides });
    sides.forEach((s, i) => say(undefined, s, s.letter || letterAt(i, sides.length)));
    return true;
  }

  const [s] = sides;
  const dim = s.letter || letter;
  s.letter = "";
  if (dim) {
    const singles = lines.filter((x) => x.sides.length === 1 && (x.letter === dim || (tallIsLong && /[HL]/.test(x.letter) && /[HL]/.test(dim))));
    if (singles.length > 1) return false;
    if (singles.length === 1) {
      say(singles[0].sides[0], s, dim);
      singles[0].sides = [s];
      return true;
    }
    const asked: Letter = tallIsLong && dim === "L" ? "H" : dim;
    const many = lines.filter((x) => x.sides.length > 1 && placeOf(x, asked, jewelry) >= 0);
    if (many.length > 1) return false;
    if (many.length === 1) {
      const p = placeOf(many[0], asked, jewelry);
      s.letter = many[0].sides[p].letter;
      say(many[0].sides[p], s, asked);
      many[0].sides[p] = s;
      return true;
    }
    // "Pendant: 2.25"" with no dimension named, and hers is the height.
    const bare = lines.filter((x) => x.sides.length === 1 && !x.letter);
    if (bare.length === 1 && (asked === "H" || asked === "L") && (!whole || bare[0].part.includes(noun))) {
      say(bare[0].sides[0], s, asked);
      bare[0].sides = [s];
      return true;
    }
    if (bare.length || lines.some((x) => x.sides.length > 1) || !mayAdd) return false;
    state.added.push({ label: labelFor(l, part, dim), sides: [s] });
    say(undefined, s, asked);
    return true;
  }
  const single = lines.filter((x) => x.sides.length === 1);
  if (lines.length !== single.length) return false;
  if (single.length === 1 && (!whole || state.lines.length === 1)) {
    say(single[0].sides[0], s, single[0].letter);
    single[0].sides = [s];
    return true;
  }
  if (single.length || whole || !mayAdd || state.lines.some((x) => x.letter === "L")) return false;
  state.added.push({ label: labelFor(l, part, ""), sides: [s] });
  say(undefined, s, "");
  return true;
}

const DIM_NAME: Record<Letter, string> = { H: "Height", W: "Width", D: "Depth", L: "Length" };

function labelFor(l: ListingResult, part: string[], letter: Letter | ""): string {
  const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (part.length) return up([...part, ...(letter ? [DIM_NAME[letter].toLowerCase()] : [])].join(" "));
  if (letter) return DIM_NAME[letter];
  if (!isJewelry(l)) return "Measurements";
  return isRing(l) ? "Ring top" : up(itemNoun(l) || "measurements");
}

// ── Writing it in ────────────────────────────────────────────────────────────

const QUOTES_THE_PIECE = /^\s*(?:hallmarks?|marks?|markings?|stamps?|labels?|tags?|etsy tags?|size|ring size|condition)\s*:/i;
const HASHTAGS = /^\s*(?:#[\p{L}\p{N}_]+[\s,]*)+$/u;
const isTagList = (s: string) => s.split(",").length >= 5 && s.split(",").every((x) => x.trim().length <= 25);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The old number, wherever a sentence or the title still says it, becomes hers. */
function swapOld(text: string, changes: Change[], title = false): string {
  const said = new Map<string, string | null>();
  const note = (was: string, now: string) => said.set(was, said.has(was) && said.get(was) !== now ? null : now);
  for (const c of changes) {
    if (!c.old || SMALL_PART.test(c.part[0] ?? "")) continue;
    note(`in${Number(c.old.inch)}`, c.now.inch);
    note(`${c.old.unit}${Number(c.old.metric)}`, c.old.unit === c.now.unit ? c.now.metric : "");
  }
  const other = /\b(?:stones?|pearls?|beads?|crystals?|chain|cord|clasp|bail|extender|strap|handle|drop|heel|shaft|platform|sleeves?|wrist)\b/i;
  const near = (at: number, len: number) =>
    other.test(text.slice(Math.max(0, at - 14), at).split(/[,.;\d]/).pop()!) ||
    other.test(text.slice(at + len, at + len + 22).split(/[,.;\d]/)[0]);
  let t = text;
  if (title) {
    // "3.75x8" in a title: both sides, no unit.
    const pair = changes.filter((c) => c.old).slice(0, 3);
    if (pair.length > 1) {
      const old = new RegExp(`(?<![\\d.])${pair.map((c) => esc(c.old!.inch)).join("\\s?x\\s?")}(?![\\d.])`, "i");
      t = t.replace(old, pair.map((c) => c.now.inch).join("x"));
    }
  }
  return t.replace(/(?<![\d.\p{L}])(\d+(?:\.\d+)?)(\s*-?\s*)("|inch(?:es)?\b|in\b(?!\s+(?:a|the|an|\d))|cm\b|mm\b)/giu, (m, n: string, gap: string, u: string, at: number) => {
    const now = said.get(`${unitOf(u) || "in"}${Number(n)}`);
    return now && !(!title && near(at, m.length)) ? `${now}${gap}${u}` : m;
  });
}

function writeLines(description: string, before: Line[], state: Put, l: ListingResult): string {
  const jewelry = isJewelry(l);
  const rows = description.split("\n");
  state.lines.forEach((x, i) => {
    const was = before[i];
    // The same inches typed again: the centimetres already there stay.
    x.sides = x.sides.map((s, k) => {
      const o = was.sides[k];
      return o && s.counted && Number(o.inch) === Number(s.inch) ? { ...o, letter: s.letter } : s;
    });
    const text = (y: Line) => `${y.label}|${valueText(y.sides, jewelry)}|${y.sides.map((s) => s.letter).join("")}`;
    if (text(was) === text(x)) return;
    rows[x.at] = `${x.label}: Approximately ${valueText(x.sides, jewelry)}${x.tail}`;
  });
  const lines = new Set(state.lines.map((x) => x.at));
  const first = rows.findIndex((x) => x.trim());
  for (let i = 0; i < rows.length; i++) {
    if (i === first || lines.has(i) || QUOTES_THE_PIECE.test(rows[i]) || HASHTAGS.test(rows[i]) || isTagList(rows[i])) continue;
    rows[i] = swapOld(rows[i], state.changes);
  }
  if (state.added.length) {
    const news = state.added.map((a) => `${a.label}: Approximately ${valueText(a.sides, jewelry)}`);
    const last = Math.max(-1, ...lines);
    if (last >= 0) rows.splice(last + 1, 0, ...news);
    else {
      // Her order: Condition, then the measurements.
      let at = rows.findIndex((x) => /^\s*condition\s*:/i.test(x));
      if (at < 0) at = rows.findIndex((x) => /^\s*brand\s*:/i.test(x));
      if (at < 0) at = first;
      while (at + 1 < rows.length && rows[at + 1].trim()) at++;
      rows.splice(at + 1, 0, "", ...news);
    }
  }
  return rows.join("\n");
}

/** Inches as eBay's field takes them: from its own list when it has one; null when nothing fits. */
export function inchesForField(n: number, values: string[]): string | null {
  const plainValue = `${n < 1 ? Math.round(n * 100) / 100 : Math.round(n * 4) / 4} in`;
  const listed = values
    .map((v) => ({ v, n: Number(v.match(/^\s*(\d+(?:\.\d+)?)\s*in\b/i)?.[1]) }))
    .filter((x) => Number.isFinite(x.n));
  if (!listed.length) return values.length ? null : plainValue;
  const best = listed.reduce((a, b) => (Math.abs(b.n - n) <= Math.abs(a.n - n) ? b : a));
  return Math.abs(best.n - n) > 1 ? null : best.v;
}

/** An eBay field that holds one measurement of the item. */
export function isSizeField(name: string): boolean {
  return /\b(?:height|width|depth|length|thickness|diameter|drop|inseam|rise)\b/i.test(name) && !/\bstones?\b|\bsize\b|\bsleeve length\b|\bdress length\b/i.test(name);
}

const fieldInches = (value: string | undefined): number | null => {
  const s = typedSizes(value);
  return s.length === 1 && s[0].sides.length === 1 ? inchesOf(s[0].sides[0]) : null;
};

function fieldsFor(l: ListingResult, changes: Change[], meta: FieldMeta[]): Record<string, string> {
  const before = l.item_specifics ?? {};
  const out: Record<string, string> = {};
  const jewelry = isJewelry(l);
  const names = new Set([...Object.keys(before), ...meta.map((m) => m.name)]);
  for (const name of names) {
    if (!isSizeField(name)) continue;
    const f = named(name);
    const values = meta.find((m) => m.name === name)?.values ?? [];
    const has = String(before[name] ?? "").trim();
    const old = fieldInches(has);
    // A word or a range ("Mid (8.5-10.5 in)") is hers to choose.
    if (has && old === null) continue;
    const fits = changes.filter((c) => {
      const ofPart = f.part.length ? f.part.every((p) => c.part.includes(p)) : !c.part.some((p) => SMALL_PART.test(p));
      const letter = f.letter === "L" && jewelry && ONE_PIECE.test(itemNoun(l)) ? "H" : f.letter;
      if (ofPart && letter && (c.letter === letter || c.letter === f.letter)) return true;
      if (ofPart && !letter && f.part.length && !c.letter) return true;
      return old !== null && !c.letter && Boolean(c.old) && Math.abs(Number(c.old!.inch) - old) < 0.02 && !(f.part.length && !ofPart);
    });
    if (fits.length !== 1) continue;
    const value = inchesForField(Number(fits[0].now.inch), values);
    if (value && value !== has) out[name] = value;
  }
  return out;
}

// ── A statement piece is decided by its size (15 Nov 2026) ───────────────────

function isBig(l: ListingResult, get: (letter: Letter) => number | undefined, all: number[]): boolean | null {
  const kind = `${l.item_type ?? ""}`.toLowerCase();
  const high = get("H") ?? get("L");
  if (/earring/.test(kind)) {
    const wide = get("W");
    return high === undefined || wide === undefined ? null : high >= 2 && wide >= 0.5;
  }
  if (/bracelet|bangle|cuff/.test(kind)) return get("W") === undefined ? null : get("W")! >= 1;
  if (isRing(l)) return all.length ? Math.max(...all) >= 1 : null;
  if (/pendant|charm|locket|medallion|cross|necklace/.test(kind)) return high === undefined ? null : high >= 1.5;
  return null;
}

/** Her size crosses the line between big and small: she is asked again, never decided for. */
function statementNow(l: ListingResult, changes: Change[], said: string): StatementInfo | undefined {
  const s = l.statement;
  if (!s || (s.answer !== "yes" && s.answer !== "no") || /^the seller$/i.test(s.measure)) return undefined;
  const of = changes.filter((c) => !c.part.some((p) => SMALL_PART.test(p)));
  const side = (which: "old" | "now") => (letter: Letter) => {
    const c = of.find((x) => x.letter === letter);
    return c?.[which] ? Number(c[which]!.inch) : undefined;
  };
  const was = isBig(l, side("old"), of.flatMap((c) => (c.old ? [Number(c.old.inch)] : [])));
  const now = isBig(l, side("now"), of.map((c) => Number(c.now.inch)));
  if (was === null || now === null || was === now) return undefined;
  if ((s.answer === "yes") === now) return undefined;
  return { answer: "unsure", measure: `${NEW_SIZE} ${said}`.slice(0, 300) };
}
/** Opens the statement's `measure` when her new size is why she is asked. */
export const NEW_SIZE = "the seller's new size:";

export interface SizesPut {
  patch: Partial<ListingResult>;
  /** Her sizes that now stand in the description. */
  put: TypedSize[];
  /** Her sizes that were left out: not clear what they measure. */
  unclear: TypedSize[];
}

function finish(l: ListingResult, before: Line[], state: Put, sizes: TypedSize[], meta: FieldMeta[], fields: boolean): Partial<ListingResult> {
  const patch: Partial<ListingResult> = {};
  const title = swapOld(l.title ?? "", state.changes, true);
  let description = writeLines(l.description ?? "", before, state, l);
  if (title !== l.title) {
    patch.title = title;
    const rows = description.split("\n");
    const first = rows.findIndex((x) => x.trim());
    if (first >= 0 && rows[first].trim() === String(l.title ?? "").trim()) rows[first] = title;
    description = rows.join("\n");
  }
  if (description !== l.description) patch.description = description;
  if (fields) {
    const next = fieldsFor(l, state.changes, meta);
    if (Object.keys(next).length) {
      patch.item_specifics = { ...(l.item_specifics ?? {}), ...next };
      if (l.evidence) {
        patch.evidence = { ...l.evidence };
        for (const k of Object.keys(next)) delete patch.evidence[k];
      }
    }
  }
  const statement = statementNow(l, state.changes, sayFor(sizes));
  if (statement) patch.statement = statement;
  return patch;
}

const copyOf = (x: Line): Line => ({ ...x, sides: x.sides.map((s) => ({ ...s })) });

/** Her sizes into the description, the title and the eBay size fields. */
export function putSizes(l: ListingResult, sizes: TypedSize[], meta: FieldMeta[] = []): SizesPut {
  const put: TypedSize[] = [];
  const unclear: TypedSize[] = [];
  if (!sizes.length || !(l.description ?? "").trim()) return { patch: {}, put, unclear: [...sizes] };
  const before = readLines(l.description);
  const state: Put = { lines: before.map(copyOf), added: [], changes: [] };
  for (const s of sizes) (putOne(s, l, state, true) ? put : unclear).push(s);
  return { patch: put.length ? finish(l, before, state, put, meta, true) : {}, put, unclear };
}

/** Do these sizes already stand in the description as she typed them? */
export function sizesStand(l: ListingResult, sizes: TypedSize[]): boolean {
  const r = putSizes(l, sizes);
  return r.put.length > 0 && !r.unclear.length && r.patch.description === undefined;
}

/**
 * A size she typed in an eBay field ("Item Width": "4 cm"): the same side in
 * the description becomes hers. Only a side the description already has.
 */
export function putFieldSize(l: ListingResult, field: string, was: string, now: string): Partial<ListingResult> | null {
  if (!isSizeField(field)) return null;
  const typed = typedSizes(now);
  if (typed.length !== 1 || typed[0].sides.length !== 1 || typed[0].words.length) return null;
  const f = named(field);
  const before = readLines(l.description ?? "");
  const state: Put = { lines: before.map(copyOf), added: [], changes: [] };
  const old = fieldInches(was);
  const side = sideOf(typed[0].sides[0]);
  const jewelry = isJewelry(l);
  // The one place that says the field's old number is this very side.
  const at = state.lines.flatMap((line) =>
    line.sides.flatMap((s, i) => {
      if (old === null || Math.abs(Number(s.inch) - old) >= 0.02) return [];
      if (f.part.length && line.part.length && !f.part.every((p) => line.part.includes(p))) return [];
      if (!f.part.length && line.part.some((p) => SMALL_PART.test(p))) return [];
      const is = s.letter || (line.sides.length === 1 ? line.letter : jewelry ? ("HWD"[i] as Letter) : "");
      if (f.letter && is && f.letter !== is && !(f.letter === "L" && is === "H")) return [];
      return [{ line, i, is }];
    }),
  );
  if (at.length === 1) {
    const { line, i, is } = at[0];
    side.letter = line.sides[i].letter;
    state.changes.push({ old: line.sides[i], now: side, part: line.part, letter: is });
    line.sides[i] = side;
  } else {
    const size: TypedSize = { sides: [{ ...typed[0].sides[0], letter: f.letter }], words: f.part };
    if (!putOne(size, l, state, false)) return null;
  }
  const patch = finish(l, before, state, typed, [], false);
  return Object.keys(patch).length ? patch : null;
}

// ── Typing on a finished draft ───────────────────────────────────────────────

type Texts = Pick<ListingResult, "title" | "description" | "item_specifics" | "statement" | "evidence">;

/**
 * One go at the Notes box or a size field. Her size is always put into the
 * texts as they were before she began, so a half-typed number leaves no trace.
 */
export interface SizeEdit {
  before: Texts;
  after?: Texts;
  /** The eBay field's value before she began. */
  was: string;
  /** She typed since the last go. */
  typing: boolean;
}

const textsOf = (l: ListingResult): Texts => ({
  title: l.title,
  description: l.description,
  item_specifics: l.item_specifics,
  statement: l.statement,
  evidence: l.evidence,
});
const sameWords = (a: Texts, b: Texts) => a.title === b.title && a.description === b.description;
const sameTexts = (a: Texts, b: Texts) =>
  sameWords(a, b) && JSON.stringify(a.item_specifics ?? {}) === JSON.stringify(b.item_specifics ?? {});

/** She types in Notes or in a size field; `l` is the listing just before this keystroke. */
export function typingSize(edit: SizeEdit | null, l: ListingResult, was = ""): SizeEdit {
  if (edit?.typing) return edit;
  if (edit?.after && sameTexts(edit.after, textsOf(l))) return { ...edit, typing: true };
  return { before: textsOf(l), was, typing: true };
}

/** What she reads under Notes; "" when there is nothing to say. */
function sayPut(r: SizesPut): string {
  if (r.put.length) return `Size in the description is now yours: ${sayFor(r.put)}. Free.`;
  // A scratch or a wrist is no size of the item: nothing to report.
  const mine = r.unclear.filter((s) => s.words.every((w) => PART.test(w) || DIMENSION[w]));
  return mine.length
    ? `${sayFor(mine)}: not clear which measurement this is, so nothing was changed. Say it with a word: "height 5.5 cm".`
    : "";
}

/** She stopped typing in Notes: a new size in them goes into the listing. */
export function notesTyped(
  edit: SizeEdit | null,
  l: ListingResult,
  notes: string | undefined,
  meta: FieldMeta[] = [],
): { edit: SizeEdit | null; patch: Partial<ListingResult> | null; say: string } {
  if (!edit?.typing) return { edit, patch: null, say: "" };
  const still = { ...edit, typing: false };
  const sizes = typedSizes(notes);
  const key = sizesKey(sizes);
  // The sizes already put in: what she changed in the text since stays.
  if (!sizes.length || key === l.notes_sizes) return { edit: still, patch: null, say: "" };
  const now = textsOf(l);
  const untouched = sameTexts(edit.after ?? edit.before, now);
  const before = untouched ? edit.before : now;
  const r = putSizes({ ...l, ...before }, sizes, meta);
  if (!r.put.length) return { edit: still, patch: null, say: sayPut(r) };
  const after: Texts = { ...before, ...r.patch };
  return { edit: { before, after, was: "", typing: false }, patch: { ...after, notes_sizes: key }, say: sayPut(r) };
}

/** She stopped typing in an eBay size field: the same side in the description follows. */
export function fieldTyped(
  edit: SizeEdit | null,
  l: ListingResult,
  field: string,
): { edit: SizeEdit | null; patch: Partial<ListingResult> | null } {
  if (!edit?.typing) return { edit, patch: null };
  const now = textsOf(l);
  const untouched = sameWords(edit.after ?? edit.before, now);
  const before = untouched ? edit.before : now;
  const base = { ...l, title: before.title, description: before.description, statement: before.statement };
  const patch = putFieldSize(base, field, edit.was, l.item_specifics?.[field] ?? "");
  if (!patch) return { edit: { ...edit, typing: false }, patch: null };
  const texts = { title: base.title, description: base.description, statement: base.statement, ...patch };
  const after: Texts = { ...now, ...texts };
  return { edit: { before, after, was: edit.was, typing: false }, patch: sameWords(after, now) ? null : texts };
}
