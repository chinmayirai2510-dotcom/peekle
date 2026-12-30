import { OpenFoodFactsNutriments, OpenFoodFactsProduct } from '../types/product';

interface UsdaFoodNutrient {
  nutrientId?: number;
  nutrientName?: string;
  value?: number;
  unitName?: string;
}

interface UsdaFoodItem {
  fdcId?: number;
  gtinUpc?: string;
  description?: string;
  brandOwner?: string;
  brandName?: string;
  ingredients?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  foodNutrients?: UsdaFoodNutrient[];
}

function getUsdaApiKey(): string {
  const key = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_USDA_FDC_API_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

export function isUsdaFdcConfigured(): boolean {
  return getUsdaApiKey().length > 0;
}

function normalizeGtinForComparison(code: string): string {
  return code.replace(/\D/g, '').replace(/^0+/, '');
}

function mapUsdaNutrientsToPer100(nutrients: UsdaFoodNutrient[] | undefined): OpenFoodFactsNutriments {
  const out: OpenFoodFactsNutriments = {};
  if (!Array.isArray(nutrients)) return out;

  for (const n of nutrients) {
    if (typeof n.value !== 'number' || !Number.isFinite(n.value) || n.value < 0) continue;
    const id = n.nutrientId;
    const unit = (n.unitName || '').toLowerCase();
    const gramsValue = unit === 'mg' ? n.value / 1000 : n.value;

    // Standard USDA FDC Nutrient IDs (per 100g/100ml for Branded foods)
    if (id === 2000 || id === 1063) {
      out.sugars_100g = gramsValue;
    } else if (id === 1093) {
      out.sodium_100g = gramsValue;
      out.salt_100g = gramsValue * 2.5;
    } else if (id === 1258) {
      out['saturated-fat_100g'] = gramsValue;
    } else if (id === 1257) {
      out['trans-fat_100g'] = gramsValue;
    }
  }

  return out;
}

/**
 * Fetches a packaged food record from USDA FoodData Central (Branded Foods) by barcode.
 * Returns null when no API key is configured, no exact GTIN/UPC match is found, or the request fails.
 */
export async function fetchUsdaFdcByBarcode(
  barcode: string,
  signal?: AbortSignal,
): Promise<OpenFoodFactsProduct | null> {
  const apiKey = getUsdaApiKey();
  if (!apiKey) return null;

  const normalizedTarget = normalizeGtinForComparison(barcode);
  if (!normalizedTarget) return null;

  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(
    barcode,
  )}&dataType=Branded&pageSize=5&api_key=${encodeURIComponent(apiKey)}`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as { foods?: UsdaFoodItem[] };
    if (!Array.isArray(payload.foods) || payload.foods.length === 0) return null;

    const exactMatch = payload.foods.find(
      (item) => item.gtinUpc && normalizeGtinForComparison(item.gtinUpc) === normalizedTarget,
    );
    if (!exactMatch) return null;

    const nutriments = mapUsdaNutrientsToPer100(exactMatch.foodNutrients);
    const servingSize =
      exactMatch.householdServingFullText?.trim() ||
      (exactMatch.servingSize && exactMatch.servingSizeUnit
        ? `${exactMatch.servingSize} ${exactMatch.servingSizeUnit}`
        : undefined);

    return {
      code: barcode,
      product_name: exactMatch.description?.trim() || undefined,
      brands: exactMatch.brandOwner?.trim() || exactMatch.brandName?.trim() || undefined,
      serving_size: servingSize,
      serving_quantity: exactMatch.servingSize ?? undefined,
      serving_quantity_unit: exactMatch.servingSizeUnit ?? undefined,
      ingredients_text: exactMatch.ingredients?.trim() || undefined,
      nutriments: Object.keys(nutriments).length > 0 ? nutriments : undefined,
      // USDA Branded Foods does not provide structured allergen/trace tags.
      allergens_tags: undefined,
      traces_tags: undefined,
      dataSources: ['usda-fdc'],
    };
  } catch {
    return null;
  }
}

/**
 * Safety-first merge of a primary Open Food Facts product and a secondary USDA FDC record.
 * - Never overwrites existing non-null OFF values.
 * - Never suppresses positive allergen warnings from either source.
 * - Keeps missing structured allergen/trace flags intact if OFF lacks them.
 */
export function mergeProductSources(
  primary: OpenFoodFactsProduct,
  secondary: OpenFoodFactsProduct,
): OpenFoodFactsProduct {
  const mergedNutriments: OpenFoodFactsNutriments = {
    ...(secondary.nutriments || {}),
    ...(primary.nutriments || {}),
  };

  // Backfill only missing individual nutriment values from secondary
  if (secondary.nutriments) {
    for (const [key, value] of Object.entries(secondary.nutriments)) {
      const existing = mergedNutriments[key];
      if ((existing === undefined || existing === null || existing === '') && value !== undefined) {
        mergedNutriments[key] = value;
      }
    }
  }

  const primaryText = primary.ingredients_text?.trim() || '';
  const primaryEnText = primary.ingredients_text_en?.trim() || '';
  const secondaryText = secondary.ingredients_text?.trim() || '';

  const sources = Array.from(
    new Set([
      ...(primary.dataSources || ['openfoodfacts']),
      ...(secondary.dataSources || ['usda-fdc']),
    ]),
  );

  return {
    ...primary,
    product_name: primary.product_name || secondary.product_name,
    brands: primary.brands || secondary.brands,
    serving_size: primary.serving_size || secondary.serving_size,
    serving_quantity: primary.serving_quantity ?? secondary.serving_quantity,
    serving_quantity_unit: primary.serving_quantity_unit || secondary.serving_quantity_unit,
    ingredients_text: primaryText || secondaryText || undefined,
    ingredients_text_en: primaryEnText || undefined,
    nutriments: Object.keys(mergedNutriments).length > 0 ? mergedNutriments : undefined,
    dataSources: sources,
  };
}
