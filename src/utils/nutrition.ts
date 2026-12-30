import { OpenFoodFactsNutriments, OpenFoodFactsProduct } from '../types/product';

export type PortionUnit = 'g' | 'ml';
export type NutriScoreGrade = 'A' | 'B' | 'C' | 'D' | 'E';

export interface PortionDefault {
  amount: number;
  unit: PortionUnit;
  fromServingSize: boolean;
  servingLabel: string | null;
}

export type NutrientId = 'sugars' | 'salt' | 'saturated-fat' | 'trans-fat';

export interface NutrientIntakeItem {
  id: NutrientId;
  label: string;
  dailyLimitGrams: number;
  per100Grams: number | null;
  amountEatenGrams: number | null;
  percentOfLimit: number | null;
  barWidthPercent: number;
  hasData: boolean;
  derivedFromSodium?: boolean;
  note?: string;
}

export const ADULT_DAILY_LIMITS: Record<NutrientId, { label: string; limitGrams: number; note?: string }> = {
  sugars: {
    label: 'Sugar',
    limitGrams: 50,
    note: 'Label shows total sugars; the 50 g limit applies to free sugars.',
  },
  salt: {
    label: 'Salt',
    limitGrams: 5,
  },
  'saturated-fat': {
    label: 'Saturated fat',
    limitGrams: 22,
  },
  'trans-fat': {
    label: 'Trans fat',
    limitGrams: 2,
  },
};

function parsePositiveNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(',', '.');
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

/** Reads a non-negative nutriment value. Returns null (never 0) when missing or invalid. */
export function parseNutrimentValue(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(',', '.');
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function normalizeUnit(rawUnit: string | undefined): { unit: PortionUnit; factor: number } | null {
  if (!rawUnit) return null;
  const lower = rawUnit.trim().toLowerCase();
  if (lower === 'g' || lower === 'gr' || lower === 'gram' || lower === 'grams') {
    return { unit: 'g', factor: 1 };
  }
  if (lower === 'kg') {
    return { unit: 'g', factor: 1000 };
  }
  if (lower === 'ml' || lower === 'milliliter' || lower === 'milliliters' || lower === 'millilitre' || lower === 'millilitres') {
    return { unit: 'ml', factor: 1 };
  }
  if (lower === 'l' || lower === 'cl') {
    return { unit: 'ml', factor: lower === 'l' ? 1000 : 10 };
  }
  return null;
}

function parseQuantityString(text: string | undefined): { amount: number; unit: PortionUnit } | null {
  if (!text) return null;
  // Prefer value inside parentheses when present, e.g. "1 cup (240 ml)"
  const parenMatch = text.match(/\(([^)]+)\)/);
  const candidates = parenMatch ? [parenMatch[1], text] : [text];

  for (const candidate of candidates) {
    const match = candidate.match(/(\d+(?:[.,]\d+)?)\s*(ml|cl|kg|gr|g|l)\b/i);
    if (!match) continue;
    const rawNum = parsePositiveNumber(match[1]);
    const unitInfo = normalizeUnit(match[2]);
    if (rawNum !== null && unitInfo) {
      const amount = Math.round(rawNum * unitInfo.factor * 10) / 10;
      if (amount > 0) {
        return { amount, unit: unitInfo.unit };
      }
    }
  }
  return null;
}

function inferDefaultUnitFromQuantity(quantity: string | undefined): PortionUnit {
  if (!quantity) return 'g';
  const parsed = parseQuantityString(quantity);
  return parsed?.unit ?? 'g';
}

export function getPortionDefault(product: OpenFoodFactsProduct): PortionDefault {
  const servingLabel = product.serving_size?.trim() || null;

  // 1. Prefer structured serving_quantity when valid
  const numericServing = parsePositiveNumber(product.serving_quantity);
  if (numericServing !== null) {
    const unitFromField = normalizeUnit(product.serving_quantity_unit);
    const parsedFromLabel = parseQuantityString(product.serving_size);

    if (unitFromField) {
      const amount = Math.round(numericServing * unitFromField.factor * 10) / 10;
      return {
        amount,
        unit: unitFromField.unit,
        fromServingSize: true,
        servingLabel: servingLabel || `${amount} ${unitFromField.unit}`,
      };
    }

    const inferredUnit = parsedFromLabel?.unit ?? inferDefaultUnitFromQuantity(product.quantity);
    return {
      amount: Math.round(numericServing * 10) / 10,
      unit: inferredUnit,
      fromServingSize: true,
      servingLabel: servingLabel || `${Math.round(numericServing * 10) / 10} ${inferredUnit}`,
    };
  }

  // 2. Fallback to parsing serving_size text (e.g. "30 g" or "1 glass (250 ml)")
  const parsedServing = parseQuantityString(product.serving_size);
  if (parsedServing) {
    return {
      amount: parsedServing.amount,
      unit: parsedServing.unit,
      fromServingSize: true,
      servingLabel: servingLabel || `${parsedServing.amount} ${parsedServing.unit}`,
    };
  }

  // 3. Default to 100 g (or 100 ml if package quantity is liquid)
  const fallbackUnit = inferDefaultUnitFromQuantity(product.quantity);
  return {
    amount: 100,
    unit: fallbackUnit,
    fromServingSize: false,
    servingLabel: null,
  };
}

function getSaltPer100(
  nutriments: OpenFoodFactsNutriments | undefined,
): { value: number | null; derivedFromSodium: boolean } {
  if (!nutriments) return { value: null, derivedFromSodium: false };
  const directSalt = parseNutrimentValue(nutriments.salt_100g);
  if (directSalt !== null) {
    return { value: directSalt, derivedFromSodium: false };
  }
  const sodium = parseNutrimentValue(nutriments.sodium_100g);
  if (sodium !== null) {
    return { value: sodium * 2.5, derivedFromSodium: true };
  }
  return { value: null, derivedFromSodium: false };
}

export function calculateNutritionIntake(
  nutriments: OpenFoodFactsNutriments | undefined,
  portionAmount: number | null,
): NutrientIntakeItem[] {
  const validPortion =
    portionAmount !== null && Number.isFinite(portionAmount) && portionAmount >= 0
      ? portionAmount
      : null;

  const saltInfo = getSaltPer100(nutriments);

  const entries: Array<{
    id: NutrientId;
    per100: number | null;
    derivedFromSodium?: boolean;
  }> = [
    { id: 'sugars', per100: parseNutrimentValue(nutriments?.sugars_100g) },
    {
      id: 'salt',
      per100: saltInfo.value,
      derivedFromSodium: saltInfo.derivedFromSodium,
    },
    { id: 'saturated-fat', per100: parseNutrimentValue(nutriments?.['saturated-fat_100g']) },
    { id: 'trans-fat', per100: parseNutrimentValue(nutriments?.['trans-fat_100g']) },
  ];

  return entries.map(({ id, per100, derivedFromSodium }) => {
    const meta = ADULT_DAILY_LIMITS[id];
    if (per100 === null) {
      return {
        id,
        label: meta.label,
        dailyLimitGrams: meta.limitGrams,
        per100Grams: null,
        amountEatenGrams: null,
        percentOfLimit: null,
        barWidthPercent: 0,
        hasData: false,
        derivedFromSodium: false,
        note: meta.note,
      };
    }

    if (validPortion === null) {
      return {
        id,
        label: meta.label,
        dailyLimitGrams: meta.limitGrams,
        per100Grams: per100,
        amountEatenGrams: null,
        percentOfLimit: null,
        barWidthPercent: 0,
        hasData: true,
        derivedFromSodium,
        note: meta.note,
      };
    }

    const eaten = (per100 * validPortion) / 100;
    const pct = (eaten / meta.limitGrams) * 100;
    return {
      id,
      label: meta.label,
      dailyLimitGrams: meta.limitGrams,
      per100Grams: per100,
      amountEatenGrams: eaten,
      percentOfLimit: pct,
      barWidthPercent: Math.max(0, Math.min(100, pct)),
      hasData: true,
      derivedFromSodium,
      note: meta.note,
    };
  });
}

export function getNutriScoreGrade(raw: string | undefined): NutriScoreGrade | null {
  if (!raw) return null;
  const normalized = raw.trim().toUpperCase();
  if (normalized === 'A' || normalized === 'B' || normalized === 'C' || normalized === 'D' || normalized === 'E') {
    return normalized;
  }
  return null;
}

export function formatNutrientGrams(value: number): string {
  if (value === 0) return '0 g';
  if (value < 0.1) return `${Number(value.toFixed(2))} g`;
  if (value < 10) return `${Number(value.toFixed(1))} g`;
  return `${Number(value.toFixed(1))} g`;
}

export function formatLimitPercent(percent: number): string {
  if (percent === 0) return '0%';
  if (percent < 0.5) return `${Number(percent.toFixed(1))}%`;
  return `${Math.round(percent)}%`;
}
