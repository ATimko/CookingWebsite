import test from 'node:test';
import assert from 'node:assert/strict';
import {
	formatAbsoluteDateTime,
	formatCookingTime,
	getFirstIncompleteStepIndex,
	stripIngredientMeasurement,
} from './recipeDisplay.js';

test('formats absolute timestamps with date, year, and time', () => {
	const localTimestamp = new Date(2026, 11, 6, 6, 17).toISOString();
	const formatted = formatAbsoluteDateTime(localTimestamp);

	assert.match(formatted, /^Dec 6, 2026, \d{1,2}:17 [AP]M$/);
	assert.equal(formatAbsoluteDateTime('not-a-date'), '');
});

test('formats cooking times as hours and minutes when needed', () => {
	assert.equal(formatCookingTime(90), '1 hr 30 mins');
	assert.equal(formatCookingTime(60), '1 hr');
	assert.equal(formatCookingTime(120), '2 hrs');
	assert.equal(formatCookingTime(1), '1 min');
	assert.equal(formatCookingTime(45), '45 mins');
});

test('finds the first incomplete recipe step even when later steps are complete', () => {
	assert.equal(getFirstIncompleteStepIndex(4, []), 0);
	assert.equal(getFirstIncompleteStepIndex(4, [0, 2]), 1);
	assert.equal(getFirstIncompleteStepIndex(4, [0, 1, 2, 3]), -1);
});

test('hides abbreviated and spelled-out measurement units in recipe views', () => {
	const measuredIngredients = [
		'1 (Tsp) Teaspoon cinnamon',
		'2 (Tbsp) Tablespoon olive oil',
		'1 (C) Cup flour',
		'200 (g) Gram pasta',
		'1 (kg) Kilogram potatoes',
		'1 Dash salt',
		'1 Pinch pepper',
		'8 (oz) Ounce noodles',
		'1 (lb) Pound apples',
		'100 (mL) Milliliter broth',
		'1 (L) Liter water',
		'2 (fl oz) Fluid Ounce cream',
		'1 (pt) Pint berries',
		'1 (qt) Quart stock',
		'1 (gal) Gallon water',
	];
	const expectedIngredients = [
		'Cinnamon',
		'Olive oil',
		'Flour',
		'Pasta',
		'Potatoes',
		'Salt',
		'Pepper',
		'Noodles',
		'Apples',
		'Broth',
		'Water',
		'Cream',
		'Berries',
		'Stock',
		'Water',
	];

	assert.deepEqual(measuredIngredients.map(stripIngredientMeasurement), expectedIngredients);
});
