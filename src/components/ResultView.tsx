import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  ImagePlus,
  Package,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { ALLERGEN_MAP, formatAdditiveLabel, formatTagLabel, normalizeTagSlug } from '../data/allergens';
import {
  AllergenFinding,
  AllergenId,
  MatchAnalysis,
  OpenFoodFactsProduct,
  VerdictLevel,
} from '../types/product';
import { findDirectAllergensInText } from '../utils/matchAllergens';
import { getOpenFoodFactsProductUrl } from '../utils/openFoodFacts';
import { parseIngredientsText } from '../utils/parseIngredients';
import { NutritionIntake } from './NutritionIntake';

interface ResultViewProps {
  product: OpenFoodFactsProduct;
  analysis: MatchAnalysis;
  selectedAllergens: AllergenId[];
  selectedCount: number;
  onOpenProfile: () => void;
  onAddPhoto: () => void;
}

const VERDICT_STYLES: Record<
  VerdictLevel,
  {
    container: string;
    iconWrap: string;
    title: string;
    summary: string;
    pillActive: string;
    pillIdle: string;
    Icon: typeof ShieldAlert;
    label: string;
  }
> = {
  contains: {
    container: 'border-red-200 bg-red-50',
    iconWrap: 'bg-red-700 text-white',
    title: 'text-red-950',
    summary: 'text-red-900',
    pillActive: 'border-red-950 bg-red-950 text-white',
    pillIdle: 'border-red-200 bg-white text-red-950 hover:border-red-400',
    Icon: ShieldAlert,
    label: 'Allergen alert',
  },
  caution: {
    container: 'border-amber-200 bg-amber-50',
    iconWrap: 'bg-amber-700 text-white',
    title: 'text-amber-950',
    summary: 'text-amber-900',
    pillActive: 'border-amber-950 bg-amber-950 text-white',
    pillIdle: 'border-amber-200 bg-white text-amber-950 hover:border-amber-400',
    Icon: AlertTriangle,
    label: 'Caution',
  },
  'check-label': {
    container: 'border-slate-300 bg-slate-100',
    iconWrap: 'bg-slate-700 text-white',
    title: 'text-slate-900',
    summary: 'text-slate-700',
    pillActive: 'border-lc-text bg-lc-text text-white',
    pillIdle: 'border-lc-line bg-white text-lc-text hover:border-lc-primary/50',
    Icon: Eye,
    label: 'Check label',
  },
};

const SOURCE_LABELS: Record<AllergenFinding['source'], string> = {
  'allergens-tag': 'database allergen tag',
  'product-name': 'product name',
  'ingredients-text': 'ingredient list',
  'traces-tag': 'declared trace tag',
  'may-contain-text': 'may contain statement',
};

function describeAllergenWhere(
  allergenId: AllergenId,
  containsFindings: AllergenFinding[],
  traceFindings: AllergenFinding[],
  checkSourceFindings: AllergenFinding[],
): string {
  const c = containsFindings.filter((f) => f.allergenId === allergenId);
  const t = traceFindings.filter((f) => f.allergenId === allergenId);
  const cs = checkSourceFindings.filter((f) => f.allergenId === allergenId);

  const parts: string[] = [];
  if (c.length > 0) {
    const terms = Array.from(new Set(c.map((f) => `“${f.matchedTerm}”`))).join(', ');
    const sources = Array.from(new Set(c.map((f) => SOURCE_LABELS[f.source]))).join(' and in the ');
    parts.push(`Found in ${terms} (${sources}).`);
  }
  if (t.length > 0) {
    const terms = Array.from(new Set(t.map((f) => `“${f.matchedTerm}”`))).join(', ');
    parts.push(`May contain traces via ${terms}.`);
  }
  if (cs.length > 0) {
    const terms = Array.from(new Set(cs.map((f) => `“${f.matchedTerm}”`))).join(', ');
    const note = cs[0].note ? ` — ${cs[0].note}` : '';
    parts.push(`Check source for ${terms}${note}.`);
  }
  return parts.join(' ');
}

export function ResultView({
  product,
  analysis,
  selectedAllergens,
  selectedCount,
  onOpenProfile,
  onAddPhoto,
}: ResultViewProps) {
  const reduceMotion = useReducedMotion();
  const [imageFailed, setImageFailed] = useState(false);
  const [activeAllergenId, setActiveAllergenId] = useState<AllergenId | null>(null);

  useEffect(() => {
    setImageFailed(false);
    setActiveAllergenId(null);
  }, [product.code, product.image_url]);

  const verdictStyle = VERDICT_STYLES[analysis.verdict];
  const VerdictIcon = verdictStyle.Icon;

  const displayName =
    product.product_name_en?.trim() || product.product_name?.trim() || 'Unnamed product';
  const brand = product.brands?.split(',')[0]?.trim();
  const quantity = product.quantity?.trim();
  const isPhotoEntry = product.code.startsWith('photo:');
  const offUrl = getOpenFoodFactsProductUrl(product.code);

  const declaredAllergens = Array.isArray(product.allergens_tags)
    ? product.allergens_tags.map(formatTagLabel).filter(Boolean)
    : null;
  const declaredTraces = Array.isArray(product.traces_tags)
    ? product.traces_tags.map(formatTagLabel).filter(Boolean)
    : null;
  const additives = Array.isArray(product.additives_tags)
    ? product.additives_tags.map(formatAdditiveLabel).filter(Boolean)
    : [];

  const uniqueContainsFindings = deduplicateFindings(analysis.containsFindings);
  const uniqueTraceFindings = deduplicateFindings(analysis.traceFindings);
  const uniqueCheckSourceFindings = deduplicateFindings(analysis.checkSourceFindings);

  // Pills inside the hero verdict card (matching the redesign!)
  const matchedAllergenPills = useMemo(() => {
    const ids = Array.from(
      new Set([
        ...analysis.matchedContainsIds,
        ...analysis.matchedTraceIds,
        ...analysis.matchedCheckSourceIds,
      ]),
    );
    return ids.map((id) => ({
      id,
      label: ALLERGEN_MAP.get(id)?.label || id,
      isContains: analysis.matchedContainsIds.includes(id),
    }));
  }, [
    analysis.matchedContainsIds,
    analysis.matchedTraceIds,
    analysis.matchedCheckSourceIds,
  ]);

  // "Also listed, not in your selection" from Open Food Facts tags
  const otherListedAllergens = useMemo(() => {
    if (!Array.isArray(product.allergens_tags) || product.allergens_tags.length === 0) return [];
    const selectedSlugs = new Set<string>();
    for (const id of selectedAllergens) {
      const def = ALLERGEN_MAP.get(id);
      if (def) {
        def.allergensTags.forEach((slug) => selectedSlugs.add(slug));
      }
    }
    const labels = new Set<string>();
    for (const rawTag of product.allergens_tags) {
      const slug = normalizeTagSlug(rawTag);
      if (!slug || selectedSlugs.has(slug)) continue;
      const formatted = formatTagLabel(rawTag);
      if (formatted) labels.add(formatted.toLowerCase());
    }
    return Array.from(labels);
  }, [product.allergens_tags, selectedAllergens]);

  const parsedIngredients = parseIngredientsText(analysis.ingredientTextUsed);
  const beforeHeadingMatches = parsedIngredients.textBeforeHeading
    ? findDirectAllergensInText(parsedIngredients.textBeforeHeading, selectedAllergens)
    : [];

  const activeWhyText = activeAllergenId
    ? describeAllergenWhere(
        activeAllergenId,
        uniqueContainsFindings,
        uniqueTraceFindings,
        uniqueCheckSourceFindings,
      )
    : '';

  return (
    <article className="space-y-4" aria-live="polite">
      {/* Verdict Hero Card — animated interactive allergen pills + product photo */}
      <section className={`rounded-[20px] border p-5 sm:p-6 space-y-4 ${verdictStyle.container}`}>
        <div className="flex items-start gap-4">
          {/* Product Image */}
          <div className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-2xl border border-black/10 bg-white flex items-center justify-center shadow-xs">
            {product.image_url && !imageFailed ? (
              <img
                src={product.image_url}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="h-full w-full object-contain p-1"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-0.5 text-lc-muted p-1 text-center">
                <Package className="w-5 h-5" aria-hidden="true" />
                <span className="text-[9px] leading-tight">No photo</span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${verdictStyle.iconWrap}`}
              >
                <VerdictIcon className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <p className={`text-xs font-bold tracking-wide ${verdictStyle.summary}`}>
                {verdictStyle.label}
                {!analysis.profileEmpty && (
                  <>
                    {' '}
                    · {selectedCount} {selectedCount === 1 ? 'allergen' : 'allergens'} checked
                  </>
                )}
              </p>
            </div>

            <h2
              className={`font-display text-2xl sm:text-[1.9rem] font-extrabold leading-[1.12] tracking-tight text-balance ${verdictStyle.title}`}
            >
              {analysis.verdictTitle}
            </h2>

            <p className={`text-sm font-medium leading-snug ${verdictStyle.summary}`}>
              {isPhotoEntry ? (
                <>
                  {displayName} · Scanned label photo
                </>
              ) : (
                <>
                  {[displayName, brand, quantity].filter(Boolean).join(', ')}
                </>
              )}
            </p>
          </div>
        </div>

        {/* Summary line when there are no interactive pills */}
        {matchedAllergenPills.length === 0 && (
          <p className={`text-sm leading-relaxed ${verdictStyle.summary}`}>
            {analysis.verdictSummary}
          </p>
        )}

        {/* Interactive Allergen Pills + animated "why" line */}
        {matchedAllergenPills.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap gap-2">
              {matchedAllergenPills.map((pill) => {
                const isPressed = activeAllergenId === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={isPressed}
                    onClick={() => setActiveAllergenId(isPressed ? null : pill.id)}
                    className={`min-h-[38px] px-4 py-1.5 rounded-full border text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary focus-visible:ring-offset-2 ${
                      isPressed ? verdictStyle.pillActive : verdictStyle.pillIdle
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <motion.p
              key={activeAllergenId ?? 'prompt'}
              initial={reduceMotion ? false : { opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              aria-live="polite"
              className={`text-sm font-semibold leading-snug ${verdictStyle.title}`}
            >
              {activeAllergenId
                ? activeWhyText
                : 'Tap an allergen to see where it was found.'}
            </motion.p>
          </div>
        )}

        {/* Other allergens listed in Open Food Facts outside the user's selection */}
        {otherListedAllergens.length > 0 && (
          <p className={`text-xs leading-relaxed ${verdictStyle.summary}`}>
            Also listed, not in your selection: {otherListedAllergens.join(', ')}.
          </p>
        )}

        {/* Meta links */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          {!isPhotoEntry ? (
            <div className={`flex items-center gap-3 ${verdictStyle.summary}`}>
              <span className="font-mono tabular-nums opacity-85">{product.code}</span>
              <a
                href={offUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-4 hover:opacity-80"
              >
                View on Open Food Facts
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          ) : (
            <span className={verdictStyle.summary}>
              Not from Open Food Facts — always verify on the pack.
            </span>
          )}

          {analysis.profileEmpty && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-lc-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-lc-primary-hover transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              Set up allergy profile
            </button>
          )}
        </div>
      </section>

      {/* Cut-off text warning */}
      {analysis.textAppearsCutOff && (
        <div
          role="alert"
          className="rounded-[20px] border border-amber-300 bg-amber-50 px-5 py-3.5 flex items-start gap-2.5 text-xs text-amber-950"
        >
          <AlertTriangle
            className="w-4 h-4 shrink-0 text-amber-700 mt-0.5"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <span className="font-bold">Text looks cut off</span> — some ingredients may be
            missing. Check the full printed label before eating.
          </p>
        </div>
      )}

      {/* Separate Contains / May contain / Check source details */}
      {(uniqueContainsFindings.length > 0 ||
        uniqueTraceFindings.length > 0 ||
        uniqueCheckSourceFindings.length > 0) && (
        <section
          aria-labelledby="matches-heading"
          className="rounded-[20px] border border-lc-line bg-lc-card p-5 space-y-3"
        >
          <h3 id="matches-heading" className="font-display text-base font-extrabold text-lc-text">
            Match details
          </h3>

          {uniqueContainsFindings.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-red-800">
                Contains
              </h4>
              <ul className="divide-y divide-red-100 rounded-xl border border-red-200 bg-red-50/50 px-3.5">
                {uniqueContainsFindings.map((finding, idx) => (
                  <li
                    key={`c-${finding.allergenId}-${finding.source}-${finding.matchedTerm}-${idx}`}
                    className="py-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-red-900">{finding.allergenLabel}</span>
                      <span className="text-red-400 mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-lc-text font-medium">“{finding.matchedTerm}”</span>
                      {finding.fuzzyMatch && (
                        <span className="ml-1.5 text-[10px] font-semibold text-red-700">
                          (fuzzy OCR match)
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-red-800 whitespace-nowrap shrink-0 font-semibold capitalize">
                      {SOURCE_LABELS[finding.source]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {uniqueTraceFindings.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
                May contain
              </h4>
              <ul className="divide-y divide-amber-100 rounded-xl border border-amber-200 bg-amber-50/60 px-3.5">
                {uniqueTraceFindings.map((finding, idx) => (
                  <li
                    key={`t-${finding.allergenId}-${finding.source}-${finding.matchedTerm}-${idx}`}
                    className="py-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-amber-900">{finding.allergenLabel}</span>
                      <span className="text-amber-400 mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-lc-text font-medium">“{finding.matchedTerm}”</span>
                      {finding.fuzzyMatch && (
                        <span className="ml-1.5 text-[10px] font-semibold text-amber-700">
                          (fuzzy OCR match)
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-amber-800 whitespace-nowrap shrink-0 font-semibold capitalize">
                      {SOURCE_LABELS[finding.source]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {uniqueCheckSourceFindings.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
                Check source
              </h4>
              <ul className="divide-y divide-amber-100 rounded-xl border border-amber-200 bg-amber-50/40 px-3.5">
                {uniqueCheckSourceFindings.map((finding, idx) => (
                  <li
                    key={`cs-${finding.allergenId}-${finding.source}-${finding.matchedTerm}-${idx}`}
                    className="py-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-amber-900">{finding.allergenLabel}</span>
                      <span className="text-amber-400 mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-lc-text font-medium">“{finding.matchedTerm}”</span>
                    </div>
                    <span className="text-xs text-amber-800 font-semibold">
                      {finding.note || 'Check source'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Nutri-Score + Portion Picker + Sugar Cubes + Animated Nutrient Bars (barcode lookups) */}
      {!isPhotoEntry && (
        <NutritionIntake product={product} allergenVerdict={analysis.verdict} />
      )}

      {/* Ingredients + Database Tags Card */}
      <section
        aria-labelledby="ingredients-heading"
        className="rounded-[20px] border border-lc-line bg-lc-card p-5 space-y-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3
            id="ingredients-heading"
            className="font-display text-lg font-extrabold tracking-tight text-lc-text"
          >
            Ingredients
            {parsedIngredients.ingredients.length > 0
              ? ` (${parsedIngredients.ingredients.length})`
              : ''}
          </h3>
        </div>

        {analysis.missingIngredients ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 space-y-3 text-sm text-amber-950 leading-relaxed">
            <p>
              {isPhotoEntry
                ? "Couldn't read the ingredients, please retake."
                : 'No ingredient list is recorded for this product in Open Food Facts. Always read the ingredient panel printed on the package before consuming.'}
            </p>
            <button
              type="button"
              onClick={onAddPhoto}
              className="min-h-[42px] px-4 py-2 rounded-full border border-lc-line bg-white text-xs font-semibold text-lc-text inline-flex items-center gap-1.5 hover:bg-lc-highlight/60 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-lc-primary" aria-hidden="true" />
              {isPhotoEntry ? 'Retake photo' : 'Add ingredient photo'}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Highlighted Ingredient Paragraph (matching the redesign!) */}
            <p className="text-sm leading-relaxed text-lc-text break-words [overflow-wrap:anywhere]">
              {analysis.highlightedIngredients.map((seg, idx) => {
                if (seg.severity === 'contains') {
                  return (
                    <mark
                      key={idx}
                      title={`Matched: ${seg.allergenLabels?.join(', ')}`}
                      className="rounded bg-red-100 px-1 py-0.5 text-red-950 font-semibold"
                    >
                      {seg.text}
                    </mark>
                  );
                }
                if (seg.severity === 'trace' || seg.severity === 'check-source') {
                  return (
                    <mark
                      key={idx}
                      title={
                        seg.severity === 'check-source'
                          ? `Check source: ${seg.allergenLabels?.join(', ')}`
                          : `Possible trace: ${seg.allergenLabels?.join(', ')}`
                      }
                      className="rounded bg-amber-100 px-1 py-0.5 text-amber-950 font-semibold"
                    >
                      {seg.text}
                    </mark>
                  );
                }
                return <span key={idx}>{seg.text}</span>;
              })}
            </p>

            {/* Separate amber box for "may contain" / cross-contact statements */}
            {parsedIngredients.precautionaryStatements.length > 0 && (
              <div
                role="note"
                aria-label="May contain and shared-equipment warnings"
                className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 flex items-start gap-2.5 text-amber-950"
              >
                <AlertTriangle
                  className="w-4 h-4 shrink-0 text-amber-700 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1 text-xs">
                  <p className="font-bold text-amber-900">May contain / cross-contact</p>
                  {parsedIngredients.precautionaryStatements.map((statement, idx) => (
                    <p key={idx} className="leading-relaxed break-words">
                      {statement}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* Matches appearing before INGREDIENTS heading */}
            {beforeHeadingMatches.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-950 leading-relaxed break-words"
              >
                <span className="font-bold">Also matched before “INGREDIENTS”:</span>{' '}
                {beforeHeadingMatches.map((m) => m.label).join(', ')} (“
                {parsedIngredients.textBeforeHeading}”)
              </div>
            )}

            {/* Expandable Ingredient-by-Ingredient Table */}
            {parsedIngredients.ingredients.length > 0 && (
              <details className="border-t border-lc-line pt-3">
                <summary className="cursor-pointer text-sm font-semibold text-lc-text hover:text-lc-primary transition-colors select-none">
                  View as numbered table
                </summary>
                <div className="mt-3 overflow-hidden rounded-xl border border-lc-line">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead className="bg-lc-bg border-b border-lc-line text-xs font-bold text-lc-muted">
                      <tr>
                        <th scope="col" className="w-10 px-3 py-2.5 tabular-nums">
                          #
                        </th>
                        <th scope="col" className="px-3 py-2.5">
                          Ingredient
                        </th>
                        <th scope="col" className="w-[6.5rem] sm:w-32 px-3 py-2.5">
                          Match
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-lc-line bg-white text-sm">
                      {parsedIngredients.ingredients.map((ingredient, idx) => {
                        const rowMatches = findDirectAllergensInText(ingredient, selectedAllergens);
                        const hasDirectMatch = rowMatches.some((m) => !m.checkSource);
                        const hasMatch = rowMatches.length > 0;
                        return (
                          <tr
                            key={idx}
                            className={
                              hasDirectMatch
                                ? 'bg-red-50/45'
                                : hasMatch
                                  ? 'bg-amber-50/45'
                                  : undefined
                            }
                          >
                            <td className="px-3 py-2.5 align-top font-mono text-xs tabular-nums text-lc-muted">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5 align-top text-lc-text leading-snug break-words [overflow-wrap:anywhere]">
                              {ingredient}
                            </td>
                            <td className="px-3 py-2.5 align-top text-xs font-bold leading-snug break-words [overflow-wrap:anywhere]">
                              {hasMatch ? (
                                <div className="space-y-0.5">
                                  {rowMatches.map((m) => (
                                    <span
                                      key={`${m.id}-${m.checkSource ? 'cs' : 'd'}`}
                                      className={`block ${
                                        m.checkSource ? 'text-amber-800' : 'text-red-800'
                                      }`}
                                    >
                                      {m.label}
                                      {m.checkSource ? ' (check source)' : ''}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </div>
        )}

        {/* Database Tags (barcode lookups) */}
        {!isPhotoEntry ? (
          <div className="pt-4 border-t border-lc-line space-y-2">
            <h4 className="font-display text-base font-extrabold text-lc-text">Database tags</h4>
            <p className="text-sm leading-relaxed text-lc-text">
              <span className="text-lc-muted font-medium">Allergens:</span>{' '}
              {declaredAllergens === null
                ? 'not provided.'
                : declaredAllergens.length === 0
                  ? 'none tagged.'
                  : `${declaredAllergens.map((s) => s.toLowerCase()).join(', ')}.`}
              <br />
              <span className="text-lc-muted font-medium">Traces:</span>{' '}
              {declaredTraces === null
                ? 'not provided.'
                : declaredTraces.length === 0
                  ? 'none tagged.'
                  : `${declaredTraces.map((s) => s.toLowerCase()).join(', ')}.`}
              <br />
              <span className="text-lc-muted font-medium">Additives:</span>{' '}
              <span className="font-mono text-xs tabular-nums">
                {additives.length === 0 ? 'none listed.' : `${additives.join(', ')}.`}
              </span>
            </p>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-lc-muted pt-3 border-t border-lc-line">
            Structured allergen tags, trace tags, and nutrition data are only available when looking
            up a product barcode in Open Food Facts.
          </p>
        )}

        {/* Attribution & Medical Disclaimer */}
        <p className="pt-2 border-t border-lc-line text-xs leading-relaxed text-lc-muted">
          Data from{' '}
          <a
            href="https://world.openfoodfacts.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-lc-primary underline underline-offset-2 hover:text-lc-primary-hover font-medium"
          >
            Open Food Facts
          </a>
          , which volunteers maintain, so it may be incomplete.{' '}
          <span className="text-lc-text font-semibold">
            This is not medical advice. Always read the label on the pack.
          </span>
        </p>
      </section>
    </article>
  );
}

function deduplicateFindings(findings: AllergenFinding[]): AllergenFinding[] {
  const seen = new Set<string>();
  const result: AllergenFinding[] = [];
  for (const item of findings) {
    const key = `${item.allergenId}|${item.source}|${item.matchedTerm.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}
