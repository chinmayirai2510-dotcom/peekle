import { ALLERGEN_MAP, normalizeTagSlug, stripTagPrefix } from '../data/allergens';
import {
  AllergenFinding,
  AllergenId,
  HighlightSegment,
  MatchAnalysis,
  OpenFoodFactsProduct,
} from '../types/product';
import { doesTextAppearCutOff } from './ocrQuality';

interface TextMatchSpan {
  start: number;
  end: number;
  allergenId: AllergenId;
  allergenLabel: string;
  severity: 'contains' | 'trace' | 'check-source';
  term: string;
}

const TRACE_CLAUSE_REGEX =
  /\b(?:may contain|traces of|possible traces|manufactured (?:in|on)|processed (?:in|on)|produced (?:in|on)|packed (?:in|on)|handled (?:in|on)|shared equipment|shared facility|cross[- ]?contact|made (?:in|on) (?:a |an )?(?:facility|equipment|line)|facility that (?:processes|handles))\b[^.;\n]*/gi;

const PLACEHOLDER_INGREDIENTS = new Set(['unknown', 'n/a', 'na', 'none', 'unavailable']);

/** Bracketed sulphite additive codes (INS 220–228), e.g. [223], (223), {223} */
const BRACKETED_SULPHITE_CODE_REGEX = /[([{]\s*(22[0-8])\s*[)\]}]/g;

/** Preceding words that confirm lecithin is NOT soy-derived */
const NON_SOY_LECITHIN_REGEX = /\b(?:sunflower|rapeseed|canola|egg|corn|cottonseed)\s+$/i;

/** Common non-allergen English/food words that happen to be edit-distance 1 from allergen keywords */
const FUZZY_SAFE_COLLISIONS = new Set([
  'cheat',
  'sheet',
  'sweet',
  'great',
  'treat',
  'media',
  'panda',
  'barely',
  'marley',
  'caches',
  'almost',
  'assume',
  'custard',
  'glutes',
  'bitter',
  'better',
  'gutter',
  'mutter',
  'cutter',
  'cream',
  'steam',
  'dream',
  'wheatgrass',
  'buckwheat',
  'butternut',
  'eggplant',
  'nutmeg',
  'water',
  'sugar',
  'flour',
  'starch',
  'powder',
  'solids',
  'solid',
  'edible',
  'spices',
  'flavour',
  'flavor',
  'colour',
  'color',
  'sodium',
  'malais',
  'dahlia',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getTraceRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  TRACE_CLAUSE_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TRACE_CLAUSE_REGEX.exec(text)) !== null) {
    ranges.push({ start: match.index, end: match.index + match[0].length });
  }
  return ranges;
}

function isInsideRanges(
  start: number,
  end: number,
  ranges: Array<{ start: number; end: number }>,
): boolean {
  return ranges.some((r) => start >= r.start && end <= r.end);
}

function rangesOverlap(
  start: number,
  end: number,
  ranges: Array<{ start: number; end: number }>,
): boolean {
  return ranges.some((r) => start < r.end && end > r.start);
}

function getFalsePositiveRanges(
  text: string,
  phrases?: string[],
): Array<{ start: number; end: number }> {
  if (!phrases || phrases.length === 0) return [];
  const ranges: Array<{ start: number; end: number }> = [];
  for (const phrase of phrases) {
    const pattern = new RegExp(`(?<![a-zA-Z])${escapeRegex(phrase)}(?![a-zA-Z])`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      ranges.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  return ranges;
}

function normalizeOcrHomoglyphs(word: string): string {
  return word
    .toLowerCase()
    .replace(/[|!]/g, 'i')
    .replace(/1/g, 'l')
    .replace(/0/g, 'o')
    .replace(/3/g, 'e')
    .replace(/5/g, 's')
    .replace(/vv/g, 'w');
}

/** Fast bounded Damerau-Levenshtein distance (returns Infinity if > maxDist). */
function editDistanceBounded(a: string, b: string, maxDist = 1): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return Infinity;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return Infinity;
  }

  return dp[la][lb] <= maxDist ? dp[la][lb] : Infinity;
}

function tagMatchesAllergen(rawTag: string, allowedSlugs: string[]): boolean {
  const slug = normalizeTagSlug(rawTag);
  if (!slug) return false;
  return allowedSlugs.includes(slug);
}

function isMissingIngredientValue(value: string): boolean {
  return value.length < 3 || PLACEHOLDER_INGREDIENTS.has(value.toLowerCase());
}

function pickIngredientsText(product: OpenFoodFactsProduct): string {
  const en =
    typeof product.ingredients_text_en === 'string' ? product.ingredients_text_en.trim() : '';
  const primary =
    typeof product.ingredients_text === 'string' ? product.ingredients_text.trim() : '';
  if (en && !isMissingIngredientValue(en)) {
    return en;
  }
  if (primary && !isMissingIngredientValue(primary)) {
    return primary;
  }
  return en || primary;
}

function getProductNamesToScan(product: OpenFoodFactsProduct): string[] {
  const names: string[] = [];
  const en = typeof product.product_name_en === 'string' ? product.product_name_en.trim() : '';
  const primary = typeof product.product_name === 'string' ? product.product_name.trim() : '';
  if (en) names.push(en);
  if (primary && primary.toLowerCase() !== en.toLowerCase()) names.push(primary);
  return names;
}

interface SingleToken {
  raw: string;
  normalized: string;
  start: number;
  end: number;
}

function tokenizeText(text: string): SingleToken[] {
  const tokens: SingleToken[] = [];
  const regex = /[A-Za-z0-9|!]+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    tokens.push({
      raw: match[0],
      normalized: normalizeOcrHomoglyphs(match[0]),
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

/**
 * Helper used strictly for annotating table rows in the UI.
 * Full verdict matching ALWAYS runs inside `analyzeProductAllergens` on the full original text.
 */
export function findDirectAllergensInText(
  text: string,
  selectedAllergens: AllergenId[],
): Array<{ id: AllergenId; label: string; checkSource?: boolean }> {
  if (!text || selectedAllergens.length === 0) return [];
  const matched: Array<{ id: AllergenId; label: string; checkSource?: boolean }> = [];
  const tokens = tokenizeText(text);

  for (const allergenId of selectedAllergens) {
    const def = ALLERGEN_MAP.get(allergenId);
    if (!def) continue;

    const fpRanges = getFalsePositiveRanges(text, def.falsePositivePhrases);
    const exactRanges: Array<{ start: number; end: number }> = [];
    let found = false;

    for (const keyword of def.keywords) {
      const pattern = new RegExp(`(?<![a-zA-Z])${escapeRegex(keyword)}(?![a-zA-Z])`, 'gi');
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const start = match.index;
        const end = match.index + match[0].length;
        if (!isInsideRanges(start, end, fpRanges)) {
          found = true;
          exactRanges.push({ start, end });
        }
      }
    }

    // Bracketed sulphite codes like [223], (223)
    if (!found && def.id === 'sulphites') {
      BRACKETED_SULPHITE_CODE_REGEX.lastIndex = 0;
      if (BRACKETED_SULPHITE_CODE_REGEX.test(text)) {
        found = true;
      }
    }

    // Small OCR error tolerance for single-word keywords >= 5 chars (min 6 for pure-letter edits)
    if (!found) {
      const singleKeywords = def.keywords.filter(
        (kw) => !kw.includes(' ') && kw.length >= 5 && /^[a-z]+$/i.test(kw),
      );
      for (const token of tokens) {
        if (token.raw.length < 5 || isInsideRanges(token.start, token.end, fpRanges)) continue;
        if (FUZZY_SAFE_COLLISIONS.has(token.raw.toLowerCase())) continue;
        const rawLower = token.raw.toLowerCase();
        const hasHomoglyphChange = token.normalized !== rawLower;
        for (const kw of singleKeywords) {
          const kwLower = kw.toLowerCase();
          if (kwLower.length < 6 && !hasHomoglyphChange) continue;
          if (!hasHomoglyphChange && token.normalized === kwLower) continue;
          if (editDistanceBounded(token.normalized, kwLower, 1) <= 1) {
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }

    if (found) {
      matched.push({ id: def.id, label: def.label });
      continue;
    }

    // Check ambiguous "check source" terms (e.g. standalone lecithin / INS 322 for soy)
    if (def.checkSourceTerms) {
      for (const { term } of def.checkSourceTerms) {
        const isBracketed = term.startsWith('[') || term.startsWith('(');
        const pattern = isBracketed
          ? new RegExp(escapeRegex(term), 'gi')
          : new RegExp(`(?<![a-zA-Z])${escapeRegex(term)}(?![a-zA-Z])`, 'gi');
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(text)) !== null) {
          const start = match.index;
          const end = match.index + match[0].length;
          if (rangesOverlap(start, end, exactRanges)) continue;
          if (term === 'lecithin' && NON_SOY_LECITHIN_REGEX.test(text.slice(0, start))) {
            continue;
          }
          matched.push({ id: def.id, label: def.label, checkSource: true });
          found = true;
          break;
        }
        if (found) break;
      }
    }
  }

  return matched;
}

const SEVERITY_RANK: Record<'none' | 'check-source' | 'trace' | 'contains', number> = {
  none: 0,
  'check-source': 1,
  trace: 2,
  contains: 3,
};

function buildHighlightedSegments(text: string, spans: TextMatchSpan[]): HighlightSegment[] {
  if (!text) return [];
  if (spans.length === 0) return [{ text, severity: 'none' }];

  const len = text.length;
  const severityArr: Array<'none' | 'contains' | 'trace' | 'check-source'> = new Array(len).fill(
    'none',
  );
  const labelArr: Array<Set<string> | null> = new Array(len).fill(null);

  for (const span of spans) {
    for (let i = Math.max(0, span.start); i < Math.min(len, span.end); i++) {
      if (SEVERITY_RANK[span.severity] > SEVERITY_RANK[severityArr[i]]) {
        severityArr[i] = span.severity;
      }
      if (!labelArr[i]) labelArr[i] = new Set<string>();
      labelArr[i]!.add(span.allergenLabel);
    }
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  while (cursor < len) {
    const currentSeverity = severityArr[cursor];
    const currentLabels = labelArr[cursor] ? Array.from(labelArr[cursor]!).sort().join(',') : '';
    let end = cursor + 1;
    while (end < len) {
      const nextSeverity = severityArr[end];
      const nextLabels = labelArr[end] ? Array.from(labelArr[end]!).sort().join(',') : '';
      if (nextSeverity !== currentSeverity || nextLabels !== currentLabels) {
        break;
      }
      end++;
    }

    segments.push({
      text: text.slice(cursor, end),
      severity: currentSeverity,
      allergenLabels: labelArr[cursor] ? Array.from(labelArr[cursor]!).sort() : undefined,
    });
    cursor = end;
  }

  return segments;
}

export function analyzeProductAllergens(
  product: OpenFoodFactsProduct,
  selectedAllergens: AllergenId[],
): MatchAnalysis {
  const isPhotoEntry = product.code.startsWith('photo:');
  const ingredientTextUsed = pickIngredientsText(product);
  const missingIngredients = isMissingIngredientValue(ingredientTextUsed);
  const missingAllergensTag = !Array.isArray(product.allergens_tags);
  const missingTracesTag = !Array.isArray(product.traces_tags);
  const dataIncomplete = missingIngredients || missingAllergensTag || missingTracesTag;
  const textAppearsCutOff = !missingIngredients && doesTextAppearCutOff(ingredientTextUsed);

  const allergensTags = Array.from(
    new Set([
      ...(Array.isArray(product.allergens_tags) ? product.allergens_tags : []),
      ...(Array.isArray(product.allergens_hierarchy) ? product.allergens_hierarchy : []),
    ]),
  );
  const tracesTags = Array.from(
    new Set([
      ...(Array.isArray(product.traces_tags) ? product.traces_tags : []),
      ...(Array.isArray(product.traces_hierarchy) ? product.traces_hierarchy : []),
    ]),
  );
  const additiveTags = Array.isArray(product.additives_tags)
    ? product.additives_tags.map((t) => stripTagPrefix(t).toLowerCase()).filter(Boolean)
    : [];
  const productNames = getProductNamesToScan(product);

  // Additional ingredient/allergen strings scanned for safety without altering the display text
  const extraContainsTexts: string[] = [];
  if (
    typeof product.ingredients_text === 'string' &&
    product.ingredients_text.trim() &&
    product.ingredients_text.trim() !== ingredientTextUsed &&
    !isMissingIngredientValue(product.ingredients_text.trim())
  ) {
    extraContainsTexts.push(product.ingredients_text.trim());
  }
  if (
    typeof product.ingredients_text_en === 'string' &&
    product.ingredients_text_en.trim() &&
    product.ingredients_text_en.trim() !== ingredientTextUsed &&
    !isMissingIngredientValue(product.ingredients_text_en.trim())
  ) {
    extraContainsTexts.push(product.ingredients_text_en.trim());
  }
  if (typeof product.allergens_from_ingredients === 'string' && product.allergens_from_ingredients.trim()) {
    extraContainsTexts.push(product.allergens_from_ingredients.trim());
  }
  const extraTraceText =
    typeof product.traces_from_ingredients === 'string' && product.traces_from_ingredients.trim()
      ? product.traces_from_ingredients.trim()
      : '';

  if (selectedAllergens.length === 0) {
    return {
      verdict: 'caution',
      verdictTitle: 'Select your allergens first',
      verdictSummary:
        'Your allergy profile is empty. Choose the allergens you want to watch in Profile before relying on this check.',
      profileEmpty: true,
      missingIngredients,
      missingAllergensTag,
      missingTracesTag,
      dataIncomplete,
      textAppearsCutOff,
      containsFindings: [],
      traceFindings: [],
      checkSourceFindings: [],
      matchedContainsIds: [],
      matchedTraceIds: [],
      matchedCheckSourceIds: [],
      ingredientTextUsed,
      highlightedIngredients: ingredientTextUsed
        ? [{ text: ingredientTextUsed, severity: 'none' }]
        : [],
    };
  }

  const containsFindings: AllergenFinding[] = [];
  const traceFindings: AllergenFinding[] = [];
  const checkSourceFindings: AllergenFinding[] = [];
  const containsIds = new Set<AllergenId>();
  const traceIds = new Set<AllergenId>();
  const checkSourceIds = new Set<AllergenId>();
  const spans: TextMatchSpan[] = [];
  const traceRanges = getTraceRanges(ingredientTextUsed);
  const ingredientTokens = ingredientTextUsed ? tokenizeText(ingredientTextUsed) : [];

  for (const allergenId of selectedAllergens) {
    const def = ALLERGEN_MAP.get(allergenId);
    if (!def) continue;

    // 1. Check Open Food Facts declared allergens_tags
    for (const rawTag of allergensTags) {
      if (tagMatchesAllergen(rawTag, def.allergensTags)) {
        containsIds.add(def.id);
        containsFindings.push({
          allergenId: def.id,
          allergenLabel: def.label,
          severity: 'contains',
          source: 'allergens-tag',
          matchedTerm: stripTagPrefix(rawTag).replace(/-/g, ' '),
        });
        break;
      }
    }

    // 2. Check Open Food Facts declared traces_tags
    for (const rawTag of tracesTags) {
      if (tagMatchesAllergen(rawTag, def.tracesTags)) {
        traceIds.add(def.id);
        traceFindings.push({
          allergenId: def.id,
          allergenLabel: def.label,
          severity: 'trace',
          source: 'traces-tag',
          matchedTerm: stripTagPrefix(rawTag).replace(/-/g, ' '),
        });
        break;
      }
    }

    // 2b. Check Open Food Facts additives_tags against bundled E/INS allergen map
    if (additiveTags.length > 0 && def.additiveCodes && def.additiveCodes.length > 0) {
      const codeSet = new Set(def.additiveCodes.map((c) => c.toLowerCase()));
      for (const additiveCode of additiveTags) {
        if (codeSet.has(additiveCode)) {
          containsIds.add(def.id);
          containsFindings.push({
            allergenId: def.id,
            allergenLabel: def.label,
            severity: 'contains',
            source: 'allergens-tag',
            matchedTerm: additiveCode.toUpperCase(),
          });
          break;
        }
      }
    }

    // 2c. Check secondary ingredient / allergen-from-ingredients strings (union safety)
    for (const extraText of extraContainsTexts) {
      const fpRanges = getFalsePositiveRanges(extraText, def.falsePositivePhrases);
      for (const keyword of def.keywords) {
        const pattern = new RegExp(`(?<![a-zA-Z])${escapeRegex(keyword)}(?![a-zA-Z])`, 'gi');
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(extraText)) !== null) {
          if (isInsideRanges(match.index, match.index + match[0].length, fpRanges)) continue;
          containsIds.add(def.id);
          containsFindings.push({
            allergenId: def.id,
            allergenLabel: def.label,
            severity: 'contains',
            source: 'ingredients-text',
            matchedTerm: match[0],
          });
          break;
        }
        if (containsIds.has(def.id)) break;
      }
    }

    if (extraTraceText) {
      const fpRanges = getFalsePositiveRanges(extraTraceText, def.falsePositivePhrases);
      for (const keyword of def.keywords) {
        const pattern = new RegExp(`(?<![a-zA-Z])${escapeRegex(keyword)}(?![a-zA-Z])`, 'gi');
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(extraTraceText)) !== null) {
          if (isInsideRanges(match.index, match.index + match[0].length, fpRanges)) continue;
          traceIds.add(def.id);
          traceFindings.push({
            allergenId: def.id,
            allergenLabel: def.label,
            severity: 'trace',
            source: 'may-contain-text',
            matchedTerm: match[0],
          });
          break;
        }
        if (traceIds.has(def.id)) break;
      }
    }

    // 2d. Check ambiguous additive tags (e.g. e322 for soy, e441/e428 for fish)
    if (
      !containsIds.has(def.id) &&
      additiveTags.length > 0 &&
      def.checkSourceAdditiveCodes &&
      def.checkSourceAdditiveCodes.length > 0
    ) {
      for (const { code, note } of def.checkSourceAdditiveCodes) {
        const target = code.toLowerCase();
        if (additiveTags.includes(target)) {
          checkSourceIds.add(def.id);
          checkSourceFindings.push({
            allergenId: def.id,
            allergenLabel: def.label,
            severity: 'check-source',
            source: 'allergens-tag',
            matchedTerm: target.toUpperCase(),
            note,
          });
          break;
        }
      }
    }

    // 3. Deterministic whole-word scan of product name (catches allergens stated only in the name)
    const seenNameTerms = new Set<string>();
    for (const productName of productNames) {
      const fpRanges = getFalsePositiveRanges(productName, def.falsePositivePhrases);
      for (const keyword of def.keywords) {
        const pattern = new RegExp(`(?<![a-zA-Z])${escapeRegex(keyword)}(?![a-zA-Z])`, 'gi');
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(productName)) !== null) {
          const start = match.index;
          const end = match.index + match[0].length;
          if (isInsideRanges(start, end, fpRanges)) {
            continue;
          }
          const matchedText = match[0];
          const normalizedTerm = matchedText.toLowerCase();
          containsIds.add(def.id);
          if (!seenNameTerms.has(normalizedTerm)) {
            seenNameTerms.add(normalizedTerm);
            containsFindings.push({
              allergenId: def.id,
              allergenLabel: def.label,
              severity: 'contains',
              source: 'product-name',
              matchedTerm: matchedText,
            });
          }
        }
      }
    }

    // 4. Deterministic whole-word scan of full original ingredients_text
    if (ingredientTextUsed) {
      const fpRanges = getFalsePositiveRanges(ingredientTextUsed, def.falsePositivePhrases);
      const matchedRangesForAllergen: Array<{ start: number; end: number }> = [];
      const seenContainsTerms = new Set<string>();
      const seenTraceTerms = new Set<string>();
      const seenCheckSourceTerms = new Set<string>();

      const recordIngredientMatch = (
        start: number,
        end: number,
        matchedText: string,
        fuzzyMatch = false,
      ) => {
        const inTraceClause = isInsideRanges(start, end, traceRanges);
        const normalizedTerm = matchedText.toLowerCase();
        matchedRangesForAllergen.push({ start, end });

        spans.push({
          start,
          end,
          allergenId: def.id,
          allergenLabel: def.label,
          severity: inTraceClause ? 'trace' : 'contains',
          term: matchedText,
        });

        if (inTraceClause) {
          traceIds.add(def.id);
          if (!seenTraceTerms.has(normalizedTerm)) {
            seenTraceTerms.add(normalizedTerm);
            traceFindings.push({
              allergenId: def.id,
              allergenLabel: def.label,
              severity: 'trace',
              source: 'may-contain-text',
              matchedTerm: matchedText,
              fuzzyMatch: fuzzyMatch || undefined,
            });
          }
        } else {
          containsIds.add(def.id);
          if (!seenContainsTerms.has(normalizedTerm)) {
            seenContainsTerms.add(normalizedTerm);
            containsFindings.push({
              allergenId: def.id,
              allergenLabel: def.label,
              severity: 'contains',
              source: 'ingredients-text',
              matchedTerm: matchedText,
              fuzzyMatch: fuzzyMatch || undefined,
            });
          }
        }
      };

      // 4a. Exact keywords
      for (const keyword of def.keywords) {
        const pattern = new RegExp(`(?<![a-zA-Z])${escapeRegex(keyword)}(?![a-zA-Z])`, 'gi');
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(ingredientTextUsed)) !== null) {
          const start = match.index;
          const end = match.index + match[0].length;
          if (isInsideRanges(start, end, fpRanges)) {
            continue;
          }
          recordIngredientMatch(start, end, match[0], false);
        }
      }

      // 4b. Bracketed sulphite additive codes like [223], (223), {223}
      if (def.id === 'sulphites') {
        BRACKETED_SULPHITE_CODE_REGEX.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = BRACKETED_SULPHITE_CODE_REGEX.exec(ingredientTextUsed)) !== null) {
          const start = match.index;
          const end = match.index + match[0].length;
          if (rangesOverlap(start, end, matchedRangesForAllergen)) continue;
          recordIngredientMatch(start, end, match[0], false);
        }
      }

      // 4c. Small OCR-error tolerant matching (Damerau-Levenshtein <= 1 & homoglyph normalization)
      const singleKeywords = def.keywords.filter(
        (kw) => !kw.includes(' ') && kw.length >= 5 && /^[a-z]+$/i.test(kw),
      );
      if (singleKeywords.length > 0) {
        for (const token of ingredientTokens) {
          if (token.raw.length < 5) continue;
          if (isInsideRanges(token.start, token.end, fpRanges)) continue;
          if (rangesOverlap(token.start, token.end, matchedRangesForAllergen)) continue;
          const rawLower = token.raw.toLowerCase();
          if (FUZZY_SAFE_COLLISIONS.has(rawLower)) continue;
          const hasHomoglyphChange = token.normalized !== rawLower;

          for (const kw of singleKeywords) {
            const kwLower = kw.toLowerCase();
            // Pure-letter fuzzy edits require length >= 6 to avoid false positives;
            // OCR digit/symbol homoglyphs (e.g. WH3AT, CASHEVV) work at length >= 5.
            if (kwLower.length < 6 && !hasHomoglyphChange) continue;
            // Skip if normalized equals a DIFFERENT allergen's exact keyword (e.g. butter/casein)
            if (hasHomoglyphChange && token.normalized === kwLower) {
              recordIngredientMatch(token.start, token.end, token.raw, true);
              break;
            }
            if (
              token.normalized !== kwLower &&
              editDistanceBounded(token.normalized, kwLower, 1) <= 1
            ) {
              recordIngredientMatch(token.start, token.end, token.raw, true);
              break;
            }
          }
        }
      }

      // 4d. Ambiguous "check source" terms (e.g. standalone lecithin / INS 322 for soy)
      if (def.checkSourceTerms && def.checkSourceTerms.length > 0) {
        for (const { term, note } of def.checkSourceTerms) {
          const isBracketed = term.startsWith('[') || term.startsWith('(');
          const pattern = isBracketed
            ? new RegExp(escapeRegex(term), 'gi')
            : new RegExp(`(?<![a-zA-Z])${escapeRegex(term)}(?![a-zA-Z])`, 'gi');
          let match: RegExpExecArray | null;
          while ((match = pattern.exec(ingredientTextUsed)) !== null) {
            const start = match.index;
            const end = match.index + match[0].length;
            if (rangesOverlap(start, end, matchedRangesForAllergen)) continue;
            if (isInsideRanges(start, end, fpRanges)) continue;
            if (term === 'lecithin' && NON_SOY_LECITHIN_REGEX.test(ingredientTextUsed.slice(0, start))) {
              continue;
            }
            const matchedText = match[0];
            const normalizedTerm = matchedText.toLowerCase();
            checkSourceIds.add(def.id);
            spans.push({
              start,
              end,
              allergenId: def.id,
              allergenLabel: def.label,
              severity: 'check-source',
              term: matchedText,
            });
            if (!seenCheckSourceTerms.has(normalizedTerm)) {
              seenCheckSourceTerms.add(normalizedTerm);
              checkSourceFindings.push({
                allergenId: def.id,
                allergenLabel: def.label,
                severity: 'check-source',
                source: isInsideRanges(start, end, traceRanges)
                  ? 'may-contain-text'
                  : 'ingredients-text',
                matchedTerm: matchedText,
                note,
              });
            }
          }
        }
      }
    }
  }

  const matchedContainsIds = Array.from(containsIds);
  const matchedTraceIds = Array.from(traceIds).filter((id) => !containsIds.has(id));
  const matchedCheckSourceIds = Array.from(checkSourceIds).filter(
    (id) => !containsIds.has(id) && !traceIds.has(id),
  );
  const highlightedIngredients = buildHighlightedSegments(ingredientTextUsed, spans);

  if (matchedContainsIds.length > 0) {
    const names = matchedContainsIds
      .map((id) => ALLERGEN_MAP.get(id)?.label || id)
      .join(', ');
    return {
      verdict: 'contains',
      verdictTitle: 'Contains selected allergen',
      verdictSummary: `Matched in product data: ${names}. Check the ingredient table and details below, and verify the physical label.`,
      profileEmpty: false,
      missingIngredients,
      missingAllergensTag,
      missingTracesTag,
      dataIncomplete,
      textAppearsCutOff,
      containsFindings,
      traceFindings,
      checkSourceFindings,
      matchedContainsIds,
      matchedTraceIds,
      matchedCheckSourceIds,
      ingredientTextUsed,
      highlightedIngredients,
    };
  }

  if (matchedTraceIds.length > 0 || matchedCheckSourceIds.length > 0 || (isPhotoEntry ? missingIngredients : dataIncomplete)) {
    const reasons: string[] = [];
    if (matchedTraceIds.length > 0) {
      const names = matchedTraceIds
        .map((id) => ALLERGEN_MAP.get(id)?.label || id)
        .join(', ');
      reasons.push(`May contain traces of ${names}`);
    }
    if (matchedCheckSourceIds.length > 0) {
      const names = matchedCheckSourceIds
        .map((id) => ALLERGEN_MAP.get(id)?.label || id)
        .join(', ');
      reasons.push(`Check source for ${names} (e.g. lecithin / INS 322 may be soy-derived)`);
    }

    if (!isPhotoEntry) {
      const missingParts: string[] = [];
      if (missingIngredients) missingParts.push('ingredient list');
      if (missingAllergensTag) missingParts.push('allergen tags');
      if (missingTracesTag) missingParts.push('trace tags');

      if (missingParts.length > 0) {
        const formattedMissing =
          missingParts.length === 1
            ? `${missingParts[0]} is missing`
            : missingParts.length === 2
              ? `${missingParts[0]} and ${missingParts[1]} are missing`
              : `${missingParts[0]}, ${missingParts[1]}, and ${missingParts[2]} are missing`;
        reasons.push(
          `${formattedMissing.charAt(0).toUpperCase()}${formattedMissing.slice(1)} from Open Food Facts`,
        );
      }
    } else if (missingIngredients) {
      reasons.push("Couldn't read the ingredients, please retake");
    }

    const title =
      matchedTraceIds.length > 0
        ? 'May contain traces'
        : matchedCheckSourceIds.length > 0
          ? 'Check ingredient source'
          : isPhotoEntry
            ? "Couldn't read the ingredients, please retake."
            : 'Data missing or incomplete';

    return {
      verdict: 'caution',
      verdictTitle: title,
      verdictSummary: `${reasons.join('. ')}. Missing data does not mean an allergen is absent — read the physical package label.`,
      profileEmpty: false,
      missingIngredients,
      missingAllergensTag,
      missingTracesTag,
      dataIncomplete,
      textAppearsCutOff,
      containsFindings,
      traceFindings,
      checkSourceFindings,
      matchedContainsIds,
      matchedTraceIds,
      matchedCheckSourceIds,
      ingredientTextUsed,
      highlightedIngredients,
    };
  }

  if (isPhotoEntry) {
    return {
      verdict: 'check-label',
      verdictTitle: 'No listed allergens detected in the scanned text. Check the printed label.',
      verdictSummary:
        'OCR can miss small or curved print. Always verify every ingredient on the physical package before consuming.',
      profileEmpty: false,
      missingIngredients,
      missingAllergensTag,
      missingTracesTag,
      dataIncomplete,
      textAppearsCutOff,
      containsFindings,
      traceFindings,
      checkSourceFindings,
      matchedContainsIds,
      matchedTraceIds,
      matchedCheckSourceIds,
      ingredientTextUsed,
      highlightedIngredients,
    };
  }

  return {
    verdict: 'check-label',
    verdictTitle: 'No selected allergen listed — check the label',
    verdictSummary:
      'None of your selected allergens were found in the Open Food Facts data for this item. Always confirm on the physical package before consuming.',
    profileEmpty: false,
    missingIngredients,
    missingAllergensTag,
    missingTracesTag,
    dataIncomplete,
    textAppearsCutOff,
    containsFindings,
    traceFindings,
    checkSourceFindings,
    matchedContainsIds,
    matchedTraceIds,
    matchedCheckSourceIds,
    ingredientTextUsed,
    highlightedIngredients,
  };
}
