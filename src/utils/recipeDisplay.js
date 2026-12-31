const MEASUREMENT_NUMBER = String.raw`(?:\d+\s+\d+\/\d+|\d+(?:\.\d+)?(?:\/\d+)?|\d+\/\d+|[¼½¾⅓⅔⅛⅜⅝⅞])`;
const MEASUREMENT_UNIT = String.raw`(?:cups?|c|tbsp(?:s)?|tablespoons?|tsp(?:s)?|teaspoons?|ozs?|ounces?|lbs?|pounds?|grams?|gs?|kilograms?|kgs?|milliliters?|millilitres?|mls?|liters?|litres?|ls?|fluid\s+ounces?|pints?|quarts?|gallons?|gals?|cloves?|slices?|pieces?|large|medium|small|handfuls?|pinch(?:es)?|dash(?:es)?|cans?|packages?|bunch(?:es)?|sticks?|sprigs?|heads?|stalks?|sheets?|leaves?|drops?|tins?|jars?)`;
const MEASUREMENT_ABBREVIATION = String.raw`(?:tsp|tbsp|c|g|kg|oz|lb|ml|l|fl\s*oz|pt|qt|gal)`;
const MEASUREMENT_PREFIX = new RegExp(
	`^\\s*((?:about\\s+)?${MEASUREMENT_NUMBER}(?:\\s*(?:[-–]|to)\\s*${MEASUREMENT_NUMBER})?(?:(?:\\s*\\(${MEASUREMENT_ABBREVIATION}\\)(?:\\s+${MEASUREMENT_UNIT}\\b)?)|(?:\\s+${MEASUREMENT_UNIT}\\b))?(?:\\s*\\([^)]*\\))?)(?:\\s+of)?\\s+(.+)$`,
	'i',
);
const ABSOLUTE_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
	year: 'numeric',
});
const ABSOLUTE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
	hour: 'numeric',
	minute: '2-digit',
});

export function formatAbsoluteDateTime(value) {
	if (typeof value !== 'string') return '';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '';
	return `${ABSOLUTE_DATE_FORMAT.format(date)}, ${ABSOLUTE_TIME_FORMAT.format(date)}`;
}

export function formatCookingTime(minutes) {
	const totalMinutes = Number(minutes);
	if (!Number.isFinite(totalMinutes) || totalMinutes < 0) return '';

	const hours = Math.floor(totalMinutes / 60);
	const remainingMinutes = totalMinutes % 60;
	const parts = [];

	if (hours) parts.push(`${hours} hr${hours === 1 ? '' : 's'}`);
	if (remainingMinutes || !hours) {
		parts.push(`${remainingMinutes} min${remainingMinutes === 1 ? '' : 's'}`);
	}

	return parts.join(' ');
}

export function getFirstIncompleteStepIndex(stepCount, completedSteps) {
	return Array.from({ length: stepCount }, (_step, index) => index)
		.find((index) => !completedSteps.includes(index)) ?? -1;
}

function capitalizeIngredient(value) {
	return value.replace(/^(\s*)([a-z])/i, (_match, spacing, firstLetter) => `${spacing}${firstLetter.toUpperCase()}`);
}

export function formatIngredient(ingredient) {
	const ingredientName = (typeof ingredient === 'string' ? ingredient : ingredient.name)
		.trim()
		.replace(/\s+([,;:])/g, '$1')
		.replace(/\(\s+/g, '(')
		.replace(/\s+\)/g, ')');
	const trailingMeasurement = ingredientName.match(/^(.+?)\s+[—–-]\s+(.+)$/);
	const reversedIngredient = trailingMeasurement && `${trailingMeasurement[2]} ${trailingMeasurement[1]}`;
	const normalized = reversedIngredient && MEASUREMENT_PREFIX.test(reversedIngredient) ? reversedIngredient : ingredientName;
	const match = normalized.match(MEASUREMENT_PREFIX);
	if (!match) return capitalizeIngredient(normalized);
	return `${match[1]} ${capitalizeIngredient(match[2])}`;
}

export function stripIngredientMeasurement(ingredient) {
	const formatted = formatIngredient(ingredient);
	const match = formatted.match(MEASUREMENT_PREFIX);
	return match ? match[2].trim() : formatted.trim();
}
