import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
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

interface NutritionIntakeProps {
  product: OpenFoodFactsProduct;
  allergenVerdict: VerdictLevel;
}

const NUTRI_SCORE_GRADES: NutriScoreGrade[] = ['A', 'B', 'C', 'D', 'E'];

const NUTRI_SCORE_COLORS: Record<NutriScoreGrade, string> = {
  A: '#3b9b63',
  B: '#8fce55',
  C: '#ffd23f',
  D: '#f59b3a',
  E: '#f0643c',
};

const NUTRI_SCORE_LABELS: Record<NutriScoreGrade, string> = {
  A: 'the best grade',
  B: 'a good grade',
  C: 'a middle grade',
  D: 'a lower grade',
  E: 'the lowest grade',
};

function buildPresetAmounts(defaultAmount: number): number[] {
  const rounded = Math.round(defaultAmount);
  const base = rounded > 0 && rounded <= 1000 && rounded !== 30 && rounded !== 100
    ? [rounded, 30, 100]
    : [15, 30, 100];
  return Array.from(new Set(base)).sort((a, b) => a - b);
}

function parseInputAmount(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 1000) return null;
  return parsed;
}

export function NutritionIntake({ product, allergenVerdict }: NutritionIntakeProps) {
  const reduceMotion = useReducedMotion();
  const servingDefault = useMemo(() => getPortionDefault(product), [product]);
  const presets = useMemo(() => buildPresetAmounts(servingDefault.amount), [servingDefault.amount]);

  const [selectedPreset, setSelectedPreset] = useState<number | null>(presets[0]);
  const [customInput, setCustomInput] = useState<string>('');
  const [unit, setUnit] = useState<PortionUnit>(servingDefault.unit);
  const [portionKey, setPortionKey] = useState(0);
  const prevWidthsRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const nextPresets = buildPresetAmounts(servingDefault.amount);
    setSelectedPreset(nextPresets[0]);
    setCustomInput('');
    setUnit(servingDefault.unit);
    prevWidthsRef.current = {};
    setPortionKey((k) => k + 1);
  }, [product.code, servingDefault.amount, servingDefault.unit]);

  const customParsed = parseInputAmount(customInput);
  const customError =
    customInput.trim() !== '' && customParsed === null
      ? `Enter a weight from 1 to 1000 ${unit}.`
      : '';

  const activeAmount = customParsed ?? selectedPreset ?? presets[0];

  const items = useMemo(
    () => calculateNutritionIntake(product.nutriments, activeAmount),
    [product.nutriments, activeAmount],
  );
  const nutriScore = getNutriScoreGrade(product.nutriscore_grade);

  const sugarItem = items.find((i) => i.id === 'sugars');
  const sugarGrams = sugarItem?.hasData ? sugarItem.amountEatenGrams : null;
  const cubeCount = sugarGrams !== null ? Math.min(40, Math.round(sugarGrams / 4)) : 0;

  // Order bars like the redesign: Sugar, Saturated fat, Salt, then missing items (e.g. Trans fat)
  const orderedIds = ['sugars', 'saturated-fat', 'salt', 'trans-fat'] as const;
  const orderedItems = orderedIds
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const dataItems = orderedItems.filter((item) => item.hasData);
  const missingItems = orderedItems.filter((item) => !item.hasData);

  const handlePresetClick = (amount: number) => {
    setSelectedPreset(amount);
    setCustomInput('');
    setPortionKey((k) => k + 1);
  };

  const handleCustomChange = (val: string) => {
    setCustomInput(val);
    const parsed = parseInputAmount(val);
    if (parsed !== null) {
      setSelectedPreset(null);
      setPortionKey((k) => k + 1);
    }
  };

  return (
    <div className="space-y-4">
      {/* Nutri-Score Card */}
      {nutriScore && (
        <section
          aria-labelledby="nutriscore-heading"
          className="rounded-[20px] border border-lc-line bg-lc-card p-5 space-y-3"
        >
          <h3
            id="nutriscore-heading"
            className="font-display text-lg font-extrabold tracking-tight text-lc-text"
          >
            Nutri-Score {nutriScore}, {NUTRI_SCORE_LABELS[nutriScore]}
          </h3>
          <div
            className="flex items-center gap-1 h-[76px]"
            role="img"
            aria-label={`Nutri-Score ${nutriScore} on a scale of A to E`}
          >
            {NUTRI_SCORE_GRADES.map((grade) => {
              const isActive = grade === nutriScore;
              if (isActive) {
                return (
                  <motion.b
                    key={`${product.code}-${grade}`}
                    initial={reduceMotion ? false : { scale: 0.6, rotate: -8 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 12, delay: 0.2 }}
                    style={{ backgroundColor: NUTRI_SCORE_COLORS[grade] }}
                    className="h-[72px] flex-[1.7] grid place-items-center rounded-lg border-[3px] border-lc-text text-[#111] font-display font-extrabold text-[2.2rem] leading-none shadow-sm"
                  >
                    {grade}
                  </motion.b>
                );
              }
              return (
                <b
                  key={grade}
                  style={{ backgroundColor: NUTRI_SCORE_COLORS[grade] }}
                  className="h-11 flex-1 grid place-items-center rounded-lg text-[#111] font-display font-extrabold text-lg leading-none opacity-85"
                >
                  {grade}
                </b>
              );
            })}
          </div>
          <p className="text-xs text-lc-muted leading-relaxed">
            Reported by Open Food Facts. It stays the same whatever portion you pick.
          </p>
        </section>
      )}

      {/* Portion Picker + Sugar Cubes + Animated Nutrient Bars */}
      <section
        aria-labelledby="nutrition-heading"
        className="rounded-[20px] border border-lc-line bg-lc-card p-5 space-y-4"
      >
        <div className="space-y-1">
          <h3
            id="nutrition-heading"
            className="font-display text-lg font-extrabold tracking-tight text-lc-text"
          >
            How much are you eating?
          </h3>
          {allergenVerdict === 'contains' && (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-900 pt-0.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Allergy result stays Red at any quantity.
            </p>
          )}
        </div>

        {/* Preset Portion Pills + Unit Switch */}
        <div className="flex flex-wrap items-center gap-2">
          {presets.map((amount) => {
            const isPressed = customParsed === null && selectedPreset === amount;
            return (
              <button
                key={amount}
                type="button"
                aria-pressed={isPressed}
                onClick={() => handlePresetClick(amount)}
                className={`min-h-[40px] px-4 py-1.5 rounded-full border text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary focus-visible:ring-offset-2 ${
                  isPressed
                    ? 'border-lc-text bg-lc-text text-white'
                    : 'border-lc-line bg-white text-lc-text hover:border-lc-primary/50 hover:bg-lc-bg'
                }`}
              >
                {amount} {unit}
              </button>
            );
          })}

          <div
            role="group"
            aria-label="Portion unit"
            className="ml-auto inline-flex rounded-full border border-lc-line bg-lc-bg p-0.5"
          >
            {(['g', 'ml'] as PortionUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={unit === u}
                onClick={() => setUnit(u)}
                className={`min-w-[36px] px-2.5 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  unit === u ? 'bg-lc-primary text-white' : 'text-lc-muted hover:text-lc-text'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Weight Input */}
        <div className="space-y-1">
          <label htmlFor="cw-portion-input" className="block text-xs font-medium text-lc-muted">
            Or enter your own weight ({unit})
          </label>
          <input
            id="cw-portion-input"
            type="number"
            min={1}
            max={1000}
            inputMode="decimal"
            value={customInput}
            onChange={(e) => handleCustomChange(e.target.value)}
            placeholder="e.g. 45"
            className="w-full rounded-xl border border-lc-line bg-[#FCF9F4] px-4 py-2.5 text-sm font-mono tabular-nums text-lc-text placeholder:text-lc-muted/70 focus:border-lc-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-lc-highlight transition-colors"
          />
          {customError && (
            <p role="alert" className="text-xs font-semibold text-red-700 pt-0.5">
              {customError}
            </p>
          )}
        </div>

        {/* Big Sugar Readout + Staggered Animated Cubes */}
        {sugarGrams !== null && (
          <div className="pt-2 space-y-2">
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="font-display text-[2.4rem] font-extrabold leading-none tracking-tight text-lc-text tabular-nums">
                {formatNutrientGrams(sugarGrams)}
              </span>
              <span className="text-sm font-semibold text-lc-muted">of sugar</span>
            </p>
            <div className="flex flex-wrap gap-[5px] min-h-[22px]" aria-hidden="true">
              {Array.from({ length: cubeCount }).map((_, i) => (
                <motion.i
                  key={`${product.code}-${portionKey}-${i}`}
                  initial={reduceMotion ? false : { opacity: 0, y: -18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.28,
                    delay: reduceMotion ? 0 : i * 0.045,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{ boxShadow: 'inset -4px -4px 0 rgba(0, 0, 0, 0.2)' }}
                  className="block w-[22px] h-[22px] rounded-[5px] bg-lc-primary"
                />
              ))}
            </div>
            <p className="text-xs text-lc-muted">
              One cube is about 4 g.{sugarGrams > 160 ? ' (Showing first 40 cubes.)' : ''}
            </p>
          </div>
        )}

        {/* Animated Nutrient Bars */}
        <div className="space-y-4 pt-1">
          {dataItems.map((item) => {
            const pct = item.percentOfLimit !== null ? Math.round(item.percentOfLimit) : 0;
            const targetWidth = Math.min(pct, 100);
            const prevWidth = prevWidthsRef.current[item.id] ?? 0;
            prevWidthsRef.current[item.id] = targetWidth;
            const isOverLimit = pct > 100;

            return (
              <div key={item.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm font-semibold text-lc-text">
                  <span>{item.label}</span>
                  <span className="font-mono tabular-nums text-xs sm:text-sm">
                    {formatNutrientGrams(item.amountEatenGrams ?? 0)}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-lc-line">
                  <motion.div
                    initial={reduceMotion ? false : { width: `${prevWidth}%` }}
                    animate={{ width: `${targetWidth}%` }}
                    transition={{ duration: reduceMotion ? 0 : 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className={`h-full rounded-full ${isOverLimit ? 'bg-red-700' : 'bg-lc-primary'}`}
                  />
                </div>
                <p className={`text-xs ${isOverLimit ? 'text-red-800 font-semibold' : 'text-lc-muted'}`}>
                  {pct}% of the {item.dailyLimitGrams} g daily limit
                  {isOverLimit ? ', over the limit' : ''}
                  {item.derivedFromSodium ? ' (estimated from sodium)' : ''}
                </p>
              </div>
            );
          })}

          {missingItems.map((item) => (
            <div key={item.id} className="space-y-0.5 pt-1">
              <div className="flex items-baseline justify-between gap-2 text-sm font-semibold text-lc-text">
                <span>{item.label}</span>
                <span className="text-xs font-medium text-lc-muted">No data</span>
              </div>
              <p className="text-xs text-lc-muted">Missing data doesn’t mean zero.</p>
            </div>
          ))}
        </div>

        {/* Disclaimers */}
        <div className="pt-2 border-t border-lc-line space-y-1 text-xs text-lc-muted leading-relaxed">
          <p>
            Limits are for an adult eating 2,000 kcal a day, not for children, pregnancy or medical
            conditions. The sugar limit is for free sugars; the figure here is total sugars.
          </p>
          <p className="font-semibold text-lc-text">
            Changing the portion does not change allergen risk.
          </p>
        </div>
      </section>
    </div>
  );
}
