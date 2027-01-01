export const FAILED_SCAN_MESSAGE = "Couldn't read the ingredients, please retake.";

/**
 * Common packaged-food ingredient words (lowercase) used to verify that OCR text
 * actually resembles an ingredient panel rather than random noise or a wrong photo.
 */
const RECOGNIZABLE_FOOD_WORDS = new Set([
  'water',
  'sugar',
  'salt',
  'flour',
  'wheat',
  'maida',
  'atta',
  'barley',
  'rye',
  'oat',
  'oats',
  'rice',
  'corn',
  'maize',
  'starch',
  'oil',
  'edible',
  'vegetable',
  'palm',
  'sunflower',
  'canola',
  'rapeseed',
  'olive',
  'coconut',
  'milk',
  'solids',
  'solid',
  'skimmed',
  'whole',
  'whey',
  'casein',
  'caseinate',
  'lactose',
  'butter',
  'ghee',
  'cream',
  'cheese',
  'yogurt',
  'yoghurt',
  'egg',
  'eggs',
  'albumen',
  'albumin',
  'soy',
  'soya',
  'soybean',
  'lecithin',
  'peanut',
  'peanuts',
  'groundnut',
  'cashew',
  'cashews',
  'almond',
  'almonds',
  'hazelnut',
  'hazelnuts',
  'walnut',
  'walnuts',
  'pistachio',
  'pistachios',
  'kaju',
  'badam',
  'sesame',
  'til',
  'tahini',
  'mustard',
  'rai',
  'sarson',
  'fish',
  'shrimp',
  'prawn',
  'crab',
  'lobster',
  'sulphite',
  'sulphites',
  'sulfite',
  'sulfites',
  'metabisulphite',
  'metabisulfite',
  'cocoa',
  'chocolate',
  'vanilla',
  'vanillin',
  'powder',
  'dough',
  'conditioner',
  'emulsifier',
  'preservative',
  'stabilizer',
  'stabiliser',
  'antioxidant',
  'acid',
  'citric',
  'acidity',
  'regulator',
  'flavour',
  'flavor',
  'flavouring',
  'flavoring',
  'colour',
  'color',
  'colouring',
  'coloring',
  'natural',
  'artificial',
  'nature',
  'identical',
  'yeast',
  'baking',
  'soda',
  'bicarbonate',
  'syrup',
  'glucose',
  'fructose',
  'dextrose',
  'malt',
  'malted',
  'honey',
  'spices',
  'spice',
  'pepper',
  'garlic',
  'onion',
  'ginger',
  'turmeric',
  'chilli',
  'chili',
  'tomato',
  'vinegar',
  'lemon',
  'juice',
  'fruit',
  'added',
  'contains',
  'raising',
  'agent',
  'agents',
  'thickener',
  'gum',
  'pectin',
  'gelatin',
  'protein',
  'fibre',
  'fiber',
  'ins',
]);

/**
 * Matches "ingredients" or common OCR misreads like "|ENTS", "INGRED|ENTS",
 * "1NGREDIENTS", "NGREDIENTS", "ENTS :", etc.
 */
const INGREDIENTS_HEADING_REGEX =
  /(?:^|[\s.;])(?:[i|1!l]ngred[i|1!l]ents|ngred[i|1!l]ents|ingred[i|1!l]ent|red[i|1!l]ents|[i|1!l]ents|ents|सामग्री)\s*[:\-—.]+|(?:^|\n|\s)(?:[i|1!l]ngred[i|1!l]ents|ngred[i|1!l]ents|सामग्री)\b|(?:^|\n)\s*[|1!]ents\b/i;

export interface OcrQualityResult {
  passed: boolean;
  reason?: 'empty' | 'low-confidence' | 'unrecognized-content';
  message?: string;
  hasIngredientsHeading: boolean;
  foodWordMatches: string[];
  confidence: number | null;
}

export function hasIngredientsHeadingLike(text: string): boolean {
  if (!text) return false;
  return INGREDIENTS_HEADING_REGEX.test(text);
}

export function countRecognizableFoodWords(text: string): string[] {
  if (!text) return [];
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const matched = new Set<string>();
  for (const token of tokens) {
    if (RECOGNIZABLE_FOOD_WORDS.has(token)) {
      matched.add(token);
      continue;
    }
    // Recognize additive codes like E223, E322, INS223
    if (/^(?:e|ins)\d{3,4}[a-z]?$/i.test(token)) {
      matched.add(token);
    }
  }
  return Array.from(matched);
}

/**
 * Rejects scans with low OCR confidence or text that doesn't look like an ingredients list.
 * When rejected, the UI must show FAILED_SCAN_MESSAGE and never claim "safe" / "no allergens found".
 */
export function evaluateOcrQuality(
  text: string,
  confidence?: number | null,
): OcrQualityResult {
  const trimmed = (text || '').trim();
  const normalizedConfidence =
    typeof confidence === 'number' && Number.isFinite(confidence) ? confidence : null;
  const hasIngredientsHeading = hasIngredientsHeadingLike(trimmed);
  const foodWordMatches = countRecognizableFoodWords(trimmed);

  if (trimmed.length < 5) {
    return {
      passed: false,
      reason: 'empty',
      message: FAILED_SCAN_MESSAGE,
      hasIngredientsHeading,
      foodWordMatches,
      confidence: normalizedConfidence,
    };
  }

  if (normalizedConfidence !== null && normalizedConfidence < 45) {
    return {
      passed: false,
      reason: 'low-confidence',
      message: FAILED_SCAN_MESSAGE,
      hasIngredientsHeading,
      foodWordMatches,
      confidence: normalizedConfidence,
    };
  }

  // Must have either an ingredients-like heading (with at least 1 food word) OR at least 2 recognizable food words.
  if (hasIngredientsHeading) {
    if (foodWordMatches.length < 1 && trimmed.length < 20) {
      return {
        passed: false,
        reason: 'unrecognized-content',
        message: FAILED_SCAN_MESSAGE,
        hasIngredientsHeading,
        foodWordMatches,
        confidence: normalizedConfidence,
      };
    }
  } else if (foodWordMatches.length < 2) {
    return {
      passed: false,
      reason: 'unrecognized-content',
      message: FAILED_SCAN_MESSAGE,
      hasIngredientsHeading,
      foodWordMatches,
      confidence: normalizedConfidence,
    };
  }

  return {
    passed: true,
    hasIngredientsHeading,
    foodWordMatches,
    confidence: normalizedConfidence,
  };
}

/**
 * Detects whether extracted ingredient text looks truncated or cut off at the edge of the photo.
 */
export function doesTextAppearCutOff(text: string): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed) return false;

  // Ends with punctuation that indicates more text follows
  if (/(?:[,;:\-—…]|\.{2,})$/.test(trimmed)) {
    return true;
  }

  // Unclosed opening bracket anywhere in the text
  const stack: string[] = [];
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  const closers = new Set(Object.values(pairs));
  for (const ch of trimmed) {
    if (pairs[ch]) {
      stack.push(pairs[ch]);
    } else if (closers.has(ch) && stack[stack.length - 1] === ch) {
      stack.pop();
    }
  }
  if (stack.length > 0) {
    return true;
  }

  // Ends with a dangling connector word
  if (
    /\b(?:and|or|with|of|containing|contains|may\s+contain|traces\s+of|ins|e)\s*$/i.test(trimmed)
  ) {
    return true;
  }

  return false;
}
