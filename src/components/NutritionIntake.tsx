import { useEffect, useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { OpenFoodFactsProduct, VerdictLevel } from '../types/product';
import {
  calculateNutritionIntake,
  formatNutrientGrams,
  getNutriScoreGrade,
  getPortionDefault,
  NutriScoreGrade,
  PortionUnit,
} from '../utils/nutrition';
import { NumberTicker } from './ui/NumberTicker';

interface NutritionIntakeProps {
  product: OpenFoodFactsProduct;
  allergenVerdict: VerdictLevel;
}

const NUTRI_SCORE_GRADES: NutriScoreGrade[] = ['A', 'B', 'C', 'D', 'E'];

function getBarColorClass(percent: number | null): string {
  if (percent === null) return 'bg-lc-line';
  // Red, amber, and grey are reserved strictly for verdicts — use primary & info tokens here.
  if (percent >= 100) return 'bg-lc-primary';
  if (percent >= 50) return 'bg-lc-info';
  return 'bg-[#8E7AE6]';
}

function parseInputAmount(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function formatTickedPercent(value: number): string {
  if (value <= 0) return '0';
  if (value < 0.5) return String(Number(value.toFixed(1)));
  return String(Math.round(value));
}

export function NutritionIntake({ product, allergenVerdict }: NutritionIntakeProps) {
  const servingDefault = useMemo(() => getPortionDefault(product), [product]);
  const [amountInput, setAmountInput] = useState<string>(String(servingDefault.amount));
  const [unit, setUnit] = useState<PortionUnit>(servingDefault.unit);

  useEffect(() => {
    setAmountInput(String(servingDefault.amount));
    setUnit(servingDefault.unit);
  }, [product.code, servingDefault.amount, servingDefault.unit]);

  const parsedAmount = parseInputAmount(amountInput);
  const items = useMemo(
    () => calculateNutritionIntake(product.nutriments, parsedAmount),
    [product.nutriments, parsedAmount],
  );
  const nutriScore = getNutriScoreGrade(product.nutriscore_grade);

  const isInvalidAmount = amountInput.trim() !== '' && parsedAmount === null;

  return (
    <section
      aria-labelledby="nutrition-heading"
      className="pt-6 border-t border-lc-line space-y-6"
    >
      <div className="space-y-1.5">
        <h4
          id="nutrition-heading"
          className="font-display text-lg font-bold tracking-tight text-lc-text"
        >
          How much are you eating?
        </h4>
        <p className="text-xs leading-relaxed text-lc-muted">
          {allergenVerdict === 'contains' ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-red-900">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Allergy result stays Red at any quantity — portion size does not affect allergen risk.
            </span>
          ) : (
            'Nutrition limits are separate from the allergy result above and do not change allergen risk.'
          )}
        </p>
      </div>

      {/* Portion Input + Sliding Unit Toggle + Quick Presets */}
      <div className="space-y-2.5">
        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="portion-amount-input"
              className="block text-xs font-semibold text-lc-muted mb-1.5"
            >
              Portion size
            </label>
            <input
              id="portion-amount-input"
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="e.g. 100"
              aria-invalid={isInvalidAmount}
              className="h-12 w-full rounded-2xl border border-lc-line bg-[#FCF9F4] px-4 font-mono text-base tabular-nums text-lc-text focus:border-lc-primary focus:bg-white focus:outline-none focus:ring-3 focus:ring-lc-highlight transition-colors"
            />
          </div>

          <div
            role="group"
            aria-label="Portion unit"
            className="relative grid grid-cols-2 rounded-2xl bg-lc-bg p-1 border border-lc-line shrink-0 w-[104px]"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/2)] rounded-xl bg-lc-primary transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: unit === 'g' ? 'translateX(0%)' : 'translateX(100%)' }}
            />
            <button
              type="button"
              onClick={() => setUnit('g')}
              aria-pressed={unit === 'g'}
              className={`relative z-10 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                unit === 'g' ? 'text-white' : 'text-lc-muted hover:text-lc-text'
              }`}
            >
              g
            </button>
            <button
              type="button"
              onClick={() => setUnit('ml')}
              aria-pressed={unit === 'ml'}
              className={`relative z-10 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                unit === 'ml' ? 'text-white' : 'text-lc-muted hover:text-lc-text'
              }`}
            >
              ml
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-lc-muted">
          {servingDefault.fromServingSize && (
            <button
              type="button"
              onClick={() => {
                setAmountInput(String(servingDefault.amount));
                setUnit(servingDefault.unit);
              }}
              className="min-h-[40px] text-lc-primary underline underline-offset-4 hover:text-lc-primary-hover font-semibold cursor-pointer"
            >
              Serving ({servingDefault.servingLabel})
            </button>
          )}
          <button
            type="button"
            onClick={() => setAmountInput('100')}
            className="min-h-[40px] text-lc-primary underline underline-offset-4 hover:text-lc-primary-hover font-semibold cursor-pointer"
          >
            100 {unit}
          </button>
          <span aria-hidden="true">·</span>
          <span>Scaled from Open Food Facts values per 100 {unit}</span>
        </div>

        {isInvalidAmount && (
          <p role="alert" className="text-xs font-semibold text-lc-info-ink">
            Enter a non-negative number of {unit} to calculate intake.
          </p>
        )}
      </div>

      {/* Nutrient Bars with Number Ticker (primary/info palette — never green, red, or amber) */}
      <ul className="divide-y divide-lc-line border-t border-b border-lc-line">
        {items.map((item) => {
          const amountLabel =
            item.amountEatenGrams !== null ? formatNutrientGrams(item.amountEatenGrams) : null;
          const barColor = getBarColorClass(item.percentOfLimit);
          const isOverLimit = item.percentOfLimit !== null && item.percentOfLimit >= 100;

          return (
            <li key={item.id} className="py-4 space-y-2">
              <div className="flex items-baseline justify-between gap-4">
                <div className="min-w-0">
                  <span className="text-sm font-bold text-lc-text">{item.label}</span>
                  <span className="text-xs text-lc-muted ml-2 font-mono tabular-nums">
                    limit {item.dailyLimitGrams} g
                  </span>
                </div>

                <div className="text-right shrink-0">
                  {!item.hasData ? (
                    <span className="text-xs font-semibold text-lc-muted">No data</span>
                  ) : amountLabel ? (
                    <span className="font-mono text-sm font-semibold tabular-nums text-lc-text">
                      {amountLabel}
                    </span>
                  ) : (
                    <span className="text-xs text-lc-muted">—</span>
                  )}
                </div>
              </div>

              {!item.hasData ? (
                <div
                  aria-label={`${item.label}: no data`}
                  className="h-3 w-full rounded-full border border-dashed border-[#D6CEC0] bg-lc-bg"
                />
              ) : (
                <div
                  role="progressbar"
                  aria-label={`${item.label} share of adult daily limit`}
                  aria-valuenow={
                    item.percentOfLimit !== null ? Math.round(item.percentOfLimit) : 0
                  }
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-3 w-full overflow-hidden rounded-full bg-lc-highlight/60"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${barColor}`}
                    style={{ width: `${item.barWidthPercent}%` }}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-xs">
                <span className={isOverLimit ? 'font-bold text-lc-text' : 'text-lc-muted'}>
                  {!item.hasData ? (
                    'No data in Open Food Facts for this nutrient.'
                  ) : item.percentOfLimit !== null ? (
                    <>
                      uses{' '}
                      <strong className="font-semibold text-lc-text">
                        <NumberTicker
                          value={item.percentOfLimit}
                          format={formatTickedPercent}
                        />
                        %
                      </strong>{' '}
                      of the daily limit
                    </>
                  ) : (
                    'Enter a portion amount above.'
                  )}
                </span>
                {item.hasData && item.derivedFromSodium && (
                  <span className="text-lc-muted">Estimated from sodium × 2.5</span>
                )}
              </div>

              {item.note && (
                <p className="text-[11px] leading-snug text-lc-muted">{item.note}</p>
              )}
            </li>
          );
        })}
      </ul>

      {/* Nutri-Score (only shown from real Open Food Facts data, never green, never invented) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <p className="text-sm font-bold text-lc-text">Nutri-Score</p>
          <p className="text-xs text-lc-muted">
            {nutriScore
              ? `Grade ${nutriScore} reported by Open Food Facts.`
              : 'Not available for this product in Open Food Facts.'}
          </p>
        </div>

        {nutriScore ? (
          <div
            role="img"
            aria-label={`Nutri-Score grade ${nutriScore} out of A to E`}
            className="inline-flex items-center gap-1"
          >
            {NUTRI_SCORE_GRADES.map((grade) => {
              const isActive = grade === nutriScore;
              return (
                <span
                  key={grade}
                  className={`flex items-center justify-center rounded-xl font-mono text-xs font-bold tabular-nums transition-colors ${
                    isActive
                      ? 'h-9 w-9 bg-lc-text text-white'
                      : 'h-7 w-7 border border-lc-line bg-lc-bg text-lc-muted/70'
                  }`}
                >
                  {grade}
                </span>
              );
            })}
          </div>
        ) : (
          <span className="text-xs font-semibold text-lc-muted">No data</span>
        )}
      </div>

      {/* Required Adult Daily Limit & Sugar Disclaimers */}
      <div className="space-y-1 text-xs leading-relaxed text-lc-muted">
        <p>
          Daily limits assume an adult eating 2,000 kcal per day. They are not intended for
          children, pregnancy, or medical conditions.
        </p>
        <p>
          Package labels list total sugars, while the 50 g daily limit is for free sugars.
        </p>
      </div>
    </section>
  );
}
