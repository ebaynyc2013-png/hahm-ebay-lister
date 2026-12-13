// Named style aesthetics, each with the things you can actually SEE that
// identify it.
//
// Buyers browse by aesthetic — "bohemian blue dress", "office siren blazer" —
// and a listing that never says the word is invisible to them. The seller
// follows Vendoo's cores-and-aesthetics guide for this, and what matters here
// is not the name on its own but the cues beside it: a model that is told
// Cottagecore means florals, puff sleeves, gingham and lace can recognise one
// in a photograph, where a bare list of 70 fashionable words would only invite
// guessing.
//
// The cues are compressed from that guide. Names it listed without saying what
// they look like are kept separately below, because a name with no cues is
// nothing to recognise.

export interface Aesthetic {
  name: string;
  /** Other names buyers search under ("Light Academia" for Academia). */
  aliases?: string[];
  /** What a photograph has to show for this to be the honest answer. */
  cues: string;
}

export const AESTHETICS: Aesthetic[] = [
  { name: "Academia", aliases: ["Light Academia"], cues: "plaid skirts, trench coats, cable knits, loafers, pleated trousers, tweed blazers, light neutrals; gold-tone accessories" },
  { name: "Dark Academia", cues: "tweed, wool coats, pleated skirts, oxford shirts, leather satchels; brown, charcoal, olive, burgundy" },
  // The seller's wish, 16 Nov 2026 (list item 29).
  { name: "Victorian", cues: "high lace collars, ruffles and jabots, puff or leg-of-mutton sleeves, corset-style bodices, velvet, brocade, dark florals; cameos, lockets, filigree, jet, garnets and seed pearls; home: ornate carved frames, gilded mirrors, damask" },
  { name: "Athleisure", cues: "leggings, biker shorts, matching sets, performance jackets, athletic dresses, trainers worn as everyday wear" },
  { name: "Balletcore", cues: "wrap tops, ballet flats, soft pink and ivory, satin, lace, ribbons, tulle, fitted knitwear" },
  { name: "Barbiecore", cues: "hot pink, coordinated sets, statement accessories, bright playful prints" },
  { name: "Bikercore", cues: "leather jackets, moto boots, riding gloves, distressed denim, studs, chains, bandanas" },
  { name: "Blokecore", cues: "vintage football jerseys, track jackets, straight-leg jeans, trainers, rugby shirts, windbreakers; 1980s–90s football culture" },
  { name: "Blokette", cues: "football jerseys and track pieces softened with bows, lace and dainty details" },
  { name: "Bohemian", aliases: ["Boho"], cues: "embroidery, maxi dresses, fringe, lace, crochet, suede, earthy colours, mixed prints; layered jewellery, cord and leather necklaces, natural materials; home: rattan, bamboo, saturated eclectic colours, layered textiles" },
  { name: "Boho Chic", cues: "pared-back bohemian: neutral and earthy colours, linen, crochet, light knits, floral prints, relaxed layering; woven accessories" },
  { name: "Cabincore", cues: "buffalo plaid, chunky sweaters, flannel, hiking boots, moccasins, beanies, wool coats, quilted outerwear" },
  { name: "Cherry Girl", cues: "cherry motifs (also strawberry and citrus), heart details, bold reds and pinks, graphic knitwear, baby tees, cardigans, mini skirts" },
  { name: "Classiccore", cues: "oxford shirts, straight-leg denim, loafers, knit sweaters, trench coats, polos" },
  { name: "Coconut Girl", cues: "hibiscus and tropical prints, crochet and halter tops, mini skirts, shell jewellery, bucket hats, colourful swimwear; bright pink, orange, turquoise, lime" },
  { name: "Cosplay", cues: "character pieces, anime and superhero apparel, capes, wigs, fantasy accessories, school-uniform styling" },
  { name: "Corpcore", cues: "blazers, tailored trousers, pencil skirts, button-downs, structured handbags, neutral palette; business casual, wear to work" },
  { name: "Corporate Siren", cues: "Corpcore sharpened: fitted pencil skirts, tailored blazers, pointed heels" },
  { name: "Cottagecore", cues: "florals, puff sleeves, gingham, lace, embroidery, flowing dresses; home: vintage decor, soft colours, botanical patterns" },
  { name: "Coquette", cues: "bows, ribbons, lace, corsets, satin, pearls and pearl jewellery, camisoles, stockings, soft pinks, ivory, floral prints" },
  { name: "Dark Coquette", cues: "coquette in richer colours: velvet, black lace, gothic touches" },
  { name: "Cowgirl", cues: "western with feminine styling: cowboy boots, denim, fringe, suede, turquoise jewellery, western belts, snap shirts, embroidery" },
  { name: "Cozycore", cues: "sherpa pullovers, oversized sweatshirts, knits, fleece, lounge sets, slippers, soft neutrals" },
  { name: "Cute Goth", aliases: ["Pastel Goth", "Soft Goth"], cues: "black with pink and purple, plaid skirts, platforms, fishnets, crosses, skulls, bows, chains, kawaii accessories" },
  { name: "Fairycore", cues: "flowing dresses, sheer fabrics, ribbons, butterflies, puff sleeves, delicate accessories" },
  { name: "Castlecore", cues: "medieval and Renaissance shapes, flowing dresses, corsets, sheer fabrics, lacing, puff sleeves" },
  { name: "Festival", cues: "crochet, fringe, sequins, metallics, fishnets, cowboy boots, oversized sunglasses, statement accessories" },
  { name: "Cybercore", aliases: ["Futuristic"], cues: "chrome, holographic fabrics, metallics, reflective materials, geometric cuts, iridescent accessories" },
  { name: "Gorpcore", aliases: ["Granola Girl"], cues: "fleece, puffers, cargo trousers, hiking boots, technical shells, utility vests, backpacks, earthy colours" },
  { name: "Goth", cues: "black, lace, velvet, leather, corsets, platform boots, chains, crosses, studs; Victorian and punk influence" },
  { name: "Mall Goth", cues: "Y2K goth: chains, band tees, wide Tripp-style trousers, fishnets, platforms" },
  { name: "Gothic Lolita", cues: "lace, corsets, full skirts, bows, Victorian shapes" },
  { name: "Witchcore", cues: "flowing black dresses, celestial motifs, herbs, crystals, natural earthy textures" },
  { name: "Whimsigoth", aliases: ["Whimsy Goth"], cues: "celestial and bohemian: jewel tones, moons and stars, velvet, layered flowing shapes" },
  { name: "Grandmacore", cues: "chunky and oversized knits, crochet, florals, quilted jackets, long skirts, cardigans, aprons, vintage accessories; home: crochet, doilies, floral and botanical patterns, soft colours" },
  { name: "Grandpacore", aliases: ["Eclectic Grandpa"], cues: "cardigans, sweater vests, tweed blazers, pleated trousers, loafers with white socks, corduroy, argyle, suspenders" },
  { name: "Heritage", cues: "waxed jackets, chore coats, heavy flannel, wool sweaters, leather boots, corduroy, field jackets" },
  { name: "Indie Vanguard", aliases: ["Indie Sleaze"], cues: "band tees, faux fur, trench coats, distressed denim, combat boots, leather jackets, layered accessories, thrifted statement pieces" },
  { name: "Kawaii", cues: "pastels, bows, ruffles, cartoon graphics, pleated skirts, platforms, plush accessories" },
  { name: "Kidcore", cues: "primary and rainbow colours, overalls, striped shirts, glitter, butterflies, smiley faces, colourful sneakers" },
  { name: "Lagenlook", cues: "layered look: several loose, relaxed layers worn together (tunics over skirts or trousers), boho-chic and New Romantic influence" },
  { name: "Maximalist", aliases: ["Dopamine"], cues: "vibrant prints, mixed and clashing patterns, oversized jewellery, sequins, feathers, embellished pieces; home: saturated colours, layered textures, fringed trims, oversized art and statement vases" },
  { name: "Mermaidcore", cues: "iridescent fabrics, sequins, pearls, shells; seafoam, aqua, lavender; slip dresses" },
  { name: "Minimalist", cues: "monochrome, tailored trousers, structured blazers, crisp button-downs, neutral palette, understated accessories, thin simple jewellery with no pave, halo or cluster of stones; home: clean lines, simple shapes, neutral and white palette, marble" },
  { name: "Mob Wife", cues: "faux fur, animal print, leather, bodycon dresses, bold and chunky gold-tone jewellery, statement handbags, stiletto boots" },
  { name: "Nautical", cues: "Breton and bold stripes, navy and white, polka dots, striped tops and blazers, white jeans, anchor motifs, anchor-chain and rope details, ocean-inspired jewellery" },
  { name: "Normcore", cues: "straight-leg jeans, plain tees, crewnecks, hoodies, fleece, trainers, baseball caps, chinos" },
  { name: "Office Siren", cues: "late-90s and early-2000s corporate: pencil skirts, tailored blazers, slim cardigans, pointed heels, pinstripes, rectangular glasses, leather handbags; black, grey, chocolate, burgundy" },
  { name: "Old Money", cues: "cashmere, polos, pleated trousers, loafers, tennis skirts, silk scarves, pearl jewellery, structured handbags; classic engraved silver and silver-tone cases (cigarette, card) and similar heirloom accessories" },
  { name: "Phoebe Buffay Style", aliases: ["Phoebe Buffay"], cues: "90s revival: maxi skirts, crochet, fringe, embroidered vests, velvet, patchwork, chunky jewellery, long necklaces and pendants" },
  { name: "Prairiecore", cues: "modest body-covering dresses, frills and ruffles, laced-up bib fronts, sheer gingham, florals, creamy lace; charm necklaces and trinkets" },
  { name: "Preppy", cues: "polos, oxford button-downs, cable knits, pleated skirts, chinos, boat shoes, pearls, plaid; navy, white, khaki, green, burgundy" },
  { name: "Punkcore", cues: "leather, moto jackets, tartan, distressed denim, fishnets, combat boots, safety pins, studs, spikes, chains, patches, ripped tees, mostly black" },
  { name: "Quiet Luxury", aliases: ["Minimalist Renaissance"], cues: "linen, cashmere, silk, fine wool, trench coats, loafers, neutral palette, no visible logos" },
  { name: "Rainbowcore", cues: "ONLY when the item reflects pride: rainbow stripes, pride apparel, graphic tees, colourful accessories, sequins" },
  { name: "Ranch", aliases: ["Ranchcore"], cues: "refined western: denim blues and indigo, cognac-to-espresso leather, prairie florals, Americana plaids and checks, hammered hardware, aged brass" },
  { name: "Retro Glam", cues: "Old Hollywood polish: tweed skirt suits, pearls, bows, houndstooth, pumps, silk scarves, structured handbags; vintage compacts and cigarette cases" },
  { name: "Rocker", cues: "band tees, leather jackets, distressed denim, skulls, roses, studs, chains, combat boots, vintage concert merch" },
  { name: "Glam Rock", cues: "metallics, embellishments, platform boots" },
  { name: "Punk Rock", cues: "leather, tartan, studs, visibly DIY styling" },
  { name: "Rockabilly", cues: "1950s pin-up silhouettes, cuffed denim, vintage dresses" },
  { name: "Goth Rock", cues: "black, lace, leather, dramatic accessories" },
  { name: "Skater", cues: "oversized graphic tees, hoodies, baggy jeans, cargo and carpenter trousers, skate shoes, beanies, snapbacks, flannels" },
  { name: "Slow Fashion", cues: "natural fibres, classic silhouettes, visible craftsmanship and durability" },
  { name: "Southwestern", cues: "earth tones, turquoise accents, concho belts, embroidered denim, suede, fringe, geometric prints, cowboy boots" },
  { name: "Sportswear", cues: "jerseys, hoodies, track jackets, windbreakers, quarter-zips, team and collegiate merchandise" },
  { name: "Steampunk", cues: "corsets, waistcoats, lace-up boots, brass hardware, goggles, pocket watches, gears" },
  { name: "Streetwear", cues: "oversized hoodies, varsity jackets, graphic tees, trainers, cargo trousers, joggers, caps" },
  { name: "Techwear", cues: "waterproof shells, cargo trousers, utility vests and belts, harnesses, reflective details, modular pockets; black, charcoal, olive, grey" },
  { name: "Tomato Girl", cues: "linen dresses, crochet tops, puff sleeves, headscarves, woven bags, sandals, stripes, warm neutrals with tomato red, lemon and tomato motifs" },
  { name: "Twee", cues: "Peter Pan collars, polka dots, bows, colourful cardigans, patterned tights, Mary Janes, cat-eye glasses" },
  { name: "Western", cues: "cowboy boots, denim shirts, pearl snaps, fringe, suede, bolo ties, concho belts, cowboy hats, turquoise jewellery, bootcut denim" },
  { name: "Y2K Vintage", cues: "genuine late-90s and early-2000s pieces: baby tees, velour tracksuits, baguette bags, rhinestones, butterflies, LOW-RISE jeans, cargo pants, halter tops, mesh, trucker hats. Never for high-rise or high-waisted pieces" },
  { name: "Y2K Style", aliases: ["Y2K"], cues: "the look without the age: baby tees, pleated mini skirts, micro shorts, halter tops, lace camisoles, rhinestones, LOW-RISE denim, chunky trainers, colourful sunglasses. Never for high-rise or high-waisted pieces" },
  // Named in the guide without cues; researched separately and now recognisable.
  { name: "Clean Girl", cues: "very few colours, polished but unfussy; white, black, grey, light neutrals; slicked centre-parted bun, glossy skin, gold hoops" },
  { name: "Coastal Cowgirl", cues: "western meets beach: cowboy boots and hats, denim and chambray shirts, denim shorts, floaty sundresses, florals, flannel, linen; earth tones, denim blue, bright accents; horses and shells" },
  { name: "Fishermancore", cues: "cream Aran and chunky knits, Breton boat-neck stripes, yellow raincoats, tactical vests with big pockets, waterproof boots, deck shoes, sailor caps, bucket hats; sardine and tinned-fish motifs" },
  { name: "Scandinavian Minimalism", cues: "oversized menswear-cut suits, leather trousers, straight jeans, plain tees and white shirts, cashmere knits, flowing midi skirts, blazers; linen, wool, cashmere, suede; monochrome with one bold accessory; baggy silhouette, flat shoes" },
  { name: "Cyberpunk", cues: "futuristic gothic: trench coats, boots, shiny black surfaces" },
  { name: "Harajuku", cues: "Japanese street maximalism: graphic tops, wide trousers, mesh layered over basics, faux fur, puffer or leather statement jackets, accessories piled on; any palette from pastel to neon to black, patterns mixed (substyles: Decora, Fairy Kei, Gyaru, Visual Kei)" },
  { name: "Grunge", cues: "loose androgynous silhouette, worn denim, plaid flannel, distressed raw edges, knit beanie, heavy combat boots" },
  { name: "Emo", cues: "black with bright accents, band tees, skinny low-rise jeans, oversized hoodies, striped arm warmers and tights, Converse or Vans, studded and checked belts, rubber bracelets" },
  { name: "Scene", cues: "black with neon, bright printed skinny jeans, band tees, white and studded belts, tutus, arm warmers, fingerless gloves, high-top Converse; stripes, plaid, checkerboard, skulls, hearts, cartoon characters" },
  // Home and decor styles — for vases, mirrors, cases, frames, tableware and
  // other things for the home, which the fashion guide does not cover.
  { name: "Mid-Century Modern", cues: "home and objects: clean lines, tapered legs, curved corners, warm wood, plain functional forms with little ornament, graphic prints" },
  { name: "Art Deco", cues: "geometric shapes, symmetry, pointed edges, metallics, metal and glass, silver pieces, rich glamorous colours; jewellery and objects with stepped or fan geometry" },
  { name: "Hollywood Regency", cues: "home: glamorous, bold contrasting colours, flamboyant patterns, gilt and mirrored pieces; art deco meets mid-century" },
  { name: "Farmhouse", cues: "home: white-painted wood, slubby linen, handmade ceramic jugs, vases and bowls, warm wood, sage green and neutrals, mixed metals" },
  { name: "Shabby Chic", cues: "home: painted or distressed vintage pieces, soft feminine tones, florals, rustic and cosy" },
  { name: "Coastal", cues: "home: neutrals with blue, light fabrics, driftwood and wood accents, sea-inspired motifs (shells, waves)" },
  { name: "Rustic", cues: "home: rugged finishes, reclaimed wood, exposed brick, earthy ochre, rust, cream and stone tones" },
  { name: "Industrial", cues: "home: metalwork, concrete, exposed brick, Edison bulbs, mixed metal and wood, cool grey and taupe" },
];

/**
 * Named in the guide with no description of how they look. Kept apart on
 * purpose: a name with no cues is nothing to recognise, and offering one would
 * be inviting a guess. They are here so the word is not treated as unknown if
 * the seller writes it on her note herself.
 */
export const AESTHETICS_WITHOUT_CUES = [
  // Campcore alone is left here. Nine of the guide's undescribed names were
  // researched and moved up into the catalogue above; for this one no source
  // describing it could be found, and a name with no cues is nothing to
  // recognise.
  //
  // Y3K was dropped rather than researched: the seller judges it a slip for
  // Y2K, which the catalogue already covers twice — once for genuine
  // period pieces and once for the look without the age.
  "Campcore",
];

/**
 * Words that must never reach a TITLE, though they are fine as item specifics.
 *
 * Barbie is a trademark: a listing that uses it on something not actually
 * Barbie-branded gets taken down. Gypsy is a slur, and listings carrying it
 * are removed — eBay nonetheless offers it as a dress Style value, which is
 * exactly why this list is separate from eBay's own vocabulary rather than
 * derived from it.
 */
export const NOT_IN_TITLE = ["Barbie", "Gypsy"];

export function isAllowedInTitle(word: string): boolean {
  const w = word.trim().toLowerCase();
  return !NOT_IN_TITLE.some((banned) => w === banned.toLowerCase());
}

/** Strip any banned word from a finished title, leaving spacing tidy. */
export function stripBannedTitleWords(title: string): string {
  let out = title;
  for (const banned of NOT_IN_TITLE)
    out = out.replace(new RegExp(`\\b${banned}\\b`, "gi"), " ");
  return out.replace(/\s{2,}/g, " ").trim();
}

/** The catalogue as prompt lines: one aesthetic per line, name then cues. */
export function aestheticsPromptBlock(): string {
  return AESTHETICS.map((a) => {
    const set = setWordsOf(a.name);
    return `- ${a.name}${a.aliases?.length ? ` (also: ${a.aliases.join(", ")})` : ""}: ${a.cues}${
      set.length ? `. Its set: ${set.map((w) => `#${w}`).join(" ")}` : ""
    }`;
  }).join("\n");
}

/** "Mob Wife" → "mobwife": the form a hashtag takes. */
export const hashtagForm = (s: string) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

// Every name and alias in hashtag form, to its catalogue name.
const AESTHETIC_BY_FORM = new Map<string, string>(
  AESTHETICS.flatMap((a) => [a.name, ...(a.aliases ?? [])].map((n) => [hashtagForm(n), a.name] as [string, string])),
);

/**
 * The catalogue aesthetic this hashtag or name is, or "". Exactly a name or
 * an alias: "#mobwife", "#boho", "#y2k". Since 12 Dec 2026 no added word
 * ("#mobwifeaesthetic", "#bohocore") — the seller uses the form the Vendoo
 * list gives, and Barbiecore and Cottagecore keep their "core".
 */
export function aestheticOfHashtag(tag: string): string {
  return AESTHETIC_BY_FORM.get(hashtagForm(tag)) ?? "";
}

/** Is this hashtag an aesthetic from the catalogue? */
export function isAestheticHashtag(tag: string): boolean {
  return !!aestheticOfHashtag(tag);
}

/**
 * The aesthetics the model returned, each as "Name — what in the photos
 * shows it" (the seller, 12 Dec 2026: an aesthetic is used only with a
 * visible reason). Keeps the names that are in the catalogue AND have a
 * reason, in order, without the reasons — the reasons are the model's check,
 * never part of the listing.
 */
export function reasonedAesthetics(raw: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(raw) ? raw : []) {
    const m = String(r ?? "").match(/^\s*([^—–:]+?)\s*(?:[—–:]|\s-\s)\s*(.*\S.*)$/);
    if (!m) continue;
    const name = m[1].trim();
    const reason = m[2].replace(/[^a-z0-9]/gi, "");
    const which = aestheticOfHashtag(name);
    if (!which || reason.length < 3 || seen.has(which)) continue;
    seen.add(which);
    out.push(name);
  }
  return out;
}

/**
 * The hashtags Vendoo's cores-and-aesthetics guide gives with each aesthetic,
 * as the guide lists them (blog.vendoo.co, read 12 Dec 2026). The seller's
 * rule of 12 Dec 2026: when an item has no detail left for its 5th hashtag,
 * the 5th is a word from the set of an aesthetic already used ("dollcore"
 * for Barbiecore, "dollette" for Coquette) — never a filler word. Brands,
 * people, trademarks and plain filler words are taken out below.
 */
const VENDOO_HASHTAGS: Record<string, string> = {
  Academia: "academia lightacademia darkacademia preppy vintagepreppy professor wool",
  "Dark Academia": "academia darkacademia lightacademia shakespeare preppy vintagepreppy professor wool",
  Athleisure: "athleisure athletic loungewear yoga performance workout",
  Balletcore: "balletcore ballet dancer lace satin coquette",
  Barbiecore: "barbiecore barbiedoll dollcore livingdoll barbiestyle barbiegirl ellewoods hotpink bubblegum malibubarbie coconutgirl",
  Bikercore: "bikercore biker bikergirl leather moto motorcycle edgy punk",
  Blokecore: "sportswear blokecore ladcore blokette retro football soccer 1980s 1990s athletic",
  Bohemian: "bohemian bohemianstyle hippie bohofashion bohostyle maximalist",
  "Boho Chic": "boho bohochic minimalist cleangirlaesthetic crunchy hippie lagenlook earthy neutral",
  Cabincore: "cabincore cabin campcore lumberjack utility cozy rustic nature outdoors fishermancore",
  Classiccore: "classiccore classic basic preppy retro normcore",
  Cowgirl: "cowgirl western cowboy country bohowestern rodeo",
  "Coconut Girl": "coconutgirl coconutgirlaesthetic summer tropical hawaiian y2k beachy summergirl vacation",
  Corpcore: "corpcore corporate girlboss businesswear workwear",
  Cottagecore: "cottagecore cottage prairiecore farmcore lagenlook",
  Coquette: "coquette lolita angelcore dollette dollcore livingdoll",
  Cosplay: "cosplay costume anime cosplaygirl gamer twitchgirl",
  "Cute Goth": "cutegoth pastelgoth softgoth gothgirl alternativegirl kawaii pastel",
  Cozycore: "cozycore cozy basic everyday loungewear knit",
  Fairycore: "fairycore fairy earthy ethereal whimsical mystical cottagecore goblincore renaissance",
  Castlecore: "fairycore fairy earthy ethereal whimsical mystical cottagecore goblincore renaissance",
  Festival: "futuristic y2k festival rave hippie coachella edm burningman",
  Cybercore: "futuristic y3k cybercore avantgarde scifi art cyberpunk robot glitch chrome",
  Gorpcore: "gorpcore gorp utility normcore hiking outdoors earthy granolagirl crunchy",
  Goth: "goth gothic gothgirl gothcore edgy punk alternative emo emogirl emoboy scene",
  Grandmacore: "grandmacore grandma grannycore grandparentcore knit chunkyknit crochet cottagecore flowercore vintage retro",
  Grandpacore: "grandpacore grandpa grandpastyle grandad grandpafashion dadbod grandparentcore retro vintage knit",
  Heritage: "heritage heritagestyle utility outdoors quality",
  "Indie Vanguard": "indievanguard indiesleaze altfashion y2kgrunge grunge indie emo",
  Kawaii: "kawaii kawaiiaesthetic kpop animegirl chibi",
  Kidcore: "kidcore 90sbaby 90skids nickelodeon nostalgia nostalgic vintagekids cartoon",
  Maximalist: "maximalist dopamine dopaminegirl loudfashion bold vibrant",
  Mermaidcore: "mermaidcore mermaid mermaidstyle mermaidlife nautical aquascape iridescent",
  Minimalist: "minimalist minimalism capsulewardrobe neutral timeless simple",
  "Mob Wife": "mobwife mobwifeaesthetic oldhollywood glamour leopardprint fauxfur maximalist",
  Normcore: "normcore everydaystyle basic casual minimalist simple capsulewardrobe",
  "Office Siren": "officesiren corporate 90sfashion y2kfashion workwear businesscore",
  "Old Money": "oldmoney oldmoneyaesthetic quietluxury preppy classicstyle timeless",
  "Phoebe Buffay Style": "phoebebuffay friends 90sfashion boho vintage eclectic thrifted maxiskirt crochet whimsical",
  Preppy: "preppy preppystyle ivyleague oldmoney classicstyle countryclub collegiate nautical ralphlauren lillypulitzer",
  Punkcore: "punk punkcore punkfashion punkmusic punkstyle punkgirl edgy leather punkrock music",
  "Quiet Luxury": "quietluxury oldmoney capsulewardrobe timelessstyle minimalist linen cashmere neutralstyle",
  Rainbowcore: "rainbowcore rainbow pride lgbtq lgbtqia gaypride queer pridemonth",
  "Retro Glam": "retroglam oldhollywood regal royalty tweed skirtsuit careerchic formal businessprofessional",
  Rocker: "rock rockandroll rocker rockerchic rockmusic music punkrock grunge rockabilly gothrock glamrock",
  Skater: "skater skate skateboard skatergirl skatelife streetwear vans baggy graphictee skateculture",
  "Slow Fashion": "slowfashion sustainablefashion ethicalfashion quality timeless naturalfibers linen organiccotton",
  Southwestern: "southwestern bohowestern western country rodeo turquoise desertstyle cowgirl",
  Sportswear: "sportswear athletic teamwear activewear nike adidas jersey performance sports",
  Steampunk: "steampunk victorian industrial corset gothic brass fantasy alternative steampunkfashion",
  Streetwear: "streetwear streetstyle urban hiphop sneakers oversized supreme stussy graphictee menswear",
  Techwear: "techwear functionalfashion tactical utility gorpcore techwearstyle futuristic outdoor goretex contemporary",
  "Tomato Girl": "tomatogirl tomatogirlsummer mediterranean european linen summerstyle coastal italiansummer",
  Twee: "twee quirky retro indie peterpancollar vintage cute whimsical preppy",
  Western: "western westernstyle cowboy cowgirl cowboycore country rodeo boots westernfashion wildwest",
  "Y2K Vintage": "y2k y2kvintage 2000sfashion bratz babytee lowrise bling vintage parishilton juicycouture",
  "Y2K Style": "y2k y2kaesthetic bratz y2kprincess babytee lowrise microskirt haltertop bling 2000sfashion",
};

// Never a set word: brands, trademarks and people (never in a hashtag), a
// slip (Y3K), an age word (only on her say-so), and filler that says nothing.
const NOT_A_SET_WORD = new Set(
  "barbiedoll barbiestyle barbiegirl malibubarbie ellewoods ralphlauren lillypulitzer nike adidas supreme stussy vans bratz parishilton juicycouture nickelodeon friends shakespeare coachella burningman goretex twitchgirl kpop lolita dadbod y3k vintage vintagepreppy vintagekids thrifted retro basic casual simple cute bold vibrant everyday everydaystyle quality formal music art classic classicstyle timeless timelessstyle neutral neutralstyle earthy alternative edgy cozy nature outdoors outdoor performance workout athletic contemporary fantasy sports summer".split(
    " ",
  ),
);

/**
 * The words from Vendoo's set for this aesthetic that may stand as a 5th
 * hashtag: not the aesthetic itself or another catalogue aesthetic (those
 * need their own reason), and nothing from the list above.
 */
export function setWordsOf(aesthetic: string): string[] {
  const name = aestheticOfHashtag(aesthetic);
  return (VENDOO_HASHTAGS[name] ?? "")
    .split(" ")
    .filter((w) => w && !NOT_A_SET_WORD.has(w) && !aestheticOfHashtag(w));
}

// Sparkle words: a piece covered in small stones is never minimalist.
const SPARKLE = /\b(?:pav[eé]|halo|cluster|encrusted|sparkl\w*|cocktail|statement|rhinestones?)\b/i;

/**
 * Minimalist is "thin simple jewellery" — never a pave, halo or cluster piece
 * (the seller, 12 Dec 2026: a Pandora double-halo pave ring came back
 * Minimalist, then #minimalist and #capsulewardrobe). The model's reason
 * cannot be checked, so the listing's own words decide: a jewellery listing
 * that names its sparkle loses Minimalist.
 */
export function withoutMinimalistSparkle(aesthetics: string[], text: string, jewelry: boolean): string[] {
  if (!jewelry || !SPARKLE.test(text)) return aesthetics;
  return aesthetics.filter((a) => aestheticOfHashtag(a) !== aestheticOfHashtag("Minimalist"));
}
