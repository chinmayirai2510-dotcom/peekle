import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseIngredientsText } from './parseIngredients';

describe('parseIngredientsText', () => {
  it('starts after INGREDIENTS heading and preserves exact wording and order', () => {
    const parsed = parseIngredientsText(
      'Nutrition info. INGREDIENTS: Sugar, Skimmed Milk Powder; Cocoa Butter, Soy Lecithin',
    );
    assert.equal(parsed.hasIngredientsHeading, true);
    assert.equal(parsed.textBeforeHeading, 'Nutrition info.');
    assert.deepEqual(parsed.ingredients, [
      'Sugar',
      'Skimmed Milk Powder',
      'Cocoa Butter',
      'Soy Lecithin',
    ]);
    assert.deepEqual(parsed.precautionaryStatements, []);
  });

  it('uses the full text when no INGREDIENTS heading is present', () => {
    const parsed = parseIngredientsText('Water, Sugar, Citric Acid, Natural Flavour');
    assert.equal(parsed.hasIngredientsHeading, false);
    assert.equal(parsed.textBeforeHeading, '');
    assert.deepEqual(parsed.ingredients, [
      'Water',
      'Sugar',
      'Citric Acid',
      'Natural Flavour',
    ]);
  });

  it('keeps simple and nested brackets in a single row without splitting inside them', () => {
    const parsed = parseIngredientsText(
      'INGREDIENTS: Potatoes, Vegetable Powders (Onion, Garlic), Seasoning [Salt, Extract (Barley, Soy), Herbs], Palm Oil',
    );
    assert.deepEqual(parsed.ingredients, [
      'Potatoes',
      'Vegetable Powders (Onion, Garlic)',
      'Seasoning [Salt, Extract (Barley, Soy), Herbs]',
      'Palm Oil',
    ]);
  });

  it('separates "may contain" and shared-equipment statements out of the ingredient rows', () => {
    const parsed = parseIngredientsText(
      'INGREDIENTS: Wheat Flour, Sugar, Salt. May contain traces of milk, peanuts. Produced on shared equipment with eggs and tree nuts.',
    );
    assert.deepEqual(parsed.ingredients, ['Wheat Flour', 'Sugar', 'Salt']);
    assert.deepEqual(parsed.precautionaryStatements, [
      'May contain traces of milk, peanuts.',
      'Produced on shared equipment with eggs and tree nuts.',
    ]);
  });

  it('handles comma-separated "may contain" clauses without splitting trace allergens into rows', () => {
    const parsed = parseIngredientsText(
      'Rice flour, corn oil, may contain soy, sesame, peanuts',
    );
    assert.deepEqual(parsed.ingredients, ['Rice flour', 'corn oil']);
    assert.deepEqual(parsed.precautionaryStatements, [
      'may contain soy, sesame, peanuts',
    ]);
  });

  it('does not treat "may contain other ingredients" as the INGREDIENTS heading', () => {
    const parsed = parseIngredientsText(
      'Water, Sugar. May contain other ingredients.',
    );
    assert.equal(parsed.hasIngredientsHeading, false);
    assert.deepEqual(parsed.ingredients, ['Water', 'Sugar']);
    assert.deepEqual(parsed.precautionaryStatements, [
      'May contain other ingredients.',
    ]);
  });

  it('preserves text before INGREDIENTS so allergens outside the table are never hidden', () => {
    const parsed = parseIngredientsText(
      'Contains milk. INGREDIENTS: Sugar, Water, Salt',
    );
    assert.equal(parsed.hasIngredientsHeading, true);
    assert.equal(parsed.textBeforeHeading, 'Contains milk.');
    assert.deepEqual(parsed.ingredients, ['Sugar', 'Water', 'Salt']);
  });
});
