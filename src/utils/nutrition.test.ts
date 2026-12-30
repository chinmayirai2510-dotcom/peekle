import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateNutritionIntake,
  formatLimitPercent,
  formatNutrientGrams,
  getNutriScoreGrade,
  getPortionDefault,
  parseNutrimentValue,
} from './nutrition';

describe('Serving size default parsing', () => {
  it('uses structured serving_quantity and unit when available', () => {
    const result = getPortionDefault({
      code: '1',
      serving_quantity: 30,
      serving_quantity_unit: 'g',
      serving_size: '30 g',
    });
    assert.deepEqual(result, {
      amount: 30,
      unit: 'g',
      fromServingSize: true,
      servingLabel: '30 g',
    });
  });

  it('parses serving_size text including parenthesized ml values', () => {
    const result = getPortionDefault({
      code: '2',
      serving_size: '1 cup (240 ml)',
    });
    assert.equal(result.amount, 240);
    assert.equal(result.unit, 'ml');
    assert.equal(result.fromServingSize, true);
  });

  it('converts liters to ml and kg to g', () => {
    assert.equal(
      getPortionDefault({ code: '3', serving_quantity: 0.25, serving_quantity_unit: 'l' }).amount,
      250,
    );
    assert.equal(
      getPortionDefault({ code: '4', serving_size: '0,5 kg' }).amount,
      500,
    );
  });

  it('defaults to 100 g (or 100 ml for liquids) when no serving size exists', () => {
    assert.deepEqual(getPortionDefault({ code: '5' }), {
      amount: 100,
      unit: 'g',
      fromServingSize: false,
      servingLabel: null,
    });
    assert.deepEqual(getPortionDefault({ code: '6', quantity: '500 ml' }), {
      amount: 100,
      unit: 'ml',
      fromServingSize: false,
      servingLabel: null,
    });
  });
});

describe('Nutrition calculation and missing data rules', () => {
  it('never treats missing, blank, invalid, or negative values as 0', () => {
    for (const bad of [undefined, null, '', '   ', 'unknown', NaN, Infinity, -5]) {
      assert.equal(parseNutrimentValue(bad), null, `Expected null for ${String(bad)}`);
    }
    assert.equal(parseNutrimentValue(0), 0);
    assert.equal(parseNutrimentValue('0'), 0);
  });

  it('calculates exact adult daily limit percentages for sugar (50g), salt (5g), sat fat (22g), trans fat (2g)', () => {
    const items = calculateNutritionIntake(
      {
        sugars_100g: 25,
        salt_100g: 2,
        'saturated-fat_100g': 11,
        'trans-fat_100g': 1,
      },
      50,
    );

    const byId = Object.fromEntries(items.map((item) => [item.id, item]));
    assert.equal(byId.sugars.amountEatenGrams, 12.5);
    assert.equal(byId.sugars.percentOfLimit, 25);

    assert.equal(byId.salt.amountEatenGrams, 1);
    assert.equal(byId.salt.percentOfLimit, 20);

    assert.equal(byId['saturated-fat'].amountEatenGrams, 5.5);
    assert.equal(byId['saturated-fat'].percentOfLimit, 25);

    assert.equal(byId['trans-fat'].amountEatenGrams, 0.5);
    assert.equal(byId['trans-fat'].percentOfLimit, 25);
  });

  it('marks missing nutriments as hasData=false with null amounts (never 0)', () => {
    const items = calculateNutritionIntake(
      {
        sugars_100g: 10,
      },
      100,
    );
    const byId = Object.fromEntries(items.map((item) => [item.id, item]));

    assert.equal(byId.sugars.hasData, true);
    assert.equal(byId.sugars.amountEatenGrams, 10);

    for (const id of ['salt', 'saturated-fat', 'trans-fat'] as const) {
      assert.equal(byId[id].hasData, false);
      assert.equal(byId[id].amountEatenGrams, null);
      assert.equal(byId[id].percentOfLimit, null);
    }
  });

  it('preserves genuine 0 values as real data', () => {
    const items = calculateNutritionIntake({ sugars_100g: 0 }, 250);
    const sugar = items.find((i) => i.id === 'sugars')!;
    assert.equal(sugar.hasData, true);
    assert.equal(sugar.amountEatenGrams, 0);
    assert.equal(sugar.percentOfLimit, 0);
  });

  it('falls back to sodium * 2.5 when salt_100g is missing', () => {
    const items = calculateNutritionIntake({ sodium_100g: 0.4 }, 100);
    const salt = items.find((i) => i.id === 'salt')!;
    assert.equal(salt.hasData, true);
    assert.equal(salt.derivedFromSodium, true);
    assert.equal(salt.amountEatenGrams, 1);
    assert.equal(salt.percentOfLimit, 20);
  });

  it('clamps barWidthPercent to 100 while preserving true percentOfLimit > 100', () => {
    const items = calculateNutritionIntake({ sugars_100g: 60 }, 100);
    const sugar = items.find((i) => i.id === 'sugars')!;
    assert.equal(sugar.percentOfLimit, 120);
    assert.equal(sugar.barWidthPercent, 100);
  });

  it('validates Nutri-Score strictly to A-E and never invents a score', () => {
    assert.equal(getNutriScoreGrade('a'), 'A');
    assert.equal(getNutriScoreGrade(' E '), 'E');
    assert.equal(getNutriScoreGrade('unknown'), null);
    assert.equal(getNutriScoreGrade('not-applicable'), null);
    assert.equal(getNutriScoreGrade(undefined), null);
    assert.equal(getNutriScoreGrade(''), null);
  });

  it('formats grams and percentages cleanly', () => {
    assert.equal(formatNutrientGrams(0), '0 g');
    assert.equal(formatNutrientGrams(0.04), '0.04 g');
    assert.equal(formatNutrientGrams(12.5), '12.5 g');
    assert.equal(formatLimitPercent(0), '0%');
    assert.equal(formatLimitPercent(0.3), '0.3%');
    assert.equal(formatLimitPercent(25.4), '25%');
  });
});
