import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALLERGENS, normalizeTagSlug } from '../data/allergens';
import { AllergenId, OpenFoodFactsProduct } from '../types/product';
import { analyzeProductAllergens } from './matchAllergens';

function makeProduct(overrides: Partial<OpenFoodFactsProduct> = {}): OpenFoodFactsProduct {
  return {
    code: '0000000000001',
    product_name: 'Test Product',
    ingredients_text: 'Water, sugar, salt',
    allergens_tags: [],
    traces_tags: [],
    additives_tags: [],
    ...overrides,
  };
}

interface AllergenCase {
  id: AllergenId;
  canonicalAllergenTag: string;
  canonicalTraceTag: string;
  alternateTag: string;
  directIngredientText: string;
  expectedHighlight: string;
  traceIngredientText: string;
  expectedTraceHighlight: string;
}

const ALLERGEN_CASES: AllergenCase[] = [
  {
    id: 'milk',
    canonicalAllergenTag: 'en:milk',
    canonicalTraceTag: 'en:milk',
    alternateTag: 'fr:lait-écrémé',
    directIngredientText: 'Sugar, skimmed milk powder, cocoa',
    expectedHighlight: 'skimmed milk',
    traceIngredientText: 'Sugar, cocoa. May contain traces of milk and butter.',
    expectedTraceHighlight: 'milk',
  },
  {
    id: 'eggs',
    canonicalAllergenTag: 'en:eggs',
    canonicalTraceTag: 'en:eggs',
    alternateTag: 'fr:œufs',
    directIngredientText: 'Flour, egg white, salt',
    expectedHighlight: 'egg white',
    traceIngredientText: 'Flour, water. Produced on shared equipment with eggs.',
    expectedTraceHighlight: 'eggs',
  },
  {
    id: 'peanuts',
    canonicalAllergenTag: 'en:peanuts',
    canonicalTraceTag: 'en:peanuts',
    alternateTag: 'de:erdnüsse',
    directIngredientText: 'Roasted peanuts, sea salt',
    expectedHighlight: 'peanuts',
    traceIngredientText: 'Sunflower seeds, salt. Manufactured in a facility with groundnuts.',
    expectedTraceHighlight: 'groundnuts',
  },
  {
    id: 'tree-nuts',
    canonicalAllergenTag: 'en:nuts',
    canonicalTraceTag: 'en:nuts',
    alternateTag: 'fr:fruits-à-coque',
    directIngredientText: 'Sugar, palm oil, hazelnuts, cocoa',
    expectedHighlight: 'hazelnuts',
    traceIngredientText: 'Oat flakes, honey. May contain almonds and walnuts.',
    expectedTraceHighlight: 'almonds',
  },
  {
    id: 'soy',
    canonicalAllergenTag: 'en:soybeans',
    canonicalTraceTag: 'en:soybeans',
    alternateTag: 'es:lecitina-de-soja',
    directIngredientText: 'Cocoa mass, sugar, soy lecithin',
    expectedHighlight: 'soy lecithin',
    traceIngredientText: 'Rice flour, salt. May contain traces of tofu and soya.',
    expectedTraceHighlight: 'soya',
  },
  {
    id: 'gluten',
    canonicalAllergenTag: 'en:gluten',
    canonicalTraceTag: 'en:gluten',
    alternateTag: 'fr:blé',
    directIngredientText: 'Durum wheat semolina, water',
    expectedHighlight: 'wheat',
    traceIngredientText: 'Corn meal, salt. May contain barley malt.',
    expectedTraceHighlight: 'barley',
  },
  {
    id: 'fish',
    canonicalAllergenTag: 'en:fish',
    canonicalTraceTag: 'en:fish',
    alternateTag: 'en:anchovies',
    directIngredientText: 'Vinegar, molasses, anchovies, spices',
    expectedHighlight: 'anchovies',
    traceIngredientText: 'Sea salt, herbs. Packed in a facility handling salmon.',
    expectedTraceHighlight: 'salmon',
  },
  {
    id: 'shellfish',
    canonicalAllergenTag: 'en:crustaceans',
    canonicalTraceTag: 'en:molluscs',
    alternateTag: 'es:crustáceos',
    directIngredientText: 'Rice, broth, shrimp extract, garlic',
    expectedHighlight: 'shrimp',
    traceIngredientText: 'Noodles, oil. May contain mussels and squid.',
    expectedTraceHighlight: 'mussels',
  },
  {
    id: 'sesame',
    canonicalAllergenTag: 'en:sesame-seeds',
    canonicalTraceTag: 'en:sesame-seeds',
    alternateTag: 'es:sésamo',
    directIngredientText: 'Chickpeas, tahini, olive oil, lemon juice',
    expectedHighlight: 'tahini',
    traceIngredientText: 'Wheat flour, yeast. Possible traces of sesame seeds.',
    expectedTraceHighlight: 'sesame seeds',
  },
];

describe('Open Food Facts taxonomy mapping integrity', () => {
  it('covers all 9 allergens with non-empty canonical, allergens_tags, and traces_tags', () => {
    assert.equal(ALLERGENS.length, 9);
    assert.equal(ALLERGEN_CASES.length, ALLERGENS.length);

    for (const allergen of ALLERGENS) {
      assert.ok(allergen.canonicalTags.length > 0, `${allergen.id} missing canonicalTags`);
      assert.ok(allergen.allergensTags.length > 0, `${allergen.id} missing allergensTags`);
      assert.ok(allergen.tracesTags.length > 0, `${allergen.id} missing tracesTags`);

      for (const canonical of allergen.canonicalTags) {
        assert.match(canonical, /^en:[a-z-]+$/, `${canonical} should be an en: taxonomy tag`);
        const slug = normalizeTagSlug(canonical);
        assert.ok(
          allergen.allergensTags.includes(slug),
          `${allergen.id}.allergensTags missing canonical slug ${slug}`,
        );
        assert.ok(
          allergen.tracesTags.includes(slug),
          `${allergen.id}.tracesTags missing canonical slug ${slug}`,
        );
      }
    }
  });

  it('normalizes language prefixes and diacritics', () => {
    assert.equal(normalizeTagSlug('en:sesame-seeds'), 'sesame-seeds');
    assert.equal(normalizeTagSlug('fr:œufs'), 'oeufs');
    assert.equal(normalizeTagSlug('fr:blé'), 'ble');
    assert.equal(normalizeTagSlug('de:erdnüsse'), 'erdnusse');
    assert.equal(normalizeTagSlug('fr:fruits-à-coque'), 'fruits-a-coque');
    assert.equal(normalizeTagSlug('es:crustáceos'), 'crustaceos');
    assert.equal(normalizeTagSlug('es:sésamo'), 'sesamo');
  });
});

describe('Per-allergen matching across allergens_tags, traces_tags, and ingredients_text', () => {
  for (const tc of ALLERGEN_CASES) {
    describe(tc.id, () => {
      it(`matches canonical allergens_tags (${tc.canonicalAllergenTag})`, () => {
        const result = analyzeProductAllergens(
          makeProduct({ allergens_tags: [tc.canonicalAllergenTag] }),
          [tc.id],
        );
        assert.equal(result.verdict, 'contains');
        assert.ok(result.matchedContainsIds.includes(tc.id));
        assert.ok(result.containsFindings.some((f) => f.source === 'allergens-tag'));
      });

      it(`matches canonical traces_tags (${tc.canonicalTraceTag})`, () => {
        const result = analyzeProductAllergens(
          makeProduct({ traces_tags: [tc.canonicalTraceTag] }),
          [tc.id],
        );
        assert.equal(result.verdict, 'caution');
        assert.equal(result.verdictTitle, 'May contain traces');
        assert.ok(result.matchedTraceIds.includes(tc.id));
        assert.ok(result.traceFindings.some((f) => f.source === 'traces-tag'));
      });

      it(`matches alternate/accented tag (${tc.alternateTag}) in both fields`, () => {
        const asAllergen = analyzeProductAllergens(
          makeProduct({ allergens_tags: [tc.alternateTag] }),
          [tc.id],
        );
        assert.equal(asAllergen.verdict, 'contains');
        assert.ok(asAllergen.matchedContainsIds.includes(tc.id));

        const asTrace = analyzeProductAllergens(
          makeProduct({ traces_tags: [tc.alternateTag] }),
          [tc.id],
        );
        assert.equal(asTrace.verdict, 'caution');
        assert.ok(asTrace.matchedTraceIds.includes(tc.id));
      });

      it(`matches direct ingredient text and highlights "${tc.expectedHighlight}"`, () => {
        const result = analyzeProductAllergens(
          makeProduct({ ingredients_text: tc.directIngredientText }),
          [tc.id],
        );
        assert.equal(result.verdict, 'contains');
        assert.ok(result.containsFindings.some((f) => f.source === 'ingredients-text'));
        const highlighted = result.highlightedIngredients.filter((s) => s.severity === 'contains');
        assert.ok(
          highlighted.some((s) => s.text.toLowerCase().includes(tc.expectedHighlight.toLowerCase())),
          `Expected highlight containing "${tc.expectedHighlight}" in ${JSON.stringify(highlighted)}`,
        );
      });

      it(`matches may-contain ingredient text as trace and highlights "${tc.expectedTraceHighlight}"`, () => {
        const result = analyzeProductAllergens(
          makeProduct({ ingredients_text: tc.traceIngredientText }),
          [tc.id],
        );
        assert.equal(result.verdict, 'caution');
        assert.equal(result.verdictTitle, 'May contain traces');
        assert.ok(result.traceFindings.some((f) => f.source === 'may-contain-text'));
        const highlighted = result.highlightedIngredients.filter((s) => s.severity === 'trace');
        assert.ok(
          highlighted.some((s) =>
            s.text.toLowerCase().includes(tc.expectedTraceHighlight.toLowerCase()),
          ),
          `Expected trace highlight containing "${tc.expectedTraceHighlight}" in ${JSON.stringify(highlighted)}`,
        );
      });
    });
  }

  it('matches en:oats under gluten in both allergens_tags and traces_tags', () => {
    const asAllergen = analyzeProductAllergens(
      makeProduct({ allergens_tags: ['en:oats'] }),
      ['gluten'],
    );
    assert.equal(asAllergen.verdict, 'contains');
    assert.ok(asAllergen.matchedContainsIds.includes('gluten'));

    const asTrace = analyzeProductAllergens(
      makeProduct({ traces_tags: ['en:oats'] }),
      ['gluten'],
    );
    assert.equal(asTrace.verdict, 'caution');
    assert.ok(asTrace.matchedTraceIds.includes('gluten'));
  });

  it('matches both en:crustaceans and en:molluscs under shellfish', () => {
    const crustaceans = analyzeProductAllergens(
      makeProduct({ allergens_tags: ['en:crustaceans'] }),
      ['shellfish'],
    );
    assert.equal(crustaceans.verdict, 'contains');

    const molluscs = analyzeProductAllergens(
      makeProduct({ allergens_tags: ['en:molluscs'] }),
      ['shellfish'],
    );
    assert.equal(molluscs.verdict, 'contains');
  });

  it('avoids common false positives', () => {
    const result = analyzeProductAllergens(
      makeProduct({
        ingredients_text:
          'Cocoa butter, coconut milk, eggplant, buckwheat, water chestnut, nutmeg, shellfish extract, certified gluten-free oats',
      }),
      ['milk', 'eggs', 'tree-nuts', 'gluten', 'fish'],
    );
    assert.equal(result.verdict, 'check-label');
    assert.equal(result.matchedContainsIds.length, 0);
    assert.equal(result.matchedTraceIds.length, 0);
  });

  it('excludes plant milks from milk while flagging their actual allergen', () => {
    const soyMilk = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'Water, soy milk, cane sugar' }),
      ['milk', 'soy'],
    );
    assert.equal(soyMilk.verdict, 'contains');
    assert.deepEqual(soyMilk.matchedContainsIds, ['soy']);

    const oatMilk = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'Water, oat milk, sea salt' }),
      ['milk', 'gluten'],
    );
    assert.equal(oatMilk.verdict, 'contains');
    assert.deepEqual(oatMilk.matchedContainsIds, ['gluten']);

    const almondMilk = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'Water, almond milk, sea salt' }),
      ['milk', 'tree-nuts'],
    );
    assert.equal(almondMilk.verdict, 'contains');
    assert.deepEqual(almondMilk.matchedContainsIds, ['tree-nuts']);
  });

  it('detects milk in "coconut milk, milk solids" (exclusion removes only its own phrase)', () => {
    const result = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'coconut milk, milk solids' }),
      ['milk'],
    );
    assert.equal(result.verdict, 'contains');
    assert.deepEqual(result.matchedContainsIds, ['milk']);
    const highlighted = result.highlightedIngredients.filter((s) => s.severity === 'contains');
    assert.equal(highlighted.length, 1);
    assert.equal(highlighted[0].text, 'milk');
  });

  it('detects no milk in "peanut butter, cocoa butter"', () => {
    const result = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'peanut butter, cocoa butter' }),
      ['milk'],
    );
    assert.equal(result.verdict, 'check-label');
    assert.deepEqual(result.matchedContainsIds, []);
    assert.deepEqual(result.matchedTraceIds, []);
  });

  it('detects gluten in "gluten-free oats, wheat flour" (exclusion removes only its own phrase)', () => {
    const result = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'gluten-free oats, wheat flour' }),
      ['gluten'],
    );
    assert.equal(result.verdict, 'contains');
    assert.deepEqual(result.matchedContainsIds, ['gluten']);
    const highlighted = result.highlightedIngredients.filter((s) => s.severity === 'contains');
    assert.equal(highlighted.length, 1);
    assert.equal(highlighted[0].text, 'wheat flour');
  });

  it('detects no egg, gluten, or tree nuts in "eggplant, buckwheat, nutmeg"', () => {
    const result = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'eggplant, buckwheat, nutmeg' }),
      ['eggs', 'gluten', 'tree-nuts'],
    );
    assert.equal(result.verdict, 'check-label');
    assert.deepEqual(result.matchedContainsIds, []);
    assert.deepEqual(result.matchedTraceIds, []);
  });

  it('detects gluten, milk, and tree nuts in "maida, ghee, kaju"', () => {
    const result = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'maida, ghee, kaju' }),
      ['gluten', 'milk', 'tree-nuts'],
    );
    assert.equal(result.verdict, 'contains');
    assert.deepEqual([...result.matchedContainsIds].sort(), ['gluten', 'milk', 'tree-nuts']);
  });

  it('matches all requested regional aliases as whole words only', () => {
    // Milk aliases
    for (const term of ['ghee', 'paneer', 'curd', 'dahi', 'khoa', 'khoya', 'mawa', 'malai']) {
      const res = analyzeProductAllergens(makeProduct({ ingredients_text: `Sugar, ${term}` }), ['milk']);
      assert.equal(res.verdict, 'contains', `Expected milk match for "${term}"`);
      assert.deepEqual(res.matchedContainsIds, ['milk']);
    }

    // Gluten aliases
    for (const term of ['maida', 'atta', 'sooji', 'suji', 'rava', 'dalia']) {
      const res = analyzeProductAllergens(makeProduct({ ingredients_text: `Water, ${term}` }), ['gluten']);
      assert.equal(res.verdict, 'contains', `Expected gluten match for "${term}"`);
      assert.deepEqual(res.matchedContainsIds, ['gluten']);
    }

    // Sesame aliases
    for (const term of ['til', 'gingelly']) {
      const res = analyzeProductAllergens(makeProduct({ ingredients_text: `Oil, ${term}` }), ['sesame']);
      assert.equal(res.verdict, 'contains', `Expected sesame match for "${term}"`);
      assert.deepEqual(res.matchedContainsIds, ['sesame']);
    }

    // Tree nut aliases
    for (const term of ['kaju', 'badam', 'akhrot', 'pista']) {
      const res = analyzeProductAllergens(makeProduct({ ingredients_text: `Sugar, ${term}` }), ['tree-nuts']);
      assert.equal(res.verdict, 'contains', `Expected tree-nuts match for "${term}"`);
      assert.deepEqual(res.matchedContainsIds, ['tree-nuts']);
    }

    // Peanut alias
    const peanutRes = analyzeProductAllergens(
      makeProduct({ ingredients_text: 'Salt, moongphali' }),
      ['peanuts'],
    );
    assert.equal(peanutRes.verdict, 'contains');
    assert.deepEqual(peanutRes.matchedContainsIds, ['peanuts']);

    // Whole-word guard: substrings must NOT match
    const nonMatches = analyzeProductAllergens(
      makeProduct({
        ingredients_text:
          'Red lentil, tilapia, distilled vinegar, tortilla, dahlia, malais, attack, ravaging',
      }),
      ['sesame', 'gluten', 'milk', 'tree-nuts', 'peanuts'],
    );
    assert.equal(nonMatches.verdict, 'check-label');
    assert.deepEqual(nonMatches.matchedContainsIds, []);
  });

  it('detects an allergen that appears only in the product name', () => {
    const result = analyzeProductAllergens(
      makeProduct({
        product_name: 'Peanut Butter Cookies',
        ingredients_text: 'Sugar, palm oil, salt',
        allergens_tags: [],
        traces_tags: [],
      }),
      ['peanuts'],
    );
    assert.equal(result.verdict, 'contains');
    assert.deepEqual(result.matchedContainsIds, ['peanuts']);
    assert.ok(result.containsFindings.some((f) => f.source === 'product-name'));

    // False-positive exclusions still apply to product names
    const coconutMilkDrink = analyzeProductAllergens(
      makeProduct({
        product_name: 'Coconut Milk Beverage',
        ingredients_text: 'Water, coconut cream, sea salt',
        allergens_tags: [],
        traces_tags: [],
      }),
      ['milk'],
    );
    assert.equal(coconutMilkDrink.verdict, 'check-label');
    assert.deepEqual(coconutMilkDrink.matchedContainsIds, []);
  });

  it('still catches an allergen appearing before the INGREDIENTS heading via full original text', () => {
    const result = analyzeProductAllergens(
      makeProduct({
        ingredients_text: 'Contains milk. INGREDIENTS: Sugar, water, salt',
        allergens_tags: [],
        traces_tags: [],
      }),
      ['milk'],
    );
    assert.equal(result.verdict, 'contains');
    assert.deepEqual(result.matchedContainsIds, ['milk']);
    assert.ok(result.containsFindings.some((f) => f.source === 'ingredients-text'));
  });
});

describe('Missing and incomplete data handling', () => {
  it('flags missing ingredients_text as caution (never check-label)', () => {
    for (const badText of [undefined, '', '   ', 'unknown', 'n/a', 'none', '.']) {
      const result = analyzeProductAllergens(
        makeProduct({ ingredients_text: badText }),
        ['milk'],
      );
      assert.equal(result.verdict, 'caution', `Expected caution for "${String(badText)}"`);
      assert.equal(result.missingIngredients, true);
      assert.equal(result.dataIncomplete, true);
    }
  });

  it('flags missing allergens_tags as caution', () => {
    const result = analyzeProductAllergens(
      makeProduct({ allergens_tags: undefined }),
      ['peanuts'],
    );
    assert.equal(result.verdict, 'caution');
    assert.equal(result.missingAllergensTag, true);
    assert.equal(result.dataIncomplete, true);
  });

  it('flags missing traces_tags as caution', () => {
    const result = analyzeProductAllergens(
      makeProduct({ traces_tags: undefined }),
      ['sesame'],
    );
    assert.equal(result.verdict, 'caution');
    assert.equal(result.missingTracesTag, true);
    assert.equal(result.dataIncomplete, true);
    assert.match(result.verdictSummary, /trace tags/i);
  });

  it('flags product with all allergen fields missing as caution', () => {
    const result = analyzeProductAllergens(
      { code: '9999999999999' },
      ['milk', 'peanuts', 'gluten'],
    );
    assert.equal(result.verdict, 'caution');
    assert.equal(result.missingIngredients, true);
    assert.equal(result.missingAllergensTag, true);
    assert.equal(result.missingTracesTag, true);
    assert.equal(result.verdictTitle, 'Data missing or incomplete');
  });

  it('falls back to ingredients_text when ingredients_text_en is a placeholder', () => {
    const result = analyzeProductAllergens(
      makeProduct({
        ingredients_text_en: 'unknown',
        ingredients_text: 'Sugar, peanut butter, salt',
      }),
      ['peanuts'],
    );
    assert.equal(result.verdict, 'contains');
    assert.equal(result.missingIngredients, false);
    assert.ok(result.matchedContainsIds.includes('peanuts'));
  });

  it('returns red contains even when other fields are missing', () => {
    const result = analyzeProductAllergens(
      { code: '1234567890123', allergens_tags: ['en:milk'] },
      ['milk'],
    );
    assert.equal(result.verdict, 'contains');
    assert.equal(result.missingIngredients, true);
    assert.equal(result.missingTracesTag, true);
  });

  it('returns caution with profileEmpty when user has no allergens selected', () => {
    const result = analyzeProductAllergens(
      makeProduct({ allergens_tags: ['en:milk'] }),
      [],
    );
    assert.equal(result.verdict, 'caution');
    assert.equal(result.profileEmpty, true);
    assert.equal(result.verdictTitle, 'Select your allergens first');
  });

  it('returns check-label (grey) only when all fields are present and no match is found', () => {
    const result = analyzeProductAllergens(
      makeProduct({
        ingredients_text: 'Carbonated water, sugar, caramel color, citric acid',
        allergens_tags: [],
        traces_tags: [],
      }),
      ALLERGENS.map((a) => a.id),
    );
    assert.equal(result.verdict, 'check-label');
    assert.equal(result.dataIncomplete, false);
    assert.equal(result.verdictTitle, 'No selected allergen listed — check the label');
  });
});
