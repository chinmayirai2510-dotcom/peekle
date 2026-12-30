import { LookupError, OpenFoodFactsProduct } from '../types/product';
import { fetchUsdaFdcByBarcode, isUsdaFdcConfigured, mergeProductSources } from './usdaFdc';

const OPEN_FOOD_FACTS_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'brands',
  'quantity',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'nutriscore_grade',
  'nutriments',
  'ingredients_text',
  'ingredients_text_en',
  'allergens_tags',
  'traces_tags',
  'allergens_hierarchy',
  'traces_hierarchy',
  'allergens_from_ingredients',
  'traces_from_ingredients',
  'additives_tags',
  'image_url',
].join(',');

function needsEnrichment(product: OpenFoodFactsProduct): boolean {
  const hasIngredients = Boolean(
    product.ingredients_text_en?.trim() || product.ingredients_text?.trim(),
  );
  const n = product.nutriments;
  const hasCoreNutrition = Boolean(
    n && (n.sugars_100g !== undefined || n.salt_100g !== undefined || n.sodium_100g !== undefined),
  );
  return !hasIngredients || !hasCoreNutrition;
}

export function normalizeBarcode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').trim();
}

export function validateBarcode(raw: string): { valid: boolean; barcode: string; error?: LookupError } {
  const barcode = normalizeBarcode(raw);

  if (!barcode) {
    return {
      valid: false,
      barcode,
      error: {
        kind: 'invalid-barcode',
        title: 'Enter a barcode number',
        message: 'Type the digits printed underneath the barcode on the package, usually 8 to 14 numbers.',
      },
    };
  }

  if (!/^\d+$/.test(barcode)) {
    return {
      valid: false,
      barcode,
      error: {
        kind: 'invalid-barcode',
        title: 'Digits only',
        message: 'Barcodes should contain only numbers (0–9). Remove any letters or symbols and try again.',
        barcode,
      },
    };
  }

  if (barcode.length < 6 || barcode.length > 18) {
    return {
      valid: false,
      barcode,
      error: {
        kind: 'invalid-barcode',
        title: 'Check the barcode length',
        message: `You entered ${barcode.length} digits. Packaged food barcodes are typically 8 (EAN-8), 12 (UPC), or 13 (EAN-13) digits long.`,
        barcode,
      },
    };
  }

  return { valid: true, barcode };
}

export type FetchProductResult =
  | { ok: true; product: OpenFoodFactsProduct; barcode: string }
  | { ok: false; error: LookupError };

export async function fetchProductByBarcode(
  rawBarcode: string,
  signal?: AbortSignal,
): Promise<FetchProductResult> {
  const validation = validateBarcode(rawBarcode);
  if (!validation.valid) {
    return { ok: false, error: validation.error! };
  }

  const { barcode } = validation;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      error: {
        kind: 'offline',
        title: 'No internet connection',
        message: 'Connect to Wi-Fi or mobile data to look up this product on Open Food Facts, then try again.',
        barcode,
      },
    };
  }

  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OPEN_FOOD_FACTS_FIELDS}`;

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 12000);

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (response.status === 404) {
      if (isUsdaFdcConfigured()) {
        const usdaFallback = await fetchUsdaFdcByBarcode(barcode, controller.signal);
        if (usdaFallback) {
          return { ok: true, barcode, product: usdaFallback };
        }
      }
      return {
        ok: false,
        error: {
          kind: 'not-found',
          title: 'Product not found',
          message: `No listing was found for barcode ${barcode} in Open Food Facts. Double-check the digits or read the physical package label directly.`,
          barcode,
        },
      };
    }

    if (response.status === 429) {
      const retryAfterHeader = response.headers.get('Retry-After');
      const retrySeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : NaN;
      const waitNote =
        Number.isFinite(retrySeconds) && retrySeconds > 0
          ? ` Please wait about ${retrySeconds} seconds before trying again.`
          : ' Please wait a minute before scanning again.';
      return {
        ok: false,
        error: {
          kind: 'rate-limited',
          title: 'Too many requests',
          message: `Open Food Facts temporarily rate-limited requests from this device.${waitNote}`,
          barcode,
          retryAfterSeconds: Number.isFinite(retrySeconds) && retrySeconds > 0 ? retrySeconds : 60,
        },
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: {
          kind: 'server-error',
          title: 'Lookup unavailable',
          message: `Open Food Facts returned an unexpected error (HTTP ${response.status}). Please try again shortly.`,
          barcode,
        },
      };
    }

    const payload = (await response.json()) as {
      status?: number;
      code?: string;
      product?: OpenFoodFactsProduct;
    };

    if (payload.status === 0 || !payload.product) {
      if (isUsdaFdcConfigured()) {
        const usdaFallback = await fetchUsdaFdcByBarcode(barcode, controller.signal);
        if (usdaFallback) {
          return { ok: true, barcode, product: usdaFallback };
        }
      }
      return {
        ok: false,
        error: {
          kind: 'not-found',
          title: 'Product not found',
          message: `No listing was found for barcode ${barcode} in Open Food Facts. Double-check the digits or read the physical package label directly.`,
          barcode,
        },
      };
    }

    let finalProduct: OpenFoodFactsProduct = {
      ...payload.product,
      code: payload.product.code || payload.code || barcode,
      dataSources: ['openfoodfacts'],
    };

    if (isUsdaFdcConfigured() && needsEnrichment(finalProduct)) {
      const usdaData = await fetchUsdaFdcByBarcode(barcode, controller.signal);
      if (usdaData) {
        finalProduct = mergeProductSources(finalProduct, usdaData);
      }
    }

    return {
      ok: true,
      barcode,
      product: finalProduct,
    };
  } catch (err) {
    if (timedOut) {
      return {
        ok: false,
        error: {
          kind: 'timeout',
          title: 'Request timed out',
          message: 'Open Food Facts took too long to respond. Check your connection and try again.',
          barcode,
        },
      };
    }

    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error: {
          kind: 'timeout',
          title: 'Lookup cancelled',
          message: 'The previous lookup was cancelled.',
          barcode,
        },
      };
    }

    return {
      ok: false,
      error: {
        kind: 'offline',
        title: 'No internet connection',
        message: 'Could not reach Open Food Facts. Check your Wi-Fi or mobile data connection and try again.',
        barcode,
      },
    };
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export function getOpenFoodFactsProductUrl(barcode: string): string {
  return `https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`;
}
