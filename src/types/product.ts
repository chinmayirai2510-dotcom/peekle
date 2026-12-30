export type AllergenId =
  | 'milk'
  | 'eggs'
  | 'peanuts'
  | 'tree-nuts'
  | 'soy'
  | 'gluten'
  | 'fish'
  | 'shellfish'
  | 'sesame';

export interface AllergenDefinition {
  id: AllergenId;
  label: string;
  description: string;
  /** Exact canonical Open Food Facts taxonomy tags (e.g. `en:milk`, `en:crustaceans`) */
  canonicalTags: string[];
  /** Normalized slugs matched against Open Food Facts `allergens_tags` (prefix & diacritics stripped) */
  allergensTags: string[];
  /** Normalized slugs matched against Open Food Facts `traces_tags` (prefix & diacritics stripped) */
  tracesTags: string[];
  /** Case-insensitive whole-word/phrase patterns for ingredients_text scanning */
  keywords: string[];
  /** Preceding modifiers that mean a keyword is NOT this allergen (e.g. "cocoa butter", "oat milk") */
  falsePositivePhrases?: string[];
}

export interface OpenFoodFactsNutriments {
  sugars_100g?: number | string | null;
  salt_100g?: number | string | null;
  sodium_100g?: number | string | null;
  'saturated-fat_100g'?: number | string | null;
  'trans-fat_100g'?: number | string | null;
  [key: string]: number | string | null | undefined;
}

export interface OpenFoodFactsProduct {
  code: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  quantity?: string;
  serving_size?: string;
  serving_quantity?: number | string | null;
  serving_quantity_unit?: string;
  nutriscore_grade?: string;
  nutriments?: OpenFoodFactsNutriments;
  ingredients_text?: string;
  ingredients_text_en?: string;
  allergens_tags?: string[];
  traces_tags?: string[];
  additives_tags?: string[];
  image_url?: string;
}

export type LookupErrorKind =
  | 'invalid-barcode'
  | 'not-found'
  | 'offline'
  | 'rate-limited'
  | 'timeout'
  | 'server-error';

export interface LookupError {
  kind: LookupErrorKind;
  title: string;
  message: string;
  barcode?: string;
  retryAfterSeconds?: number;
}

export type VerdictLevel = 'contains' | 'caution' | 'check-label';

export type MatchSource =
  | 'allergens-tag'
  | 'product-name'
  | 'ingredients-text'
  | 'traces-tag'
  | 'may-contain-text';

export interface AllergenFinding {
  allergenId: AllergenId;
  allergenLabel: string;
  severity: 'contains' | 'trace';
  source: MatchSource;
  matchedTerm: string;
}

export interface HighlightSegment {
  text: string;
  severity: 'none' | 'contains' | 'trace';
  allergenLabels?: string[];
}

export interface MatchAnalysis {
  verdict: VerdictLevel;
  verdictTitle: string;
  verdictSummary: string;
  profileEmpty: boolean;
  missingIngredients: boolean;
  missingAllergensTag: boolean;
  missingTracesTag: boolean;
  dataIncomplete: boolean;
  containsFindings: AllergenFinding[];
  traceFindings: AllergenFinding[];
  matchedContainsIds: AllergenId[];
  matchedTraceIds: AllergenId[];
  ingredientTextUsed: string;
  highlightedIngredients: HighlightSegment[];
}

export interface RecentCheck {
  code: string;
  productName: string;
  brand?: string;
  imageUrl?: string;
  checkedAt: number;
  verdict: VerdictLevel;
  verdictShortLabel: string;
}
