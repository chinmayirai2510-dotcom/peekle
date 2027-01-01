import { stripTagPrefix } from '../data/allergens';
import { OpenFoodFactsProduct } from '../types/product';

export type DietaryStatus = 'non-veg' | 'egg' | 'check-source' | 'veg' | 'vegan' | 'unknown';

export interface DietaryBadgeInfo {
  status: DietaryStatus;
  label: string;
  detail: string;
  /** CSS dot color following FSSAI conventions (green = veg, brown = non-veg/egg) */
  dotColorClass: string;
  badgeClass: string;
}

const NON_VEG_TERMS = [
  'chicken',
  'beef',
  'pork',
  'mutton',
  'lamb',
  'turkey',
  'duck',
  'bacon',
  'ham',
  'salami',
  'pepperoni',
  'lard',
  'tallow',
  'suet',
  'meat extract',
  'chicken fat',
  'beef extract',
  'fish',
  'anchovy',
  'anchovies',
  'salmon',
  'tuna',
  'cod',
  'sardine',
  'sardines',
  'mackerel',
  'shrimp',
  'prawn',
  'prawns',
  'crab',
  'lobster',
  'squid',
  'calamari',
  'octopus',
  'clam',
  'clams',
  'mussel',
  'mussels',
  'oyster',
  'oysters',
  'scallop',
  'shellfish',
  'isinglass',
  'bonito',
  'surimi',
  'fish sauce',
  'fish oil',
  'oyster sauce',
];

const NON_VEG_TAGS = new Set(['en:fish', 'en:crustaceans', 'en:molluscs']);

const EGG_TERMS = [
  'egg',
  'eggs',
  'egg white',
  'egg yolk',
  'egg powder',
  'albumin',
  'albumen',
  'ovalbumin',
  'lysozyme',
  'mayonnaise',
  'meringue',
];

const EGG_ADDITIVE_CODES = new Set(['e1105']);

const CHECK_SOURCE_TERMS = [
  { term: 'gelatin', label: 'gelatin (source not specified)' },
  { term: 'gelatine', label: 'gelatine (source not specified)' },
  { term: 'rennet', label: 'rennet (animal or microbial)' },
  { term: 'carmine', label: 'carmine (E120, insect-derived)' },
  { term: 'cochineal', label: 'cochineal (E120, insect-derived)' },
  { term: 'shellac', label: 'shellac (E904, insect-derived)' },
  { term: 'ins 120', label: 'INS 120 (carmine)' },
  { term: 'e120', label: 'E120 (carmine)' },
  { term: 'ins 441', label: 'INS 441 (gelatin)' },
  { term: 'e441', label: 'E441 (gelatin)' },
  { term: 'ins 428', label: 'INS 428 (gelatin)' },
  { term: 'e428', label: 'E428 (gelatin)' },
  { term: 'ins 904', label: 'INS 904 (shellac)' },
  { term: 'e904', label: 'E904 (shellac)' },
];

const CHECK_SOURCE_ADDITIVES = new Map<string, string>([
  ['e120', 'E120 (carmine)'],
  ['e441', 'E441 (gelatin)'],
  ['e428', 'E428 (gelatin)'],
  ['e904', 'E904 (shellac)'],
]);

const DAIRY_OR_HONEY_TERMS = [
  'milk',
  'milk solids',
  'skimmed milk',
  'whole milk',
  'whey',
  'casein',
  'caseinate',
  'lactose',
  'butter',
  'ghee',
  'cream',
  'cheese',
  'yogurt',
  'yoghurt',
  'paneer',
  'chhena',
  'chenna',
  'curd',
  'dahi',
  'khoya',
  'khoa',
  'mawa',
  'mava',
  'malai',
  'rabri',
  'lassi',
  'chaas',
  'makkhan',
  'dairy whitener',
  'smp',
  'wmp',
  'honey',
];

const PLANT_DAIRY_FALSE_POSITIVES = [
  'coconut milk',
  'almond milk',
  'soy milk',
  'soya milk',
  'oat milk',
  'rice milk',
  'hemp milk',
  'cashew milk',
  'coconut cream',
  'cocoa butter',
  'shea butter',
  'peanut butter',
  'almond butter',
  'cashew butter',
  'hazelnut butter',
  'sunflower butter',
  'apple butter',
  'cream of tartar',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripFalsePositives(text: string, phrases: string[]): string {
  let cleaned = text;
  for (const phrase of phrases) {
    cleaned = cleaned.replace(new RegExp(`(?<![a-zA-Z])${escapeRegex(phrase)}(?![a-zA-Z])`, 'gi'), ' ');
  }
  return cleaned;
}

function findWholeWord(text: string, term: string): string | null {
  const match = new RegExp(`(?<![a-zA-Z])${escapeRegex(term)}(?![a-zA-Z])`, 'i').exec(text);
  return match ? match[0] : null;
}

/**
 * Classifies a product with an FSSAI-inspired Veg / Egg / Non-Veg / Vegan / Check-source badge.
 * Never returns a green Veg/Vegan badge when ingredient text is missing.
 */
export function evaluateDietaryStatus(
  product: OpenFoodFactsProduct,
  ingredientText: string,
): DietaryBadgeInfo {
  const text = (ingredientText || '').trim();
  const textWithoutEggplant = text.replace(/\beggplants?\b/gi, ' ');
  const textNoPlantDairy = stripFalsePositives(textWithoutEggplant, PLANT_DAIRY_FALSE_POSITIVES);

  const allergenTags = [
    ...(Array.isArray(product.allergens_tags) ? product.allergens_tags : []),
    ...(Array.isArray(product.allergens_hierarchy) ? product.allergens_hierarchy : []),
  ].map((t) => stripTagPrefix(t).toLowerCase());

  const additiveCodes = Array.isArray(product.additives_tags)
    ? product.additives_tags.map((t) => stripTagPrefix(t).toLowerCase())
    : [];

  // 1. Non-Veg (meat, fish, shellfish)
  for (const tag of allergenTags) {
    if (NON_VEG_TAGS.has(`en:${tag}`) || tag === 'fish' || tag === 'crustaceans' || tag === 'molluscs') {
      return {
        status: 'non-veg',
        label: 'Non-veg',
        detail: `Listed allergen tag: ${tag.replace(/-/g, ' ')}.`,
        dotColorClass: 'bg-[#8B3A1E] border-[#8B3A1E]',
        badgeClass: 'border-[#D9B6A8] bg-[#FBF2EE] text-[#6B2711]',
      };
    }
  }
  for (const term of NON_VEG_TERMS) {
    const found = findWholeWord(text, term);
    if (found) {
      return {
        status: 'non-veg',
        label: 'Non-veg',
        detail: `Matched “${found}”.`,
        dotColorClass: 'bg-[#8B3A1E] border-[#8B3A1E]',
        badgeClass: 'border-[#D9B6A8] bg-[#FBF2EE] text-[#6B2711]',
      };
    }
  }

  // 2. Contains Egg (separate FSSAI note since many vegetarians avoid egg)
  if (allergenTags.includes('eggs') || allergenTags.includes('egg')) {
    return {
      status: 'egg',
      label: 'Contains egg',
      detail: 'Listed egg allergen tag.',
      dotColorClass: 'bg-[#8B3A1E] border-[#8B3A1E]',
      badgeClass: 'border-[#D9B6A8] bg-[#FBF2EE] text-[#6B2711]',
    };
  }
  for (const code of additiveCodes) {
    if (EGG_ADDITIVE_CODES.has(code)) {
      return {
        status: 'egg',
        label: 'Contains egg',
        detail: `Additive ${code.toUpperCase()} (lysozyme, egg-derived).`,
        dotColorClass: 'bg-[#8B3A1E] border-[#8B3A1E]',
        badgeClass: 'border-[#D9B6A8] bg-[#FBF2EE] text-[#6B2711]',
      };
    }
  }
  for (const term of EGG_TERMS) {
    const found = findWholeWord(textWithoutEggplant, term);
    if (found) {
      return {
        status: 'egg',
        label: 'Contains egg',
        detail: `Matched “${found}”.`,
        dotColorClass: 'bg-[#8B3A1E] border-[#8B3A1E]',
        badgeClass: 'border-[#D9B6A8] bg-[#FBF2EE] text-[#6B2711]',
      };
    }
  }

  // 3. Check-source (gelatin, rennet, carmine, shellac)
  for (const code of additiveCodes) {
    const note = CHECK_SOURCE_ADDITIVES.get(code);
    if (note) {
      return {
        status: 'check-source',
        label: 'Check veg symbol',
        detail: `Contains ${note}.`,
        dotColorClass: 'bg-amber-600 border-amber-600',
        badgeClass: 'border-amber-200 bg-amber-50 text-amber-950',
      };
    }
  }
  for (const { term, label } of CHECK_SOURCE_TERMS) {
    if (findWholeWord(text, term)) {
      return {
        status: 'check-source',
        label: 'Check veg symbol',
        detail: `Contains ${label}.`,
        dotColorClass: 'bg-amber-600 border-amber-600',
        badgeClass: 'border-amber-200 bg-amber-50 text-amber-950',
      };
    }
  }

  // If ingredients text is missing, never claim Veg or Vegan!
  if (text.length < 3) {
    return {
      status: 'unknown',
      label: 'Check pack dot',
      detail: 'Ingredient list missing — check the printed FSSAI dot.',
      dotColorClass: 'bg-slate-400 border-slate-400',
      badgeClass: 'border-slate-300 bg-slate-100 text-slate-800',
    };
  }

  // 4. Dairy or honey → Vegetarian (not vegan)
  if (allergenTags.includes('milk')) {
    return {
      status: 'veg',
      label: 'Vegetarian',
      detail: 'Contains dairy — confirm with the printed FSSAI green dot.',
      dotColorClass: 'bg-[#1F7A3E] border-[#1F7A3E]',
      badgeClass: 'border-[#B6DCC3] bg-[#EFF8F2] text-[#175B2E]',
    };
  }
  for (const term of DAIRY_OR_HONEY_TERMS) {
    const found = findWholeWord(textNoPlantDairy, term);
    if (found) {
      return {
        status: 'veg',
        label: 'Vegetarian',
        detail: `Contains “${found}” — confirm with the printed FSSAI green dot.`,
        dotColorClass: 'bg-[#1F7A3E] border-[#1F7A3E]',
        badgeClass: 'border-[#B6DCC3] bg-[#EFF8F2] text-[#175B2E]',
      };
    }
  }

  // 5. No animal ingredients found in listed text → Likely vegan
  return {
    status: 'vegan',
    label: 'Likely vegan',
    detail: 'No meat, egg, dairy, or honey found in listed text — check the printed dot.',
    dotColorClass: 'bg-[#1F7A3E] border-[#1F7A3E]',
    badgeClass: 'border-[#B6DCC3] bg-[#EFF8F2] text-[#175B2E]',
  };
}
