import { ALLERGEN_MAP, normalizeTagSlug, stripTagPrefix } from '../data/allergens';
import {
  AllergenFinding,
  AllergenId,
  HighlightSegment,
  MatchAnalysis,
  OpenFoodFactsProduct,
} from '../types/product';

interface TextMatchSpan {
  start: number;
  end: number;
  allergenId: AllergenId;
  allergenLabel: string;
  severity: 'contains' | 'trace';
  term: string;
}

const TRACE_CLAUSE_REGEX =
  /\b(?:may contain|traces of|possible traces|manufactured (?:in|on)|processed (?:in|on)|produced (?:in|on)|packed (?:in|on)|handled (?:in|on)|shared equipment|shared facility|cross[- ]?contact|made (?:in|on) (?:a |an )?(?:facility|equipment|line)|facility that (?:processes|handles))\b[^.;\n]*/gi;

const PLACEHOLDER_INGREDIENTS = new Set(['unknown', 'n/a', 'na', 'none', 'unavailable']);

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

/**
 * Helper used strictly for annotating table rows in the UI.
 * Full verdict matching ALWAYS runs inside `analyzeProductAllergens` on the full original text.
 */
export function findDirectAllergensInText(
  text: string,
  selectedAllergens: AllergenId[],
): Array<{ id: AllergenId; label: string }> {
  if (!text || selectedAllergens.length === 0) return [];
  const matched: Array<{ id: AllergenId; label: string }> = [];

  for (const allergenId of selectedAllergens) {
    const def = ALLERGEN_MAP.get(allergenId);
    if (!def) continue;

    const fpRanges = getFalsePositiveRanges(text, def.falsePositivePhrases);
    let found = false;

    for (const keyword of def.keywords) {
      const pattern = new RegExp(`(?<![a-zA-Z])${escapeRegex(keyword)}(?![a-zA-Z])`, 'gi');
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const start = match.index;
        const end = match.index + match[0].length;
        if (!isInsideRanges(start, end, fpRanges)) {
          found = true;
          break;
        }
      }
      if (found) break;
    }

    if (found) {
      matched.push({ id: def.id, label: def.label });
    }
  }

  return matched;
}

function buildHighlightedSegments(text: string, spans: TextMatchSpan[]): HighlightSegment[] {
  if (!text) return [];
  if (spans.length === 0) return [{ text, severity: 'none' }];

  const len = text.length;
  const severityArr: Array<'none' | 'contains' | 'trace'> = new Array(len).fill('none');
  const labelArr: Array<Set<string> | null> = new Array(len).fill(null);

  for (const span of spans) {
    for (let i = Math.max(0, span.start); i < Math.min(len, span.end); i++) {
      if (span.severity === 'contains' || severityArr[i] === 'none') {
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
  const ingredientTextUsed = pickIngredientsText(product);
  const missingIngredients = isMissingIngredientValue(ingredientTextUsed);
  const missingAllergensTag = !Array.isArray(product.allergens_tags);
  const missingTracesTag = !Array.isArray(product.traces_tags);
  const dataIncomplete = missingIngredients || missingAllergensTag || missingTracesTag;

  const allergensTags = Array.isArray(product.allergens_tags) ? product.allergens_tags : [];
  const tracesTags = Array.isArray(product.traces_tags) ? product.traces_tags : [];
  const productNames = getProductNamesToScan(product);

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
      containsFindings: [],
      traceFindings: [],
      matchedContainsIds: [],
      matchedTraceIds: [],
      ingredientTextUsed,
      highlightedIngredients: ingredientTextUsed
        ? [{ text: ingredientTextUsed, severity: 'none' }]
        : [],
    };
  }

  const containsFindings: AllergenFinding[] = [];
  const traceFindings: AllergenFinding[] = [];
  const containsIds = new Set<AllergenId>();
  const traceIds = new Set<AllergenId>();
  const spans: TextMatchSpan[] = [];
  const traceRanges = getTraceRanges(ingredientTextUsed);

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
      const seenContainsTerms = new Set<string>();
      const seenTraceTerms = new Set<string>();

      for (const keyword of def.keywords) {
        const pattern = new RegExp(`(?<![a-zA-Z])${escapeRegex(keyword)}(?![a-zA-Z])`, 'gi');
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(ingredientTextUsed)) !== null) {
          const start = match.index;
          const end = match.index + match[0].length;
          if (isInsideRanges(start, end, fpRanges)) {
            continue;
          }

          const inTraceClause = isInsideRanges(start, end, traceRanges);
          const matchedText = match[0];
          const normalizedTerm = matchedText.toLowerCase();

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
              });
            }
          }
        }
      }
    }
  }

  const matchedContainsIds = Array.from(containsIds);
  const matchedTraceIds = Array.from(traceIds).filter((id) => !containsIds.has(id));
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
      containsFindings,
      traceFindings,
      matchedContainsIds,
      matchedTraceIds,
      ingredientTextUsed,
      highlightedIngredients,
    };
  }

  if (matchedTraceIds.length > 0 || dataIncomplete) {
    const reasons: string[] = [];
    if (matchedTraceIds.length > 0) {
      const names = matchedTraceIds
        .map((id) => ALLERGEN_MAP.get(id)?.label || id)
        .join(', ');
      reasons.push(`May contain traces of ${names}`);
    }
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

    const title =
      matchedTraceIds.length > 0 ? 'May contain traces' : 'Data missing or incomplete';

    return {
      verdict: 'caution',
      verdictTitle: title,
      verdictSummary: `${reasons.join('. ')}. Missing data does not mean an allergen is absent — read the physical package label.`,
      profileEmpty: false,
      missingIngredients,
      missingAllergensTag,
      missingTracesTag,
      dataIncomplete,
      containsFindings,
      traceFindings,
      matchedContainsIds,
      matchedTraceIds,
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
    containsFindings,
    traceFindings,
    matchedContainsIds,
    matchedTraceIds,
    ingredientTextUsed,
    highlightedIngredients,
  };
}
