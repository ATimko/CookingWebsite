import test from 'node:test';
import assert from 'node:assert/strict';
import { stripIngredientMeasurement } from './recipeDisplay.js';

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
