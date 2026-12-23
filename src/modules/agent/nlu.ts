import { normalizeAllergen } from "@/modules/safety/allergens";

export type IntentKind =
  | "confirm_order"
  | "high_value_approve"
  | "cancel_order"
  | "track_order"
  | "view_cart"
  | "preview_order"
  | "modify_quantity"
  | "replace_less_spicy"
  | "replace_spicier"
  | "clarify_needed"
  | "order_or_search"
  | "greeting";

export interface ParsedIntent {
  kind: IntentKind;
  cuisine?: string;
  query?: string;
  restaurantQuery?: string;
  quantity?: number;
  maxBudget?: number;
  maxEta?: number;
  minSpice?: number;
  maxSpice?: number;
  diet?: "veg" | "nonveg" | "jain" | "eggetarian";
  mentionedAllergens: string[];
  wantsAddToCart: boolean;
  isHinglish: boolean;
  explicitDishQuery?: string;
  orderRef?: string;
  isVague: boolean;
  isFollowUpQtyOnly: boolean;
  wantsSafeLight: boolean;
  wantsDessert: boolean;
  wantsAlternative: boolean;
}

const HINGLISH_MARKERS =
  /\b(kya|kar|karo|dijiye|chahiye|chahie|bina|nahi|mat|mera|meri|dikhao|teekha|teekhi|sasta|andar|paisa|rupaye|haan|han|bilkul|order\s+kar|bana\s+do|khana|khane|bhook|de\s+do|la\s+do|rakho|hatao|zyada|kam|accha)\b/i;

const CUISINE_KEYWORDS: Array<{ match: RegExp; cuisine: string }> = [
  { match: /\b(south\s*indian|dosa|idli|vada|sambar|upma|uttapam|pongal|chettinad)\b/i, cuisine: "South Indian" },
  { match: /\b(north\s*indian|paneer|dal|naan|roti|kulcha|tikka|butter|chole|rajma|curry|korma|makhani)\b/i, cuisine: "North Indian" },
  { match: /\b(chinese|noodle|fried\s*rice|manchurian|chilli|hakka|schezwan|momos|dimsum|soup)\b/i, cuisine: "Chinese" },
  { match: /\b(biryani|pulao|hyderabadi|dum)\b/i, cuisine: "Biryani" },
  { match: /\b(dessert|desserts|sweet|mithai|gulab\s*jamun|halwa|ice\s*cream|cake|brownie|rasmalai|kheer|payasam)\b/i, cuisine: "Desserts" },
  { match: /\b(street\s*food|chaat|pani\s*puri|samosa|pav\s*bhaji|vada\s*pav|bhel|roll|tikki)\b/i, cuisine: "Street Food" },
  { match: /\b(healthy|salad|bowl|sprout|light|oats|quinoa|grilled|detox|low\s*cal)\b/i, cuisine: "Healthy" },
  { match: /\b(seafood|fish|prawn|prawns|shrimp|crab|lobster|coastal|calamari)\b/i, cuisine: "Seafood" },
];

const DISH_PHRASE_PATTERNS: RegExp[] = [
  /\b(prawn\s+curry|shrimp\s+curry|fish\s+curry|crab\s+curry)\b/i,
  /\b(egg\s+fried\s+rice|egg\s+curry|egg\s+bhurji|egg\s+roll|omelette)\b/i,
  /\b(paneer\s+biryani|chicken\s+biryani|mutton\s+biryani|veg\s+biryani|egg\s+biryani|biryani)\b/i,
  /\b(paneer\s+tikka|chicken\s+tikka|masala\s+dosa|mysore\s+masala\s+dosa|plain\s+dosa|rava\s+upma|dal\s+makhani|dal\s+tadka|butter\s+chicken|chole\s+bhature|hakka\s+noodles|veg\s+fried\s+rice|gobi\s+manchurian|gulab\s+jamun|rasmalai)\b/i,
];

const WORD_NUMBERS: Record<string, number> = {
  one: 1, a: 1, ek: 1,
  two: 2, do: 2, pair: 2,
  three: 3, teen: 3,
  four: 4, char: 4, chaar: 4,
  five: 5, paanch: 5,
  six: 6, chhah: 6,
  ten: 10, das: 10,
};

function parseQuantity(text: string): number | undefined {
  const digitPatterns = [
    /\b(\d{1,2})\s+(?:plates?|bowls?|orders?|boxes?|items?|servings?|biryanis?|dosas?|curries|meals?|pieces?|pcs?|x)\b/i,
    /\border\s+(\d{1,2})\b/i,
    /\badd\s+(\d{1,2})\b/i,
    /\bmake\s+(?:it|them)\s+(\d{1,2})\b/i,
    /\bquantity\s*(?:to|:|=)?\s*(\d{1,2})\b/i,
    /\bfor\s+(\d{1,2})\b/i,
  ];
  for (const rx of digitPatterns) {
    const m = text.match(rx);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n >= 1 && n <= 50) return n;
    }
  }

  const wordPatterns = [
    /\bmake\s+(?:it|them)\s+(one|two|three|four|five|six|ten|ek|do|teen|char|paanch|das)\b/i,
    /\bfor\s+(one|two|three|four|five|six|ten|do|teen|char)\b/i,
    /\b(two|three|four|five|ten|do|teen|char|paanch|das)\s+(?:plates?|orders?|biryanis?|dosas?|items?)\b/i,
    /\b(do|teen|char)\s+bana\s+do\b/i,
  ];
  for (const rx of wordPatterns) {
    const m = text.match(rx);
    if (m) {
      const n = WORD_NUMBERS[m[1].toLowerCase()];
      if (n) return n;
    }
  }
  return undefined;
}

function parseBudget(text: string): number | undefined {
  const patterns = [
    /\b(?:under|below|within|max|budget|upto|up\s+to|less\s+than|at\s+most)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})\b/i,
    /(?:₹|rs\.?|inr)\s*(\d{2,5})\s*(?:ke\s+andar|max|budget|only|tak)?/i,
    /\b(\d{2,5})\s*(?:rupees?|rs\.?|inr|ke\s+andar|tak)\b/i,
  ];
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m) {
      const val = Number.parseInt(m[1], 10);
      if (val >= 50 && val <= 100000) return val;
    }
  }
  return undefined;
}

function parseMaxEta(text: string): number | undefined {
  const patterns = [
    /\b(?:in|within|under|arrives?\s+in|delivered\s+in|max|quick|fast)\s*(\d{1,3})\s*(?:min|mins|minutes?)\b/i,
    /\b(\d{1,3})\s*(?:min|mins|minutes?)\s*(?:ke\s+andar|me|mein|delivery)?\b/i,
  ];
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m) {
      const val = Number.parseInt(m[1], 10);
      if (val >= 10 && val <= 180) return val;
    }
  }
  return undefined;
}

function parseMentionedAllergens(text: string): string[] {
  const lower = text.toLowerCase();
  const found = new Set<string>();
  const cues = [
    /(?:no|without|bina|avoid|allergic\s+to|allergy\s+to|free\s+of)\s+([a-z_\s]+?)(?:,|and|\.|for|under|i\s+am|i'm|$)/gi,
    /\b(gluten|dairy|peanut|peanuts|soy|soya|egg|shellfish|tree[\s_]?nut|nut|nuts|milk|prawn|prawns)\s*[-\s]?free\b/gi,
  ];
  const known = [
    "peanut", "peanuts", "groundnut", "dairy", "milk", "lactose", "butter",
    "gluten", "wheat", "soy", "soya", "egg", "eggs", "shellfish", "prawn",
    "prawns", "shrimp", "tree_nut", "tree nut", "nut", "nuts", "almond", "cashew", "sesame",
  ];
  for (const rx of cues) {
    let m: RegExpExecArray | null;
    while ((m = rx.exec(lower)) !== null) {
      const segment = m[1] ?? "";
      for (const kw of known) {
        if (segment.includes(kw)) {
          found.add(normalizeAllergen(kw));
        }
      }
    }
  }
  return [...found];
}

export function parseUserIntent(message: string): ParsedIntent {
  const text = message.trim();
  const lower = text.toLowerCase();
  const isHinglish = HINGLISH_MARKERS.test(text);

  const quantity = parseQuantity(text);
  const maxBudget = parseBudget(text);
  const maxEta = parseMaxEta(text);
  const mentionedAllergens = parseMentionedAllergens(text);

  let diet: ParsedIntent["diet"];
  if (/\bjain\b/i.test(text)) diet = "jain";
  else if (/\b(eggetarian|egg\s+ok)\b/i.test(text)) diet = "eggetarian";
  else if (/\b(non[\s-]?veg|nonveg)\b/i.test(text)) diet = "nonveg";
  else if (/\b(veg|vegetarian|shakahari)\b/i.test(text) && !/\bnon[\s-]?veg\b/i.test(text)) diet = "veg";

  let cuisine: string | undefined;
  for (const entry of CUISINE_KEYWORDS) {
    if (entry.match.test(text)) {
      cuisine = entry.cuisine;
      break;
    }
  }

  let explicitDishQuery: string | undefined;
  for (const rx of DISH_PHRASE_PATTERNS) {
    const m = text.match(rx);
    if (m) {
      explicitDishQuery = m[1].trim();
      break;
    }
  }

  // Extract explicit restaurant mention like "order from Spice House 7"
  let restaurantQuery: string | undefined;
  const fromMatch = text.match(
    /\bfrom\s+([A-Za-z0-9\s&']+?)(?:,|\.|whatever|please|now|under|for|$)/i
  );
  if (fromMatch && fromMatch[1].trim().length >= 3) {
    restaurantQuery = fromMatch[1].trim();
  }

  const orderRefMatch = text.match(/\b(TWG-[A-Z0-9]{6,10})\b/i);
  const orderRef = orderRefMatch ? orderRefMatch[1].toUpperCase() : undefined;

  let minSpice: number | undefined;
  let maxSpice: number | undefined;
  if (/\b(less\s+spicy|mild|not\s+spicy|kam\s+teekha|light|bland|gentle)\b/i.test(text)) {
    maxSpice = 2;
  } else if (/\b(very\s+spicy|extra\s+spicy|super\s+spicy|bahut\s+teekha)\b/i.test(text)) {
    minSpice = 4;
  } else if (/\b(spicy|teekha|teekhi|hot|fiery|masaledar)\b/i.test(text)) {
    minSpice = 3;
  }

  const wantsSafeLight = /\b(light|healthy|simple)\b/i.test(text);
  const wantsDessert = /\b(dessert|sweet|mithai)\b/i.test(text);

  // Greeting
  if (/^(hi|hello|hey|namaste|yo|good\s+(morning|afternoon|evening))[\s!.,]*$/i.test(text)) {
    return {
      kind: "greeting",
      mentionedAllergens,
      wantsAddToCart: false,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // Cancel order
  if (/\b(cancel|radd)\b.*\b(order)?\b/i.test(text) && !/\b(cart|item)\b/i.test(text)) {
    return {
      kind: "cancel_order",
      orderRef,
      mentionedAllergens,
      wantsAddToCart: false,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // Track order
  if (/\b(track|status|where\s+is\s+my\s+order|order\s+status|kaha\s+hai|kitna\s+time)\b/i.test(text) || orderRef) {
    return {
      kind: "track_order",
      orderRef,
      mentionedAllergens,
      wantsAddToCart: false,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // High-value (>₹2,000) explicit second approval
  if (/\b(approve|confirm)\b.*\b(2000|2,000|high[\s-]?value|large\s+order|extra|above\s+2000|yes\s+i\s+approve)\b/i.test(text) ||
      /\bapprove\s+high[\s-]?value\b/i.test(text)) {
    return {
      kind: "high_value_approve",
      mentionedAllergens,
      wantsAddToCart: false,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // Explicit order confirmation
  if (
    /^(yes|yep|yeah|confirm|confirmed|go\s+ahead|place\s+(it|the\s+order|order)|haan|han|kar\s+do|order\s+kar\s+do|proceed|book\s+it|ok\s+place|yes,?\s+place\s+the\s+order)[\s!.,]*$/i.test(
      text
    ) ||
    /\b(yes,?\s+(please\s+)?place\s+(the\s+)?order|confirm\s+(and\s+)?place|haan\s+order\s+kar\s+do)\b/i.test(
      text
    )
  ) {
    return {
      kind: "confirm_order",
      mentionedAllergens,
      wantsAddToCart: false,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // Preview / checkout
  if (/\b(preview|checkout|check\s*out|ready\s+to\s+order|bill\s+dikhao|total\s+kitna)\b/i.test(text)) {
    return {
      kind: "preview_order",
      maxBudget,
      mentionedAllergens,
      wantsAddToCart: false,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // View cart
  if (/\b(show|view|see|check|open|what('s|\s+is)\s+in)\s+(my\s+)?cart\b/i.test(text) || /\bmera\s+cart\b/i.test(text)) {
    return {
      kind: "view_cart",
      maxBudget,
      mentionedAllergens,
      wantsAddToCart: false,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // Replace with less spicy / spicier
  if (/\b(replace|swap|change|instead)\b/i.test(text) && /\b(less\s+spicy|mild|kam\s+teekha|lighter)\b/i.test(text)) {
    return {
      kind: "replace_less_spicy",
      maxSpice: 2,
      maxBudget,
      mentionedAllergens,
      wantsAddToCart: true,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight: true,
      wantsDessert: false,
      wantsAlternative: true,
    };
  }

  if (/\b(replace|swap|change|instead)\b/i.test(text) && /\b(spicier|hotter|teekha)\b/i.test(text)) {
    return {
      kind: "replace_spicier",
      minSpice: 3,
      maxBudget,
      mentionedAllergens,
      wantsAddToCart: true,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: false,
      wantsSafeLight: false,
      wantsDessert: false,
      wantsAlternative: true,
    };
  }

  // Follow-up quantity only ("make it two", "do bana do")
  const isFollowUpQtyOnly =
    /^\s*(make\s+(it|them)\s+\w+|(\d+|two|three|four|five|do|teen)\s*(please|pls)?|double\s+it|add\s+one\s+more)\s*[.!]*$/i.test(
      text
    );

  if (isFollowUpQtyOnly) {
    return {
      kind: "modify_quantity",
      quantity: quantity ?? 2,
      mentionedAllergens,
      wantsAddToCart: true,
      isHinglish,
      isVague: false,
      isFollowUpQtyOnly: true,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // Truly vague requests ("something nice", "surprise me", "anything", "food")
  const isVague =
    /^\s*(something\s+(nice|good|tasty|yummy)|anything|surprise\s+me|food|hungry|order\s+food|kuch\s+bhi|kuch\s+accha|bhook\s+lagi\s+hai|help|suggest\s+something)\s*[.!?]*$/i.test(
      text
    );

  if (isVague) {
    return {
      kind: "clarify_needed",
      mentionedAllergens,
      wantsAddToCart: false,
      isHinglish,
      isVague: true,
      isFollowUpQtyOnly: false,
      wantsSafeLight,
      wantsDessert,
      wantsAlternative: false,
    };
  }

  // Decide whether user wants us to add to cart + preview (vs pure browse)
  const wantsAddToCart =
    /\b(order|add|get\s+me|bring\s+me|buy|please|pls|chahiye|de\s+do|la\s+do|bhej\s+do)\b/i.test(
      text
    ) ||
    Boolean(explicitDishQuery) ||
    Boolean(quantity);

  // Extract a search query if not explicit dish phrase
  let query = explicitDishQuery;
  if (!query && !cuisine && !restaurantQuery) {
    const cleaned = lower
      .replace(/\b(order|get|me|a|an|the|find|show|something|please|pls|want|would|like|i|am|i'm|vegetarian|veg|nonveg|non-veg|jain|under|below|within|for|two|three|arrives|in|minutes|min|spicy|mild|no|without|allergic|to|peanuts?|dairy|soy|egg|gluten|shellfish|dinner|lunch|breakfast|food)\b/g, " ")
      .replace(/₹|\d+/g, " ")
      .replace(/[^a-z\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned.length >= 3) {
      query = cleaned;
    }
  }

  return {
    kind: "order_or_search",
    cuisine,
    query,
    restaurantQuery,
    quantity: quantity ?? 1,
    maxBudget,
    maxEta,
    minSpice,
    maxSpice,
    diet,
    mentionedAllergens,
    wantsAddToCart,
    isHinglish,
    explicitDishQuery,
    isVague: false,
    isFollowUpQtyOnly: false,
    wantsSafeLight,
    wantsDessert,
    wantsAlternative: false,
  };
}
