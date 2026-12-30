import {
  Bean,
  Check,
  CircleDot,
  Egg,
  Fish,
  FlaskConical,
  Leaf,
  Milk,
  Nut,
  Shell,
  Sprout,
  Wheat,
} from 'lucide-react';
import { ALLERGENS } from '../data/allergens';
import { AllergenId } from '../types/product';

interface AllergyProfileProps {
  selected: AllergenId[];
  onToggle: (id: AllergenId) => void;
  onSelectAll: () => void;
  onClear: () => void;
}

const ALLERGEN_ICONS: Record<AllergenId, typeof Milk> = {
  milk: Milk,
  eggs: Egg,
  peanuts: Bean,
  'tree-nuts': Nut,
  soy: Sprout,
  gluten: Wheat,
  fish: Fish,
  shellfish: Shell,
  sesame: CircleDot,
  mustard: Leaf,
  sulphites: FlaskConical,
};

export function AllergyProfile({ selected, onToggle, onSelectAll, onClear }: AllergyProfileProps) {
  const selectedSet = new Set(selected);
  const allSelected = selected.length === ALLERGENS.length;

  return (
    <section aria-labelledby="profile-heading" className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2
            id="profile-heading"
            className="text-lg font-bold tracking-tight text-lc-text font-display"
          >
            Allergy profile
          </h2>
          <p className="text-xs text-lc-muted mt-1">
            {selected.length === 0
              ? 'Select allergens to watch · Saved on this device'
              : `${selected.length} of ${ALLERGENS.length} selected · Saved on this device`}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={allSelected ? onClear : onSelectAll}
            className="text-xs font-semibold text-lc-primary hover:text-lc-primary-hover underline underline-offset-4 min-h-[44px] px-1 whitespace-nowrap cursor-pointer"
          >
            {allSelected ? 'Clear all' : 'Select all'}
          </button>
          {selected.length > 0 && !allSelected && (
            <button
              type="button"
              onClick={onClear}
              className="text-xs font-medium text-lc-muted hover:text-lc-text min-h-[44px] px-1 whitespace-nowrap cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
        {ALLERGENS.map((allergen) => {
          const isChecked = selectedSet.has(allergen.id);
          const Icon = ALLERGEN_ICONS[allergen.id];
          return (
            <button
              key={allergen.id}
              type="button"
              role="checkbox"
              aria-checked={isChecked}
              onClick={() => onToggle(allergen.id)}
              className={`group min-h-[68px] w-full flex items-center gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all duration-200 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lc-primary focus-visible:ring-offset-2 ${
                isChecked
                  ? 'border-lc-primary bg-lc-highlight text-lc-text shadow-[0_6px_18px_-12px_rgba(91,63,214,0.45)]'
                  : 'border-lc-line bg-lc-card text-lc-text hover:border-[#C9BEE8] hover:bg-[#FCF9F4]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ${
                  isChecked
                    ? 'bg-lc-primary text-white'
                    : 'bg-lc-bg text-lc-highlight-ink group-hover:bg-lc-highlight'
                }`}
              >
                <Icon className="w-5 h-5" />
              </span>

              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold leading-tight text-lc-text">{allergen.label}</div>
                <div className="text-xs leading-snug mt-0.5 text-lc-muted line-clamp-1">
                  {allergen.description}
                </div>
              </div>

              <span
                aria-hidden="true"
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-200 ${
                  isChecked
                    ? 'border-lc-primary bg-lc-primary text-white scale-100'
                    : 'border-[#CFC5DF] bg-white text-transparent scale-95 group-hover:border-lc-primary/50'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
