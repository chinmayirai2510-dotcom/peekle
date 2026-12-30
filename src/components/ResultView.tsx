import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  ImagePlus,
  Package,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { formatAdditiveLabel, formatTagLabel } from '../data/allergens';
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
    Icon: typeof ShieldAlert;
    label: string;
  }
> = {
  contains: {
    container: 'border-red-300 bg-red-50',
    iconWrap: 'bg-red-700 text-white',
    title: 'text-red-950',
    summary: 'text-red-900',
    Icon: ShieldAlert,
    label: 'Allergen alert',
  },
  caution: {
    container: 'border-amber-300 bg-amber-50',
    iconWrap: 'bg-amber-700 text-white',
    title: 'text-amber-950',
    summary: 'text-amber-900',
    Icon: AlertTriangle,
    label: 'Caution',
  },
  'check-label': {
    container: 'border-slate-300 bg-slate-100',
    iconWrap: 'bg-slate-700 text-white',
    title: 'text-slate-900',
    summary: 'text-slate-700',
    Icon: Eye,
    label: 'Check label',
  },
};

const SOURCE_LABELS: Record<AllergenFinding['source'], string> = {
  'allergens-tag': 'Listed allergen tag',
  'product-name': 'Product name',
  'ingredients-text': 'Ingredient list',
  'traces-tag': 'Declared trace tag',
  'may-contain-text': 'May contain statement',
};

export function ResultView({
  product,
  analysis,
  selectedAllergens,
  selectedCount,
  onOpenProfile,
  onAddPhoto,
}: ResultViewProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [showOriginalText, setShowOriginalText] = useState(false);

  useEffect(() => {
    setImageFailed(false);
    setShowOriginalText(false);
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

  const parsedIngredients = parseIngredientsText(analysis.ingredientTextUsed);
  const beforeHeadingMatches = parsedIngredients.textBeforeHeading
    ? findDirectAllergensInText(parsedIngredients.textBeforeHeading, selectedAllergens)
    : [];

  return (
    <article className="space-y-6" aria-live="polite">
      {/* Verdict Card FIRST — rendered INSTANTLY with zero fade, blur, or delay */}
      <div className={`rounded-[20px] border p-5 sm:p-6 ${verdictStyle.container}`}>
        <div className="flex items-start gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${verdictStyle.iconWrap}`}
          >
            <VerdictIcon className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className={`text-xs font-semibold tracking-wide ${verdictStyle.summary}`}>
              {verdictStyle.label}
              {!analysis.profileEmpty && (
                <>
                  {' '}
                  · Checking {selectedCount} selected{' '}
                  {selectedCount === 1 ? 'allergen' : 'allergens'}
                </>
              )}
            </p>
            <h2
              className={`font-display text-xl sm:text-2xl font-bold leading-snug tracking-tight text-balance ${verdictStyle.title}`}
            >
              {analysis.verdictTitle}
            </h2>
            <p className={`text-sm leading-relaxed ${verdictStyle.summary}`}>
              {analysis.verdictSummary}
            </p>
            {analysis.profileEmpty && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-lc-primary text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-lc-primary-hover transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  Set up allergy profile
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Product Identity Row */}
      <div className="flex items-start gap-4 pb-6 border-b border-lc-line">
        <div className="h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-2xl border border-lc-line bg-lc-bg flex items-center justify-center">
          {product.image_url && !imageFailed ? (
            <img
              src={product.image_url}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="h-full w-full object-contain p-1.5"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1 text-lc-muted p-2 text-center">
              <Package className="w-6 h-6" aria-hidden="true" />
              <span className="text-[10px] leading-tight">No photo</span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <h3 className="font-display text-lg sm:text-xl font-bold tracking-tight text-lc-text leading-snug">
            {displayName}
          </h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-lc-muted">
            {isPhotoEntry ? (
              <span>Uploaded ingredient photo · Not from Open Food Facts</span>
            ) : (
              <>
                {brand && <span>{brand}</span>}
                {brand && quantity && <span aria-hidden="true">·</span>}
                {quantity && <span>{quantity}</span>}
                {(brand || quantity) && <span aria-hidden="true">·</span>}
                <span className="font-mono tabular-nums">{product.code}</span>
              </>
            )}
          </div>
          {!isPhotoEntry && (
            <a
              href={offUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-lc-primary hover:text-lc-primary-hover underline underline-offset-4 pt-1 min-h-[32px]"
            >
              View on Open Food Facts
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      {/* Matched Allergens Breakdown */}
      {(uniqueContainsFindings.length > 0 || uniqueTraceFindings.length > 0) && (
        <section
          aria-labelledby="matches-heading"
          className="space-y-3 pb-6 border-b border-lc-line"
        >
          <h4 id="matches-heading" className="text-sm font-bold text-lc-text">
            Matched allergens
          </h4>
          <ul className="divide-y divide-lc-line">
            {uniqueContainsFindings.map((finding, idx) => (
              <li
                key={`c-${finding.allergenId}-${finding.source}-${finding.matchedTerm}-${idx}`}
                className="py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-bold text-red-900">{finding.allergenLabel}</span>
                  <span className="text-lc-muted mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-lc-text">“{finding.matchedTerm}”</span>
                </div>
                <span className="text-xs text-red-800 whitespace-nowrap shrink-0 font-semibold">
                  Contains ({SOURCE_LABELS[finding.source]})
                </span>
              </li>
            ))}
            {uniqueTraceFindings.map((finding, idx) => (
              <li
                key={`t-${finding.allergenId}-${finding.source}-${finding.matchedTerm}-${idx}`}
                className="py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-bold text-amber-900">{finding.allergenLabel}</span>
                  <span className="text-lc-muted mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-lc-text">“{finding.matchedTerm}”</span>
                </div>
                <span className="text-xs text-amber-800 whitespace-nowrap shrink-0 font-semibold">
                  Trace ({SOURCE_LABELS[finding.source]})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Full Ingredients List as a Table + Separate Amber Precautionary Box + Original Text Toggle */}
      <section
        aria-labelledby="ingredients-heading"
        className="space-y-4 pb-6 border-b border-lc-line"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 id="ingredients-heading" className="text-sm font-bold text-lc-text">
            Ingredients
          </h4>
          {parsedIngredients.ingredients.length > 0 && (
            <span className="text-xs text-lc-muted font-mono tabular-nums">
              {parsedIngredients.ingredients.length}{' '}
              {parsedIngredients.ingredients.length === 1 ? 'item' : 'items'}
            </span>
          )}
        </div>

        {analysis.missingIngredients ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 space-y-3 text-sm text-amber-950 leading-relaxed">
            <p>
              {isPhotoEntry
                ? 'No ingredient text was extracted from this photo. Try a sharper image or edit the text manually.'
                : 'No ingredient list is recorded for this product in Open Food Facts. Always read the ingredient panel printed on the package before consuming.'}
            </p>
            <button
              type="button"
              onClick={onAddPhoto}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-lc-line bg-white text-xs font-semibold text-lc-text inline-flex items-center gap-1.5 hover:bg-lc-highlight/60 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-lc-primary" aria-hidden="true" />
              {isPhotoEntry ? 'Choose another photo' : 'Add ingredient photo'}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Separate amber box for "may contain" and shared-equipment statements */}
            {parsedIngredients.precautionaryStatements.length > 0 && (
              <div
                role="note"
                aria-label="May contain and shared-equipment warnings"
                className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-amber-950"
              >
                <AlertTriangle
                  className="w-4 h-4 shrink-0 text-amber-700 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-bold text-amber-900">
                    May contain / cross-contact statement
                  </p>
                  {parsedIngredients.precautionaryStatements.map((statement, idx) => (
                    <p key={idx} className="text-sm leading-relaxed break-words">
                      {statement}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* Surface any match appearing before "INGREDIENTS" so no match is hidden from view */}
            {beforeHeadingMatches.length > 0 && (
              <div
                role="alert"
                className="rounded-2xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-950 leading-relaxed break-words"
              >
                <span className="font-bold">Also matched before “INGREDIENTS”:</span>{' '}
                {beforeHeadingMatches.map((m) => m.label).join(', ')} (“
                {parsedIngredients.textBeforeHeading}”)
              </div>
            )}

            {/* Mobile-safe wrapping table (no horizontal scroll) */}
            {parsedIngredients.ingredients.length > 0 && (
              <div className="overflow-hidden rounded-2xl border border-lc-line">
                <table className="w-full table-fixed border-collapse text-left">
                  <thead className="bg-lc-bg border-b border-lc-line text-xs font-bold text-lc-muted">
                    <tr>
                      <th scope="col" className="w-11 px-3 py-3 tabular-nums">
                        No.
                      </th>
                      <th scope="col" className="px-3 py-3">
                        Ingredient
                      </th>
                      <th scope="col" className="w-[6.75rem] sm:w-32 px-3 py-3">
                        Allergen match
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-lc-line bg-white text-sm">
                    {parsedIngredients.ingredients.map((ingredient, idx) => {
                      const rowMatches = findDirectAllergensInText(ingredient, selectedAllergens);
                      const hasMatch = rowMatches.length > 0;
                      return (
                        <tr key={idx} className={hasMatch ? 'bg-red-50/45' : undefined}>
                          <td className="px-3 py-3 align-top font-mono text-xs tabular-nums text-lc-muted">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-3 align-top text-lc-text leading-snug break-words [overflow-wrap:anywhere]">
                            {ingredient}
                          </td>
                          <td className="px-3 py-3 align-top text-xs font-bold leading-snug break-words [overflow-wrap:anywhere]">
                            {hasMatch ? (
                              <span className="text-red-800">
                                {rowMatches.map((m) => m.label).join(', ')}
                              </span>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Toggle to inspect the full original text with every highlight */}
            <div className="space-y-2">
              <button
                type="button"
                aria-expanded={showOriginalText}
                onClick={() => setShowOriginalText((prev) => !prev)}
                className="min-h-[44px] px-1 text-xs font-semibold text-lc-primary hover:text-lc-primary-hover inline-flex items-center gap-1.5 underline underline-offset-4 cursor-pointer"
              >
                {showOriginalText ? (
                  <>
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                    Hide original text
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                    Show original text
                  </>
                )}
              </button>

              {showOriginalText && (
                <div className="rounded-2xl border border-lc-line bg-lc-bg/80 p-4">
                  <p className="text-sm leading-relaxed text-lc-text break-words [overflow-wrap:anywhere]">
                    {analysis.highlightedIngredients.map((seg, idx) => {
                      if (seg.severity === 'contains') {
                        return (
                          <mark
                            key={idx}
                            title={`Matched: ${seg.allergenLabels?.join(', ')}`}
                            className="rounded bg-red-100 px-1 py-0.5 text-red-950 font-semibold underline decoration-red-600 decoration-2 underline-offset-2"
                          >
                            {seg.text}
                          </mark>
                        );
                      }
                      if (seg.severity === 'trace') {
                        return (
                          <mark
                            key={idx}
                            title={`Possible trace: ${seg.allergenLabels?.join(', ')}`}
                            className="rounded bg-amber-100 px-1 py-0.5 text-amber-950 font-semibold underline decoration-amber-600 decoration-2 underline-offset-2"
                          >
                            {seg.text}
                          </mark>
                        );
                      }
                      return <span key={idx}>{seg.text}</span>;
                    })}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Unboxed Metadata Disclosures & Nutrition (barcode lookups only) */}
      {!isPhotoEntry ? (
        <>
          <section aria-labelledby="disclosures-heading" className="space-y-3">
            <h4 id="disclosures-heading" className="text-sm font-bold text-lc-text">
              Open Food Facts tags
            </h4>
            <dl className="divide-y divide-lc-line text-sm">
              <div className="py-3 grid grid-cols-1 sm:grid-cols-[152px_1fr] gap-1 sm:gap-4">
                <dt className="text-xs font-semibold text-lc-muted">Allergens listed</dt>
                <dd className="text-lc-text">
                  {declaredAllergens === null
                    ? 'Not provided in this record'
                    : declaredAllergens.length === 0
                      ? 'None tagged'
                      : declaredAllergens.join(' · ')}
                </dd>
              </div>
              <div className="py-3 grid grid-cols-1 sm:grid-cols-[152px_1fr] gap-1 sm:gap-4">
                <dt className="text-xs font-semibold text-lc-muted">Traces listed</dt>
                <dd className="text-lc-text">
                  {declaredTraces === null
                    ? 'Not provided in this record'
                    : declaredTraces.length === 0
                      ? 'None tagged'
                      : declaredTraces.join(' · ')}
                </dd>
              </div>
              <div className="py-3 grid grid-cols-1 sm:grid-cols-[152px_1fr] gap-1 sm:gap-4">
                <dt className="text-xs font-semibold text-lc-muted">Additives</dt>
                <dd className="text-lc-text font-mono text-xs tabular-nums leading-relaxed">
                  {additives.length === 0 ? (
                    <span className="font-sans text-sm text-lc-muted">None listed</span>
                  ) : (
                    additives.join(' · ')
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {/* Separate Nutrition Intake Section */}
          <NutritionIntake product={product} allergenVerdict={analysis.verdict} />
        </>
      ) : (
        <p className="text-xs leading-relaxed text-lc-muted pt-2 border-t border-lc-line">
          Structured allergen tags, trace tags, and nutrition data are only available when looking
          up a product barcode in Open Food Facts.
        </p>
      )}

      {/* Attribution & Medical Disclaimer */}
      <footer className="pt-4 border-t border-lc-line text-xs leading-relaxed text-lc-muted space-y-1">
        <p>
          Data from{' '}
          <a
            href="https://world.openfoodfacts.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-lc-primary underline underline-offset-2 hover:text-lc-primary-hover font-medium"
          >
            Open Food Facts
          </a>
          . Entries are community-maintained and may be incomplete or out of date.
        </p>
        <p className="text-lc-text font-semibold">
          This is not medical advice. Always read the physical package label before consuming.
        </p>
      </footer>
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
