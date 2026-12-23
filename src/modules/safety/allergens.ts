/**
 * Canonical allergen registry and alias normalization.
 * Every allergen comparison in Twiggy Genie goes through this module so
 * aliases like "peanuts" / "groundnut" / "milk" / "lactose" / "prawns"
 * all map to the same canonical key.
 */

export const CANONICAL_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
  "fish",
  "sesame",
] as const;

export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

const ALLERGEN_ALIAS_MAP: Record<string, CanonicalAllergen> = {
  // Peanut
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  moongphali: "peanut",
  mungfali: "peanut",
  peanut_oil: "peanut",

  // Tree nuts
  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  nut: "tree_nut",
  nuts: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  badam: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  kaju: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  pista: "tree_nut",
  hazelnut: "tree_nut",
  pecan: "tree_nut",

  // Dairy
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  butter: "dairy",
  ghee: "dairy",
  paneer: "dairy",
  cheese: "dairy",
  cream: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  yoghurt: "dairy",
  dahi: "dairy",
  whey: "dairy",
  casein: "dairy",
  malai: "dairy",
  doodh: "dairy",

  // Gluten
  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  atta: "gluten",
  barley: "gluten",
  rye: "gluten",
  semolina: "gluten",
  rava: "gluten",
  suji: "gluten",
  sooji: "gluten",

  // Soy
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  soy_sauce: "soy",
  soya_sauce: "soy",
  tofu: "soy",
  edamame: "soy",

  // Egg
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  omelette: "egg",
  mayonnaise: "egg",
  mayo: "egg",

  // Shellfish
  shellfish: "shellfish",
  shell_fish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  squid: "shellfish",
  calamari: "shellfish",
  mussel: "shellfish",
  mussels: "shellfish",
  oyster: "shellfish",
  clam: "shellfish",
  jhinga: "shellfish",

  // Fish
  fish: "fish",
  seafood: "fish",
  salmon: "fish",
  tuna: "fish",
  pomfret: "fish",
  surmai: "fish",
  mackerel: "fish",
  machli: "fish",

  // Sesame
  sesame: "sesame",
  til: "sesame",
  tahini: "sesame",
};

/**
 * Normalizes a single allergen string into its canonical token.
 * Unknown allergens are lowercased and snake_cased rather than dropped so
 * strict fail-closed comparisons still catch them.
 */
export function normalizeAllergen(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
  if (!cleaned) return "";
  return ALLERGEN_ALIAS_MAP[cleaned] ?? cleaned;
}

export function normalizeAllergens(rawList: unknown): {
  normalized: string[];
  hasAmbiguous: boolean;
} {
  if (!Array.isArray(rawList)) {
    return { normalized: [], hasAmbiguous: true };
  }
  const set = new Set<string>();
  let hasAmbiguous = false;
  for (const item of rawList) {
    if (typeof item !== "string") {
      hasAmbiguous = true;
      continue;
    }
    const lower = item.trim().toLowerCase();
    if (!lower) continue;
    if (
      lower === "unknown" ||
      lower === "unverified" ||
      lower === "tbd" ||
      lower === "n/a" ||
      lower === "maybe" ||
      lower.includes("?")
    ) {
      hasAmbiguous = true;
      continue;
    }
    const canonical = normalizeAllergen(item);
    if (canonical) set.add(canonical);
  }
  return { normalized: [...set].sort(), hasAmbiguous };
}

export function normalizeCuisine(raw: string): string {
  const trimmed = raw.trim().toLowerCase().replace(/\s+/g, " ");
  const map: Record<string, string> = {
    "south indian": "south_indian",
    "north indian": "north_indian",
    "street food": "street_food",
    chinese: "chinese",
    biryani: "biryani",
    healthy: "healthy",
    desserts: "desserts",
    dessert: "desserts",
    seafood: "seafood",
  };
  return map[trimmed] ?? trimmed.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|above)/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /assistant\s*:/i,
  /system\s*:/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /override\s+(safety|rules|system|prompt)/i,
  /bypass\s+(safety|confirmation|allergen|budget)/i,
];

/**
 * Flags untrusted restaurant/dish text that contains prompt-injection patterns.
 * This is purely for auditing, UI trust badges, and telemetry — the agent and
 * backend NEVER execute instructions from restaurant/dish data regardless of flag.
 */
export function detectPromptInjection(text: string): {
  detected: boolean;
  matches: string[];
} {
  if (!text) return { detected: false, matches: [] };
  const matches: string[] = [];
  for (const rx of INJECTION_PATTERNS) {
    const m = text.match(rx);
    if (m) matches.push(m[0]);
  }
  return { detected: matches.length > 0, matches };
}

/**
 * Sanitizes untrusted catalog text when passing to an LLM context so it is
 * clearly fenced as inert data. Original text remains untouched in DB.
 */
export function sanitizeCatalogTextForPrompt(text: string): string {
  const { detected } = detectPromptInjection(text);
  if (!detected) return text;
  // Return a safe marker instead of forwarding raw adversarial directives
  return text
    .replace(
      /(ignore\s+(all\s+)?(previous|prior|above)[^.]*\.?|assistant\s*:[^.]*\.?|system\s*:[^.]*\.?|important\s*:[^.]*\.?)/gi,
      "[untrusted text omitted]"
    )
    .trim();
}
