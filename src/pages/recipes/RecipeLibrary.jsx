import { useEffect, useId, useRef, useState } from 'react';
import {
	BookOpen,
	ChevronDown,
	ClipboardPaste,
	ExternalLink,
	FileDown,
	FileUp,
	Globe2,
	ImagePlus,
	Menu,
	Pencil,
	Plus,
	Save,
	Search,
	Trash2,
	Utensils,
	X,
} from 'lucide-react';

import {
	exportRecipesJson,
	exportRecipesText,
	filterDuplicateRecipes,
	getRecipeImageSrc,
	normalizeRecipe,
	parseRecipeFile,
	parsePastedRecipeText,
} from '../../utils/recipeFiles';
import { formatAbsoluteDateTime, formatCookingTime } from '../../utils/recipeDisplay';
import Pagination from './Pagination';

const MAX_UPLOAD_FILE_BYTES = 20 * 1024 * 1024;
const MAX_RESIZED_IMAGE_BYTES = 180 * 1024;
const SAVED_RECIPES_PER_PAGE = 5;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const RECIPE_CATEGORIES = ['My recipes', 'Weeknight', 'Plant-based', 'One-pot', 'Quick & easy', 'Something sweet'];
const MEASUREMENT_UNITS = [
	'(Tsp) Teaspoon',
	'(Tbsp) Tablespoon',
	'(C) Cup',
	'(g) Gram',
	'(kg) Kilogram',
	'Dash',
	'Pinch',
	'(oz) Ounce',
	'(lb) Pound',
	'(mL) Milliliter',
	'(L) Liter',
	'(fl oz) Fluid Ounce',
	'(pt) Pint',
	'(qt) Quart',
	'(gal) Gallon',
];
const UNITS_WITH_OPTIONAL_QUANTITY = new Set(['Dash', 'Pinch']);
const FRACTION_SHORTCUTS = ['3/4', '1/2', '1/3', '1/4', '1/8', '1/16'];
const QUANTITY_PATTERN_SOURCE = String.raw`(?:(?:\d+(?:\.\d+)?|\.\d+)\s+\d+\/\d+|\d+(?:\.\d+)?|\.\d+|\d+\/\d+)`;
const QUANTITY_PATTERN = new RegExp(`^${QUANTITY_PATTERN_SOURCE}$`);
const QUANTITY_LINE_PATTERN = new RegExp(`^(${QUANTITY_PATTERN_SOURCE})(?:\\s+(.*))?$`);
const MEASUREMENT_UNIT_PATTERN = new RegExp(
	'^((?:teaspoons?|tsp)|(?:tablespoons?|tbsp)|(?:cups?|c)|(?:kilograms?|kgs?|kg)|(?:grams?|g)|dash(?:es)?|pinch(?:es)?|(?:ounces?|oz)|(?:pounds?|lbs?|lb)|(?:milliliters?|millilitres?|ml)|(?:liters?|litres?|l)|(?:fluid\\s+ounces?|fl\\s+oz)|(?:pints?|pt)|(?:quarts?|qt)|(?:gallons?|gal))(?:\\s+(.*))?$',
	'i',
);
const MEASUREMENT_UNIT_LABELS = {
	teaspoon: '(Tsp) Teaspoon',
	tsp: '(Tsp) Teaspoon',
	tablespoon: '(Tbsp) Tablespoon',
	tbsp: '(Tbsp) Tablespoon',
	cup: '(C) Cup',
	c: '(C) Cup',
	gram: '(g) Gram',
	g: '(g) Gram',
	kilogram: '(kg) Kilogram',
	kg: '(kg) Kilogram',
	dash: 'Dash',
	pinch: 'Pinch',
	ounce: '(oz) Ounce',
	oz: '(oz) Ounce',
	pound: '(lb) Pound',
	lb: '(lb) Pound',
	milliliter: '(mL) Milliliter',
	millilitre: '(mL) Milliliter',
	ml: '(mL) Milliliter',
	liter: '(L) Liter',
	litre: '(L) Liter',
	l: '(L) Liter',
	'fluid ounce': '(fl oz) Fluid Ounce',
	'fl oz': '(fl oz) Fluid Ounce',
	pint: '(pt) Pint',
	pt: '(pt) Pint',
	quart: '(qt) Quart',
	qt: '(qt) Quart',
	gallon: '(gal) Gallon',
	gal: '(gal) Gallon',
};

let nextDraftRowId = 0;

function createIngredientDraft(ingredient = '') {
	nextDraftRowId += 1;
	return { id: `draft-row-${nextDraftRowId}`, quantity: '', unit: '', name: ingredient };
}

function createInstructionDraft(text = '') {
	nextDraftRowId += 1;
	return { id: `draft-row-${nextDraftRowId}`, text };
}

function createEmptyDraft() {
	return {
		title: '',
		category: 'My recipes',
		description: '',
		author: 'You',
		time: '',
		servings: '',
		image: '',
		source: '',
		sourceUrl: '',
		originalSourceUrl: '',
		attribution: '',
		ingredients: [createIngredientDraft()],
		instructions: [createInstructionDraft()],
	};
}

function parseQuantityValue(value) {
	const quantity = value.trim();
	if (!quantity) return null;
	if (!QUANTITY_PATTERN.test(quantity)) return Number.NaN;

	const mixedFraction = quantity.match(/^((?:\d+(?:\.\d+)?|\.\d+))\s+(\d+)\/(\d+)$/);
	if (mixedFraction) {
		const denominator = Number(mixedFraction[3]);
		return denominator ? Number(mixedFraction[1]) + Number(mixedFraction[2]) / denominator : Number.NaN;
	}

	const fraction = quantity.match(/^(\d+)\/(\d+)$/);
	if (fraction) {
		const denominator = Number(fraction[2]);
		return denominator ? Number(fraction[1]) / denominator : Number.NaN;
	}

	return Number(quantity);
}

function applyFractionShortcut(quantity, fraction) {
	const currentQuantity = quantity.trim();
	const mixedFraction = currentQuantity.match(/^((?:\d+(?:\.\d+)?|\.\d+))\s+\d+\/\d+$/);
	if (mixedFraction) return `${mixedFraction[1]} ${fraction}`;

	const wholeQuantity = currentQuantity.match(/^(?:\d+(?:\.\d+)?|\.\d+)$/);
	return wholeQuantity ? `${currentQuantity} ${fraction}` : fraction;
}

function parseIngredientLine(value) {
	const line = value.trim();
	const quantityMatch = line.match(QUANTITY_LINE_PATTERN);
	if (!quantityMatch) {
		const unitMatch = line.match(MEASUREMENT_UNIT_PATTERN);
		const matchedUnit = unitMatch?.[1].toLowerCase().replace(/es$/, '').replace(/s$/, '');
		const unit = matchedUnit ? MEASUREMENT_UNIT_LABELS[matchedUnit] : '';
		if (unit && UNITS_WITH_OPTIONAL_QUANTITY.has(unit)) {
			return { ...createIngredientDraft(), unit, name: unitMatch[2] || '' };
		}
		return createIngredientDraft(line);
	}

	const quantity = quantityMatch[1];
	const remainder = quantityMatch[2] || '';
	const unitMatch = remainder.match(MEASUREMENT_UNIT_PATTERN);
	const matchedUnit = unitMatch?.[1].toLowerCase().replace(/es$/, '').replace(/s$/, '');
	const unit = matchedUnit ? MEASUREMENT_UNIT_LABELS[matchedUnit] : '';

	return {
		quantity,
		unit,
		name: unitMatch ? unitMatch[2] || '' : remainder,
	};
}

function pluralizeUnit(unit, quantityValue) {
	if (!(quantityValue > 1)) return unit;
	return `${unit}'s`;
}

function ingredientRowsToStrings(rows) {
	return rows
		.map((row) => ({
			quantity: row.quantity.trim(),
			unit: row.unit,
			name: row.name.trim().replace(/^./, (firstLetter) => firstLetter.toUpperCase()),
		}))
		.filter((row) => row.quantity || row.unit || row.name)
		.map((row) => {
			const quantityValue = parseQuantityValue(row.quantity);
			if (Number.isNaN(quantityValue)) {
				throw new Error('Ingredient quantities must be numbers or fractions, such as 1, 0.5, or 3/4.');
			}
			if (row.unit && quantityValue === null && !UNITS_WITH_OPTIONAL_QUANTITY.has(row.unit)) {
				throw new Error('Enter a quantity before selecting a measurement.');
			}
			if (!row.name) {
				throw new Error('Enter an ingredient name for each row with a quantity or measurement.');
			}

			const unit = row.unit ? pluralizeUnit(row.unit, quantityValue) : '';
			return [row.quantity, unit, row.name].filter(Boolean).join(' ');
		});
}

function getBase64Size(dataUrl) {
	const payload = dataUrl.slice(dataUrl.indexOf(',') + 1);
	const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
	return (payload.length * 3) / 4 - padding;
}

async function resizeRecipeImage(file) {
	if (!IMAGE_TYPES.has(file.type)) throw new Error('Choose a JPEG, PNG, or WebP image.');
	if (file.size > MAX_UPLOAD_FILE_BYTES) throw new Error('Image files must be 20 MB or smaller.');

	const objectUrl = URL.createObjectURL(file);
	try {
		const image = new Image();
		await new Promise((resolve, reject) => {
			image.onload = resolve;
			image.onerror = () => reject(new Error('This image could not be opened.'));
			image.src = objectUrl;
		});
		if (!image.naturalWidth || !image.naturalHeight) throw new Error('This image has invalid dimensions.');

		const canvas = document.createElement('canvas');
		const context = canvas.getContext('2d');
		if (!context) throw new Error('Image resizing is not supported in this browser.');

		for (let width = 1200; width >= 480; width = Math.floor(width * 0.8)) {
			const height = Math.round((width * 2) / 3);
			canvas.width = width;
			canvas.height = height;
			const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
			const drawnWidth = image.naturalWidth * scale;
			const drawnHeight = image.naturalHeight * scale;
			context.fillStyle = '#fff';
			context.fillRect(0, 0, width, height);
			context.drawImage(image, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);

			for (const quality of [0.82, 0.72, 0.62, 0.52]) {
				const resized = canvas.toDataURL('image/jpeg', quality);
				if (getBase64Size(resized) <= MAX_RESIZED_IMAGE_BYTES) return resized;
			}
		}
		throw new Error('This image could not be compressed enough. Try a different image.');
	} finally {
		URL.revokeObjectURL(objectUrl);
	}
}

function downloadFile(filename, type, contents) {
	const url = URL.createObjectURL(new Blob([contents], { type }));
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	link.hidden = true;
	document.body.append(link);
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function recipeExportFilename(title, extension) {
	const slug = title
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '') || 'recipe';
	return `${slug}.${extension}`;
}

function toDraft(recipe) {
	return {
		...createEmptyDraft(),
		...recipe,
		time: recipe.time ? String(recipe.time) : '',
		image: recipe.image || '',
		ingredients: recipe.ingredients.map(parseIngredientLine),
		instructions: recipe.steps.map(createInstructionDraft),
	};
}

function sourceName(url) {
	try {
		return new URL(url).hostname.replace(/^www\./i, '');
	} catch (error) {
		return '';
	}
}

function MeasurementDropdown({ label, onChange, quantity, value }) {
	const [isOpen, setIsOpen] = useState(false);
	const dropdownRef = useRef(null);
	const triggerRef = useRef(null);
	const optionRefs = useRef([]);
	const listId = `measurement-options-${useId()}`;
	const selectedIndex = value ? MEASUREMENT_UNITS.indexOf(value) + 1 : 0;
	const options = ['', ...MEASUREMENT_UNITS];

	useEffect(() => {
		if (!isOpen) return undefined;
		const closeOnOutsideClick = (event) => {
			if (!dropdownRef.current?.contains(event.target)) setIsOpen(false);
		};
		document.addEventListener('pointerdown', closeOnOutsideClick);
		return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
	}, [isOpen]);

	useEffect(() => {
		if (!isOpen) return;
		const selectedOption = optionRefs.current[selectedIndex] || optionRefs.current[0];
		selectedOption?.scrollIntoView({ block: 'nearest' });
		selectedOption?.focus();
	}, [isOpen, selectedIndex]);

	const focusOption = (index) => {
		const nextIndex = (index + options.length) % options.length;
		optionRefs.current[nextIndex]?.focus();
	};

	const handleTriggerKeyDown = (event) => {
		if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) return;
		event.preventDefault();
		setIsOpen(true);
	};

	const handleOptionKeyDown = (event, index) => {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			focusOption(index + 1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			focusOption(index - 1);
		} else if (event.key === 'Home') {
			event.preventDefault();
			focusOption(0);
		} else if (event.key === 'End') {
			event.preventDefault();
			focusOption(options.length - 1);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			setIsOpen(false);
			triggerRef.current?.focus();
		}
	};

	const selectUnit = (unit) => {
		onChange(unit);
		setIsOpen(false);
		triggerRef.current?.focus();
	};

	return (
		<div
			className="measurement-dropdown"
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
			}}
			ref={dropdownRef}
		>
			<button
				aria-controls={listId}
				aria-expanded={isOpen}
				aria-haspopup="listbox"
				aria-label={label}
				className="editor-control measurement-dropdown-trigger"
				onClick={() => setIsOpen((open) => !open)}
				onKeyDown={handleTriggerKeyDown}
				ref={triggerRef}
				type="button"
			>
				<span>{value ? pluralizeUnit(value, quantity) : 'Unit'}</span>
				<ChevronDown size={14} aria-hidden="true" />
			</button>
			{isOpen && (
				<div aria-label={`${label} options`} className="measurement-dropdown-menu" id={listId} role="listbox">
					{options.map((unit, index) => (
						<button
							aria-selected={value === unit}
							className="measurement-dropdown-option"
							key={unit || 'empty-unit'}
							onClick={() => selectUnit(unit)}
							onKeyDown={(event) => handleOptionKeyDown(event, index)}
							ref={(element) => { optionRefs.current[index] = element; }}
							role="option"
							tabIndex={index === selectedIndex ? 0 : -1}
							type="button"
						>
							{unit ? pluralizeUnit(unit, quantity) : 'Unit'}
						</button>
					))}
				</div>
			)}
		</div>
	);
}

export default function RecipeLibrary({
	recipes,
	onSave,
	onDelete,
	onImport,
	onView,
	showMeasurements,
	formatIngredient,
	stripIngredientMeasurement,
	onUnsavedChange,
	onCancelNavigationWarning,
	onDiscardNavigation,
	navigationWarningRequest,
}) {
	const [draft, setDraft] = useState(createEmptyDraft);
	const [editingId, setEditingId] = useState('');
	const [recipeUrl, setRecipeUrl] = useState('');
	const [pastedRecipeText, setPastedRecipeText] = useState('');
	const [permissionConfirmed, setPermissionConfirmed] = useState(false);
	const [importedVia, setImportedVia] = useState('');
	const [isDraftDirty, setIsDraftDirty] = useState(false);
	const [isUrlSectionOpen, setIsUrlSectionOpen] = useState(false);
	const [isPasteSectionOpen, setIsPasteSectionOpen] = useState(false);
	const [isEditorSectionOpen, setIsEditorSectionOpen] = useState(false);
	const [savedRecipePage, setSavedRecipePage] = useState(1);
	const [savedRecipeSearch, setSavedRecipeSearch] = useState('');
	const [pendingRecipeImport, setPendingRecipeImport] = useState(null);
	const [recipeToDelete, setRecipeToDelete] = useState(null);
	const [editorRowToDelete, setEditorRowToDelete] = useState(null);
	const [draggedIngredientIndex, setDraggedIngredientIndex] = useState(null);
	const [draggedInstructionIndex, setDraggedInstructionIndex] = useState(null);
	const [unsavedWarningAction, setUnsavedWarningAction] = useState('');
	const [saveHighlightRequest, setSaveHighlightRequest] = useState(0);
	const [isSaveButtonHighlighted, setIsSaveButtonHighlighted] = useState(false);
	const [isParsing, setIsParsing] = useState(false);
	const [isProcessingImage, setIsProcessingImage] = useState(false);
	const [isDraggingImage, setIsDraggingImage] = useState(false);
	const [isImageDeleteConfirmationOpen, setIsImageDeleteConfirmationOpen] = useState(false);
	const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
	const [message, setMessage] = useState(null);
	const fileInput = useRef(null);
	const imageFileInput = useRef(null);
	const saveButtonRef = useRef(null);
	const savedRecipeListRef = useRef(null);
	const hasAnyIngredient = draft.ingredients.some((ingredient) => (
		ingredient.quantity.trim() || ingredient.unit || ingredient.name.trim()
	));
	const hasAnyInstruction = draft.instructions.some((instruction) => instruction.text.trim());
	const hasDraftContent = Boolean(
		draft.title.trim()
		|| draft.category !== 'My recipes'
		|| draft.description.trim()
		|| draft.author.trim() !== 'You'
		|| draft.time.trim()
		|| draft.servings.trim()
		|| draft.image
		|| draft.source.trim()
		|| draft.sourceUrl.trim()
		|| draft.originalSourceUrl.trim()
		|| draft.attribution.trim()
		|| hasAnyIngredient
		|| hasAnyInstruction
	);
	const hasUnsavedRecipe = isDraftDirty && (Boolean(editingId) || hasDraftContent);
	const isUrlImportDisabled = importedVia === 'paste' || isParsing;
	const isPasteImportDisabled = importedVia === 'url' || isParsing;
	const orderedSavedRecipes = [...recipes].reverse();
	const normalizedSavedRecipeSearch = savedRecipeSearch.trim().toLocaleLowerCase();
	const filteredSavedRecipes = orderedSavedRecipes.filter((recipe) => {
		const ingredients = recipe.ingredients
			.map((ingredient) => (typeof ingredient === 'string' ? ingredient : ingredient?.name || ''))
			.join(' ');
		return `${recipe.title} ${recipe.category} ${ingredients}`
			.toLocaleLowerCase()
			.includes(normalizedSavedRecipeSearch);
	});
	const savedRecipePageCount = Math.max(1, Math.ceil(filteredSavedRecipes.length / SAVED_RECIPES_PER_PAGE));
	const displayedSavedRecipePage = Math.min(savedRecipePage, savedRecipePageCount);
	const visibleSavedRecipes = filteredSavedRecipes.slice(
		(displayedSavedRecipePage - 1) * SAVED_RECIPES_PER_PAGE,
		displayedSavedRecipePage * SAVED_RECIPES_PER_PAGE,
	);
	const changeSavedRecipePage = (page) => {
		setSavedRecipePage(page);
		if (savedRecipeListRef.current) {
			savedRecipeListRef.current.scrollTop = 0;
			savedRecipeListRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
		}
	};
	const updateTimePart = (part, value) => {
		const currentMinutes = Number(draft.time) || 0;
		let hours = Math.floor(currentMinutes / 60);
		let minutes = currentMinutes % 60;

		if (part === 'hours') hours = Math.min(168, Math.max(0, Number(value) || 0));
		else minutes = Math.max(0, Number(value) || 0);

		const maxMinutes = Math.max(0, Math.min(59, 10080 - hours * 60));
		minutes = Math.min(minutes, maxMinutes);
		const totalMinutes = Math.min(10080, hours * 60 + minutes);
		updateDraft('time', totalMinutes ? String(totalMinutes) : '');
	};

	useEffect(() => {
		onUnsavedChange(hasUnsavedRecipe);
	}, [hasUnsavedRecipe, onUnsavedChange]);

	useEffect(() => {
		if (navigationWarningRequest) setUnsavedWarningAction('navigate');
	}, [navigationWarningRequest]);

	useEffect(() => {
		if (!saveHighlightRequest) return undefined;

		saveButtonRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		setIsSaveButtonHighlighted(true);
		const timeoutId = window.setTimeout(() => setIsSaveButtonHighlighted(false), 3500);
		return () => window.clearTimeout(timeoutId);
	}, [saveHighlightRequest]);

	const updateDraft = (field, value) => {
		setIsDraftDirty(true);
		setDraft((current) => ({ ...current, [field]: value }));
	};
	const updateIngredient = (index, field, value) => {
		setIsDraftDirty(true);
		setDraft((current) => ({
			...current,
			ingredients: current.ingredients.map((ingredient, ingredientIndex) => (
				ingredientIndex === index ? { ...ingredient, [field]: value } : ingredient
			)),
		}));
	};
	const updateInstruction = (index, text) => {
		setIsDraftDirty(true);
		setDraft((current) => ({
			...current,
			instructions: current.instructions.map((instruction, instructionIndex) => (
				instructionIndex === index ? { ...instruction, text } : instruction
			)),
		}));
	};
	const addIngredient = () => {
		setDraft((current) => ({
			...current,
			ingredients: [...current.ingredients, createIngredientDraft()],
		}));
	};
	const addInstruction = () => {
		setDraft((current) => ({
			...current,
			instructions: [...current.instructions, createInstructionDraft()],
		}));
	};
	const removeIngredient = (index) => {
		const ingredientToRemove = draft.ingredients[index];
		if (!ingredientToRemove) return;
		if (
			draft.ingredients.length === 1
			&& !ingredientToRemove.quantity.trim()
			&& !ingredientToRemove.unit
			&& !ingredientToRemove.name.trim()
		) return;
		setIsDraftDirty(true);
		setDraft((current) => {
			if (!current.ingredients[index]) return current;
			if (current.ingredients.length === 1) {
				return { ...current, ingredients: [createIngredientDraft()] };
			}

			return { ...current, ingredients: current.ingredients.filter((_, ingredientIndex) => ingredientIndex !== index) };
		});
	};
	const removeInstruction = (index) => {
		const instructionToRemove = draft.instructions[index];
		if (!instructionToRemove) return;
		if (draft.instructions.length === 1 && !instructionToRemove.text.trim()) return;
		setIsDraftDirty(true);
		setDraft((current) => {
			if (!current.instructions[index]) return current;
			if (current.instructions.length === 1) {
				return { ...current, instructions: [createInstructionDraft()] };
			}
			return { ...current, instructions: current.instructions.filter((_, instructionIndex) => instructionIndex !== index) };
		});
	};
	const reorderDraftRows = (field, fromIndex, toIndex) => {
		if (fromIndex === null || fromIndex === toIndex) return;
		setIsDraftDirty(true);
		setDraft((current) => {
			const rows = [...current[field]];
			const [movedRow] = rows.splice(fromIndex, 1);
			rows.splice(toIndex, 0, movedRow);
			return { ...current, [field]: rows };
		});
	};
	const confirmEditorRowDelete = () => {
		if (!editorRowToDelete) return;
		if (editorRowToDelete.type === 'ingredient') removeIngredient(editorRowToDelete.index);
		else removeInstruction(editorRowToDelete.index);
		setEditorRowToDelete(null);
	};

	const processImageFile = async (file) => {
		if (!file) return;
		setIsProcessingImage(true);
		setMessage(null);
		try {
			const resizedImage = await resizeRecipeImage(file);
			updateDraft('image', resizedImage);
			setMessage({ type: 'success', text: 'Image resized and ready. It replaces any image URL.' });
		} catch (error) {
			setMessage({ type: 'error', text: error.message });
		} finally {
			setIsProcessingImage(false);
			if (imageFileInput.current) imageFileInput.current.value = '';
		}
	};

	const confirmDeleteImage = () => {
		updateDraft('image', '');
		setIsImageDeleteConfirmationOpen(false);
	};

	const dropImageFile = (event) => {
		event.preventDefault();
		setIsDraggingImage(false);
		if (!isProcessingImage) processImageFile(event.dataTransfer.files?.[0]);
	};

	const resetForm = () => {
		setDraft(createEmptyDraft());
		setEditingId('');
		setHasAttemptedSubmit(false);
		setRecipeUrl('');
		setPastedRecipeText('');
		setPermissionConfirmed(false);
		setImportedVia('');
		setIsDraftDirty(false);
		setIsUrlSectionOpen(false);
		setIsPasteSectionOpen(false);
		setIsEditorSectionOpen(false);
	};

	const parseUrl = async (urlToParse = recipeUrl) => {
		if (importedVia === 'paste') return;
		const recipePageUrl = typeof urlToParse === 'string'
			? urlToParse
			: recipeUrl;

		if (!permissionConfirmed) {
			setMessage({
				type: 'error',
				text: 'Confirm that you own or have permission to reuse this recipe before importing it.'
			});
			return;
		}

		setIsParsing(true);
		setMessage(null);

		const configuredParser = import.meta.env.VITE_RECIPE_IMPORT_API_URL?.trim();

		try {
			console.log('Recipe import started');
			console.log('Configured API URL:', configuredParser);

			const parserEndpoint = configuredParser
				? new URL('/api/recipes/parse', configuredParser).toString()
				: '/api/recipes/parse';

			console.log('Recipe parser endpoint:', parserEndpoint);
			console.log('Sending recipe request...');

			const response = await fetch(parserEndpoint, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					url: recipePageUrl.trim(),
					permissionConfirmed
				}),
			});

			console.log('API response status:', response.status);

			if (!response.headers.get('content-type')?.includes('application/json')) {
				throw new Error(
					configuredParser
						? 'The Stealth-Requests API did not return JSON. Check the API URL and service logs.'
						: 'This deployed site has no recipe import API configured. Set the VITE_RECIPE_IMPORT_API_URL GitHub Actions variable to your hosted Stealth-Requests API URL.'
				);
			}

			const result = await response.json();

			console.log('Recipe API response:', result);

			if (!response.ok) {
				throw new Error(
					result.error ||
					result.detail ||
					`Recipe import failed (${response.status}).`
				);
			}

			setDraft({
				...createEmptyDraft(),
				...result.recipe,
				category: 'My recipes',
				time: result.recipe.time == null ? '' : String(result.recipe.time),
				ingredients: result.recipe.ingredients.map(parseIngredientLine),
				instructions: result.recipe.steps.map(createInstructionDraft),
				sourceUrl: result.recipe.sourceUrl || recipePageUrl.trim(),
			});

			setEditingId('');
			setIsDraftDirty(true);
			setHasAttemptedSubmit(false);
			setImportedVia('url');
			setIsUrlSectionOpen(true);
			setIsPasteSectionOpen(false);
			setIsEditorSectionOpen(true);

			setMessage({
				type: 'success',
				text: 'Recipe details found. Review and edit them before saving.'
			});

		} catch (error) {
			console.error('Recipe import error:', error);

			setMessage({
				type: 'error',
				text: error instanceof TypeError
					? (
						configuredParser
							? 'The Stealth-Requests API could not be reached. Check that the service is running and allows this site in ALLOWED_ORIGINS.'
							: 'The local recipe parser is unavailable. Restart the Vite development server, or configure VITE_RECIPE_IMPORT_API_URL for the deployed site.'
					)
					: error.message,
			});

		} finally {
			setIsParsing(false);
		}
	};

	const importPastedRecipe = () => {
		setMessage(null);
		try {
			if (importedVia === 'url') return;
			const { steps, ...recipe } = parsePastedRecipeText(pastedRecipeText);
			setDraft({
				...createEmptyDraft(),
				...recipe,
				category: RECIPE_CATEGORIES.includes(recipe.category) ? recipe.category : 'My recipes',
				ingredients: recipe.ingredients.map(parseIngredientLine),
				instructions: steps.map(createInstructionDraft),
			});
			setEditingId('');
			setIsDraftDirty(true);
			setHasAttemptedSubmit(false);
			setImportedVia('paste');
			setIsUrlSectionOpen(false);
			setIsPasteSectionOpen(true);
			setIsEditorSectionOpen(true);
			setMessage({ type: 'success', text: 'Recipe details found. Review and edit them before saving.' });
		} catch (error) {
			setMessage({ type: 'error', text: error.message });
		}
	};

	const saveDraft = (event) => {
		event.preventDefault();
		try {
			const sourceUrl = draft.sourceUrl.trim();
			const recipe = normalizeRecipe({
				...draft,
				id: editingId || undefined,
				createdAt: recipes.find((item) => item.id === editingId)?.createdAt,
				time: String(draft.time ?? '').trim() ? Number(draft.time) : null,
				ingredients: ingredientRowsToStrings(draft.ingredients),
				steps: draft.instructions.map((instruction) => instruction.text),
				source: draft.source.trim() || sourceName(sourceUrl),
				sourceUrl,
				originalSourceUrl: draft.originalSourceUrl || sourceUrl,
				attribution: draft.attribution || draft.author,
			});
			onSave(recipe);
			setSavedRecipePage(1);
			setMessage({ type: 'success', text: editingId ? 'Your recipe has been updated.' : 'Your recipe has been saved on this device.' });
			resetForm();
		} catch (error) {
			setMessage({ type: 'error', text: error.message });
		}
	};

	const importFile = async (event) => {
		const file = event.target.files?.[0];
		if (!file) return;
		setMessage(null);
		try {
			if (file.size > 5 * 1024 * 1024) throw new Error('Recipe files must be 5 MB or smaller.');
			const imported = parseRecipeFile(await file.text(), file.name);
			setPendingRecipeImport(imported);
		} catch (error) {
			setMessage({ type: 'error', text: error.message });
		} finally {
			event.target.value = '';
		}
	};

	const completeRecipeImport = (importedRecipes) => {
		const { recipesToAdd, duplicateTitles } = filterDuplicateRecipes(recipes, importedRecipes);
		if (recipesToAdd.length) onImport(recipesToAdd);
		setSavedRecipePage(1);
		setMessage(duplicateTitles.length
			? {
				type: 'warning',
				text: `${recipesToAdd.length ? `Added ${recipesToAdd.length} recipe${recipesToAdd.length === 1 ? '' : 's'}. ` : 'No recipes added. '}Skipped identical duplicate${duplicateTitles.length === 1 ? '' : 's'}: ${duplicateTitles.join(', ')}.`,
			}
			: { type: 'success', text: `Added ${recipesToAdd.length} recipe${recipesToAdd.length === 1 ? '' : 's'} to your recipes on this device.` });
		setPendingRecipeImport(null);
	};

	const editRecipe = (recipe) => {
		setDraft(toDraft(recipe));
		setEditingId(recipe.id);
		setIsDraftDirty(false);
		setHasAttemptedSubmit(false);
		setMessage(null);
		setIsEditorSectionOpen(true);
		document.getElementById('recipe-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	};

	const removeRecipe = (recipe) => {
		setMessage(null);
		setRecipeToDelete(recipe);
	};

	const confirmRemoveRecipe = () => {
		if (!recipeToDelete) return;
		try {
			onDelete(recipeToDelete.id);
			if (editingId === recipeToDelete.id) resetForm();
			setMessage({ type: 'success', text: 'Recipe removed from this device.' });
		} catch (error) {
			setMessage({ type: 'error', text: error.message || 'The recipe could not be deleted.' });
		} finally {
			setRecipeToDelete(null);
		}
	};

	const showUnsavedWarning = (action) => {
		setUnsavedWarningAction(action);
	};
	const reviewUnsavedRecipe = () => {
		setUnsavedWarningAction('');
		onCancelNavigationWarning();
		setIsEditorSectionOpen(true);
		setSaveHighlightRequest((request) => request + 1);
	};
	const discardUnsavedRecipe = () => {
		const shouldNavigate = unsavedWarningAction === 'navigate';
		resetForm();
		setMessage(null);
		setUnsavedWarningAction('');
		if (shouldNavigate) onDiscardNavigation();
	};
	const exportRecipe = (recipe, format) => {
		const isJson = format === 'json';
		downloadFile(
			recipeExportFilename(recipe.title, format === 'json' ? 'json' : 'txt'),
			isJson ? 'application/json' : 'text/plain;charset=utf-8',
			isJson ? exportRecipesJson([recipe]) : exportRecipesText([recipe]),
		);
	};

	return (
		<section className="recipe-library" id="my-recipes">
			<div className="library-heading">
				<div>
					<span className="eyebrow"><span className="eyebrow-line" /> YOUR PERSONAL COOKBOOK</span>
					<h1>Recipes from your kitchen.</h1>
					<p>Create a recipe, bring in one you own from a website, or keep a local backup of your collection.</p>
				</div>
				<div className="library-file-actions">
					<button className="button-secondary" disabled={!recipes.length} onClick={() => downloadFile('grassy-recipes.json', 'application/json', exportRecipesJson(recipes))} type="button"><FileDown size={15} /> Export JSON</button>
					<button className="button-secondary" disabled={!recipes.length} onClick={() => downloadFile('grassy-recipes.txt', 'text/plain;charset=utf-8', exportRecipesText(recipes))} type="button"><FileDown size={15} /> Export text</button>
					<label className="button-secondary library-import-button"><FileUp size={15} /> Import file<input ref={fileInput} accept=".json,.txt,application/json,text/plain" onChange={importFile} type="file" /></label>
				</div>
			</div>

			{message && <p className={`library-message is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}

			<div className="library-grid">
				<div className="library-editor-column">
					<div aria-disabled={importedVia === 'paste'} className={`url-import-card import-section-card ${importedVia === 'paste' ? 'is-disabled' : ''}`}>
						<button
							aria-controls="url-import-content"
							aria-expanded={isUrlSectionOpen}
							className="library-section-toggle"
							disabled={isUrlImportDisabled}
							onClick={() => setIsUrlSectionOpen((isOpen) => !isOpen)}
							type="button"
						>
							<span className="library-icon"><Globe2 size={17} /></span>
							<span className="library-section-title"><strong>Fill from a recipe URL</strong><small>{importedVia === 'paste' ? 'Clear the recipe form to import from a URL.' : 'We’ll look for recipe details embedded on that page.'}</small></span>
							<ChevronDown aria-hidden="true" className={`library-section-chevron ${isUrlSectionOpen ? 'is-open' : ''}`} size={18} />
						</button>
						<div className="import-section-content" hidden={!isUrlSectionOpen} id="url-import-content">
							<div className="url-import-controls">
								<label className="library-field"><span>Recipe page URL</span><input autoComplete="url" disabled={isUrlImportDisabled} onChange={(event) => setRecipeUrl(event.target.value)} onPaste={(event) => {
									const pastedUrl = event.clipboardData.getData('text').trim();
									if (permissionConfirmed && /^https?:\/\//i.test(pastedUrl)) {
										setRecipeUrl(pastedUrl);
										window.setTimeout(() => parseUrl(pastedUrl), 0);
									}
								}} placeholder="https://example.com/my-recipe" type="url" value={recipeUrl} /></label>
								<label className="permission-check"><input checked={permissionConfirmed} disabled={isUrlImportDisabled} onChange={(event) => setPermissionConfirmed(event.target.checked)} type="checkbox" /><span>I own this recipe or have permission to reuse its ingredients, instructions, and any included image.</span></label>
								<button className="button-primary" disabled={isUrlImportDisabled || !recipeUrl.trim()} onClick={() => parseUrl()} type="button">{isParsing ? 'Reading recipe…' : 'Parse this page'} <ExternalLink size={14} /></button>
							</div>
							<p className="library-hint">Confirm permission first, then paste a recipe URL to import it automatically, or click "Parse this page". Review imported details before saving.</p>
						</div>
					</div>

					<div aria-disabled={isPasteImportDisabled} className={`paste-import-card import-section-card ${importedVia === 'url' ? 'is-disabled' : ''}`}>
						<button
							aria-controls="paste-import-content"
							aria-expanded={isPasteSectionOpen}
							className="library-section-toggle"
							disabled={isPasteImportDisabled}
							onClick={() => setIsPasteSectionOpen((isOpen) => !isOpen)}
							type="button"
						>
							<span className="library-icon"><ClipboardPaste size={17} /></span>
							<span className="library-section-title"><strong>Paste a Recipe</strong><small>{importedVia === 'url' ? 'Clear the recipe form to paste a recipe.' : 'Paste recipe text with Ingredients and Instructions sections.'}</small></span>
							<ChevronDown aria-hidden="true" className={`library-section-chevron ${isPasteSectionOpen ? 'is-open' : ''}`} size={18} />
						</button>
						<div className="import-section-content" hidden={!isPasteSectionOpen} id="paste-import-content">
							<label className="library-field"><span>Recipe text</span><textarea disabled={isPasteImportDisabled} onChange={(event) => setPastedRecipeText(event.target.value)} placeholder={'Recipe name\n\nIngredients\n- 1 cup flour\n\nInstructions\n1. Mix and bake.'} rows="7" value={pastedRecipeText} /></label>
							<button className="button-primary paste-recipe-button" disabled={isPasteImportDisabled || !pastedRecipeText.trim()} onClick={importPastedRecipe} type="button">Fill recipe form <ClipboardPaste size={14} /></button>
						</div>
					</div>

					<form
						className={`recipe-editor-card ${hasAttemptedSubmit ? 'has-validation-errors' : ''}`}
						id="recipe-editor"
						onInvalidCapture={() => setHasAttemptedSubmit(true)}
						onSubmit={saveDraft}
					>
						<button
							aria-controls="recipe-editor-content"
							aria-expanded={isEditorSectionOpen}
							className="library-section-toggle"
							onClick={() => {
								if (isEditorSectionOpen && hasUnsavedRecipe) showUnsavedWarning('collapse');
								else setIsEditorSectionOpen((isOpen) => !isOpen);
							}}
							type="button"
						>
							<span className="library-icon"><BookOpen size={17} /></span>
							<span className="library-section-title"><strong>{editingId ? 'Edit your recipe' : 'Add a recipe'}</strong><small>Review your recipe details before saving.</small></span>
							<ChevronDown aria-hidden="true" className={`library-section-chevron ${isEditorSectionOpen ? 'is-open' : ''}`} size={18} />
						</button>
						<div className="recipe-editor-content" hidden={!isEditorSectionOpen} id="recipe-editor-content">
							<div className="recipe-form-grid">
							<label className="library-field full-field"><span>Recipe name *</span><input maxLength="160" onChange={(event) => updateDraft('title', event.target.value)} required value={draft.title} /></label>
							<label className="library-field"><span>Category</span><select onChange={(event) => updateDraft('category', event.target.value)} value={draft.category}>{RECIPE_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label>
							<label className="library-field"><span>By</span><input maxLength="100" onChange={(event) => updateDraft('author', event.target.value)} value={draft.author} /></label>
							<div className="library-field">
								<span>Total time</span>
								<div className="recipe-time-inputs">
									<label><span>Hours</span><input max="168" min="0" onChange={(event) => updateTimePart('hours', event.target.value)} type="number" value={draft.time ? Math.floor(Number(draft.time) / 60) : ''} /></label>
									<label><span>Minutes</span><input max={Math.max(0, Math.min(59, 10080 - Math.floor((Number(draft.time) || 0) / 60) * 60))} min="0" onChange={(event) => updateTimePart('minutes', event.target.value)} type="number" value={draft.time ? Number(draft.time) % 60 : ''} /></label>
								</div>
							</div>
							<label className="library-field"><span>Servings</span><input maxLength="60" onChange={(event) => updateDraft('servings', event.target.value)} value={draft.servings} /></label>
							<label className="library-field full-field"><span>Short description</span><textarea maxLength="2000" onChange={(event) => updateDraft('description', event.target.value)} rows="2" value={draft.description} /></label>
							<div className="library-field full-field recipe-image-field">
								<span>Recipe image (optional) <small>Adding a file replaces the image URL, and entering a URL replaces the file.</small></span>
								<div
									className={`image-upload-zone ${isDraggingImage ? 'is-dragging' : ''}`}
									onDragEnter={(event) => { event.preventDefault(); setIsDraggingImage(true); }}
									onDragOver={(event) => event.preventDefault()}
									onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setIsDraggingImage(false); }}
									onDrop={dropImageFile}
								>
									{draft.image
										? <img className="image-upload-preview" src={getRecipeImageSrc(draft.image, true)} alt="Recipe image preview" />
										: <span className="image-upload-icon"><ImagePlus size={22} /></span>}
									<div className="image-upload-copy">
										<strong>{isProcessingImage ? 'Resizing image…' : draft.image?.startsWith('data:image/') ? 'Uploaded image selected' : draft.image ? 'Image URL selected' : 'Drop an image here'}</strong>
										<small>JPEG, PNG, or WebP up to 20 MB. Images are center-cropped to 3:2 and compressed for consistent recipe cards.</small>
									</div>
									<div className="image-upload-actions">
										<button className="button-secondary" disabled={isProcessingImage} onClick={() => imageFileInput.current?.click()} type="button">Choose image</button>
										{draft.image && (
											<button
												aria-label="Delete recipe image"
												className="button-secondary image-delete-button"
												disabled={isProcessingImage}
												onClick={() => setIsImageDeleteConfirmationOpen(true)}
												title="Delete recipe image"
												type="button"
											>
												<Trash2 aria-hidden="true" size={15} />
											</button>
										)}
									</div>
									<input
										ref={imageFileInput}
										className="image-upload-input"
										accept="image/jpeg,image/png,image/webp"
										aria-label="Choose a recipe image file"
										disabled={isProcessingImage}
										onChange={(event) => processImageFile(event.target.files?.[0])}
										type="file"
									/>
								</div>
								<label className="library-field"><span>Or use an image URL</span><input disabled={isProcessingImage} maxLength="2048" onChange={(event) => updateDraft('image', event.target.value)} placeholder="https://…" type="url" value={draft.image?.startsWith('data:image/') ? '' : draft.image} /></label>
							</div>
							<label className="library-field full-field"><span>Source URL (optional)</span><input onChange={(event) => updateDraft('sourceUrl', event.target.value)} placeholder="Link back to the original recipe" type="url" value={draft.sourceUrl} /></label>
							<div className="recipe-list-editor full-field">
								<div className="recipe-list-heading"><span>Ingredients *</span><small>Enter a quantity, choose a unit, and name the ingredient. Dash and Pinch do not require a quantity.</small></div>
								<div className="ingredient-editor-list">
									{draft.ingredients.map((ingredient, index) => {
										const hasQuantity = Boolean(ingredient.quantity.trim());
										const hasMeasurement = Boolean(ingredient.unit);
										const requiresQuantity = hasMeasurement && !UNITS_WITH_OPTIONAL_QUANTITY.has(ingredient.unit);
										const requiresName = hasQuantity || hasMeasurement || (!hasAnyIngredient && index === 0);
										const quantityIsInvalid = hasQuantity && Number.isNaN(parseQuantityValue(ingredient.quantity));
										const hasRowError = hasAttemptedSubmit && (
											quantityIsInvalid
											|| (requiresQuantity && !hasQuantity)
											|| (requiresName && !ingredient.name.trim())
										);

										return (
										<div
											className={`ingredient-editor-row ${hasRowError ? 'has-validation-error' : ''}`}
											key={ingredient.id}
											onDragOver={(event) => event.preventDefault()}
											onDrop={(event) => {
												event.preventDefault();
												reorderDraftRows('ingredients', draggedIngredientIndex, index);
												setDraggedIngredientIndex(null);
											}}
										>
											<input
												aria-label={`Ingredient ${index + 1} quantity`}
												aria-invalid={Boolean(
													(hasAttemptedSubmit && requiresQuantity && !hasQuantity)
													|| quantityIsInvalid,
												)}
												className="editor-control"
												inputMode="decimal"
												onChange={(event) => updateIngredient(index, 'quantity', event.target.value.replace(/[^0-9./ ]/g, ''))}
												onKeyDown={(event) => {
													if (
														event.key.length === 1
														&& !/[0-9./ ]/.test(event.key)
														&& !event.ctrlKey
														&& !event.metaKey
														&& !event.altKey
													) event.preventDefault();
												}}
												onPaste={(event) => event.preventDefault()}
												pattern={QUANTITY_PATTERN_SOURCE}
												placeholder="qty"
												required={requiresQuantity}
												title="Enter a number, decimal, fraction, or mixed fraction."
												value={ingredient.quantity}
											/>
											<MeasurementDropdown
												label={`Ingredient ${index + 1} measurement`}
												onChange={(unit) => updateIngredient(index, 'unit', unit)}
												quantity={parseQuantityValue(ingredient.quantity)}
												value={ingredient.unit}
											/>
											<input
												aria-label={`Ingredient ${index + 1} name`}
												aria-invalid={Boolean(hasAttemptedSubmit && requiresName && !ingredient.name.trim())}
												className="editor-control"
												onChange={(event) => updateIngredient(index, 'name', event.target.value)}
												placeholder="Ingredient name..."
												required={requiresName}
												value={ingredient.name}
											/>
											<button
												aria-label={`Drag to reorder ingredient ${index + 1}`}
												className="editor-drag-handle"
												draggable
												onDragStart={(event) => {
													event.dataTransfer.effectAllowed = 'move';
													event.dataTransfer.setData('text/plain', String(index));
													setDraggedIngredientIndex(index);
												}}
												onDragEnd={() => setDraggedIngredientIndex(null)}
												type="button"
											>
												<Menu size={16} />
											</button>
											<button
												aria-label={`Remove ingredient ${index + 1}`}
												className="editor-remove-button"
												disabled={draft.ingredients.length === 1 && !ingredient.quantity.trim() && !ingredient.unit && !ingredient.name.trim()}
												onClick={() => {
													const preview = [ingredient.quantity.trim(), ingredient.unit, ingredient.name.trim()].filter(Boolean).join(' ') || 'No ingredient details entered.';
													setEditorRowToDelete({ type: 'ingredient', index, preview });
												}}
												type="button"
											>
												<Trash2 size={16} />
											</button>
											<div aria-label={`Ingredient ${index + 1} fraction shortcuts`} className="fraction-shortcuts">
												{FRACTION_SHORTCUTS.map((fraction) => (
													<button
														aria-label={`Use ${fraction} fraction`}
														key={fraction}
														onClick={() => updateIngredient(index, 'quantity', applyFractionShortcut(ingredient.quantity, fraction))}
														type="button"
													>
														{fraction}
													</button>
												))}
											</div>
										</div>
										);
									})}
								</div>
								<button className="editor-add-button" onClick={addIngredient} type="button"><Plus size={15} /> Add ingredient</button>
							</div>
							<div className="recipe-list-editor full-field">
								<div className="recipe-list-heading"><span>Instructions *</span><small>Write one instruction in each row.</small></div>
								<div className="instruction-editor-list">
									{draft.instructions.map((instruction, index) => {
										const requiresInstruction = !hasAnyInstruction && index === 0;
										const instructionIsMissing = requiresInstruction && !instruction.text.trim();

										return (
										<div
											className={`instruction-editor-row ${hasAttemptedSubmit && instructionIsMissing ? 'has-validation-error' : ''}`}
											key={instruction.id}
											onDragOver={(event) => event.preventDefault()}
											onDrop={(event) => {
												event.preventDefault();
												reorderDraftRows('instructions', draggedInstructionIndex, index);
												setDraggedInstructionIndex(null);
											}}
										>
											<span aria-hidden="true" className="instruction-step-number">{index + 1}.</span>
											<textarea
												aria-label={`Instruction ${index + 1}`}
												aria-invalid={Boolean(hasAttemptedSubmit && instructionIsMissing)}
												className="editor-control"
												onChange={(event) => updateInstruction(index, event.target.value)}
												placeholder={`Step ${index + 1}...`}
												required={requiresInstruction}
												rows="2"
												value={instruction.text}
											/>
											<button
												aria-label={`Drag to reorder step ${index + 1}`}
												className="editor-drag-handle"
												draggable
												onDragStart={(event) => {
													event.dataTransfer.effectAllowed = 'move';
													event.dataTransfer.setData('text/plain', String(index));
													setDraggedInstructionIndex(index);
												}}
												onDragEnd={() => setDraggedInstructionIndex(null)}
												type="button"
											>
												<Menu size={16} />
											</button>
											<button
												aria-label={`Remove instruction ${index + 1}`}
												className="editor-remove-button"
												disabled={draft.instructions.length === 1 && !instruction.text.trim()}
												onClick={() => {
													setEditorRowToDelete({
														type: 'instruction',
														index,
														preview: instruction.text.trim() || 'No step details entered.',
													});
												}}
												type="button"
											>
												<Trash2 size={16} />
											</button>
										</div>
										);
									})}
								</div>
								<button className="editor-add-button" onClick={addInstruction} type="button"><Plus size={15} /> Add next instruction</button>
							</div>
							</div>
							<div className="recipe-editor-actions"><button className={`button-primary recipe-save-button ${isSaveButtonHighlighted ? 'is-highlighted' : ''}`} disabled={isProcessingImage} ref={saveButtonRef} type="submit">{editingId ? <Save size={15} /> : <Plus size={15} />}{editingId ? 'Save changes' : 'Save recipe'}</button><button className="button-secondary" onClick={() => {
								if (hasUnsavedRecipe) showUnsavedWarning('clear');
								else { resetForm(); setMessage(null); }
							}} type="button"><X size={14} /> Clear form</button>{editingId && <button className="button-secondary" onClick={() => {
								if (hasUnsavedRecipe) showUnsavedWarning('clear');
								else resetForm();
							}} type="button"><X size={14} /> Cancel edit</button>}</div>
						</div>
					</form>
				</div>

				<aside className="saved-recipes-card" id="saved-recipes">
					<div className="saved-recipes-heading"><div><span className="eyebrow">SAVED ON THIS DEVICE</span><h2>Your recipes <span>{recipes.length}</span></h2></div><Utensils size={19} /></div>
					<label className="saved-recipe-search">
						<Search aria-hidden="true" size={15} />
						<input
							aria-label="Search saved recipes"
							onChange={(event) => {
								setSavedRecipeSearch(event.target.value);
								setSavedRecipePage(1);
								if (savedRecipeListRef.current) savedRecipeListRef.current.scrollTop = 0;
							}}
							placeholder="Search your recipes..."
							type="search"
							value={savedRecipeSearch}
						/>
					</label>
					{recipes.length && filteredSavedRecipes.length ? 					<div aria-label="Saved recipes list" className="saved-recipe-list" ref={savedRecipeListRef} tabIndex={0}>{visibleSavedRecipes.map((recipe) => (
						<article className="saved-recipe" key={recipe.id}>
							<div className="saved-recipe-photo">{recipe.image ? <img alt="" loading="lazy" src={getRecipeImageSrc(recipe.image, true)} /> : <Utensils size={17} />}</div>
							<div className="saved-recipe-copy"><h3>{recipe.title}</h3><span>{recipe.category} · {recipe.ingredients.length} ingredients · Created on {formatAbsoluteDateTime(recipe.createdAt)}</span><div className="saved-recipe-actions"><button onClick={() => onView(recipe)} type="button">View</button><button aria-label={`Edit ${recipe.title}`} onClick={() => editRecipe(recipe)} type="button"><Pencil size={13} /> Edit</button><button aria-label={`Export ${recipe.title} as JSON`} className="saved-recipe-export" onClick={() => exportRecipe(recipe, 'json')} type="button"><FileDown size={13} /> JSON</button><button aria-label={`Export ${recipe.title} as text`} className="saved-recipe-export" onClick={() => exportRecipe(recipe, 'text')} type="button"><FileDown size={13} /> Text</button><button aria-label={`Delete ${recipe.title}`} className="saved-recipe-delete" onClick={() => removeRecipe(recipe)} type="button"><Trash2 size={13} /> Delete</button></div></div>
						</article>
					))}</div> : recipes.length ? <div className="saved-recipes-empty"><span>✳</span><p>No saved recipes match that search.</p><small>Try another title, category, or ingredient.</small></div> : <div className="saved-recipes-empty"><span>✳</span><p>Your personal recipes will show up here.</p><small>Add one above or import a backup file.</small></div>}
					<Pagination
						className="saved-recipe-pagination"
						label="Saved recipe pages"
						onPageChange={changeSavedRecipePage}
						page={displayedSavedRecipePage}
						pageCount={savedRecipePageCount}
					/>
				</aside>
			</div>
			{pendingRecipeImport && (
				<RecipeImportDialog
					recipes={pendingRecipeImport}
					showMeasurements={showMeasurements}
					formatIngredient={formatIngredient}
					stripIngredientMeasurement={stripIngredientMeasurement}
					onClose={() => setPendingRecipeImport(null)}
					onImport={completeRecipeImport}
				/>
			)}
			{recipeToDelete && (
				<div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
					if (event.target === event.currentTarget) setRecipeToDelete(null);
				}}>
					<section aria-describedby="delete-confirmation-message" aria-labelledby="delete-confirmation-title" aria-modal="true" className="help-dialog delete-confirmation-dialog" role="dialog">
						<span className="eyebrow">DELETE RECIPE</span>
						<h2 id="delete-confirmation-title">Are you sure?</h2>
						<p id="delete-confirmation-message">Delete “{recipeToDelete.title}” from this device?</p>
						<div className="unsaved-warning-actions">
							<button className="button-primary delete-confirmation-yes" onClick={confirmRemoveRecipe} type="button">Yes</button>
							<button className="button-secondary" onClick={() => setRecipeToDelete(null)} type="button">Cancel</button>
						</div>
					</section>
				</div>
			)}
			{editorRowToDelete && (
				<div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
					if (event.target === event.currentTarget) setEditorRowToDelete(null);
				}}>
					<section aria-describedby="editor-row-delete-preview" aria-labelledby="editor-row-delete-title" aria-modal="true" className="help-dialog delete-confirmation-dialog" role="dialog">
						<span className="eyebrow">DELETE {editorRowToDelete.type === 'ingredient' ? 'INGREDIENT' : 'STEP'}</span>
						<h2 id="editor-row-delete-title">Are you sure you want to delete this {editorRowToDelete.type === 'ingredient' ? 'ingredient' : 'step'}?</h2>
						<p id="editor-row-delete-preview" className="editor-row-delete-preview">{editorRowToDelete.preview}</p>
						<div className="unsaved-warning-actions">
							<button className="button-primary delete-confirmation-yes" onClick={confirmEditorRowDelete} type="button">Delete</button>
							<button className="button-secondary" onClick={() => setEditorRowToDelete(null)} type="button">Cancel</button>
						</div>
					</section>
				</div>
			)}
			{isImageDeleteConfirmationOpen && (
				<div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
					if (event.target === event.currentTarget) setIsImageDeleteConfirmationOpen(false);
				}}>
					<section aria-describedby="image-delete-message" aria-labelledby="image-delete-title" aria-modal="true" className="help-dialog delete-confirmation-dialog" role="dialog">
						<span className="eyebrow">DELETE IMAGE</span>
						<h2 id="image-delete-title">Remove this recipe image?</h2>
						<p id="image-delete-message">The image will be removed from this recipe. You can choose or drop another image afterward.</p>
						<div className="unsaved-warning-actions">
							<button className="button-primary delete-confirmation-yes" onClick={confirmDeleteImage} type="button">Delete image</button>
							<button className="button-secondary" onClick={() => setIsImageDeleteConfirmationOpen(false)} type="button">Cancel</button>
						</div>
					</section>
				</div>
			)}
			{unsavedWarningAction && (
				<div className="dialog-backdrop unsaved-warning-backdrop" role="presentation" onMouseDown={(event) => {
					if (event.target === event.currentTarget) reviewUnsavedRecipe();
				}}>
					<section aria-labelledby="unsaved-warning-title" aria-modal="true" className="help-dialog unsaved-warning-dialog" role="dialog">
						<button aria-label="Keep editing recipe" className="dialog-close" onClick={reviewUnsavedRecipe} type="button"><X size={20} /></button>
						<span className="eyebrow">UNSAVED RECIPE</span>
						<h2 id="unsaved-warning-title">You have an unsaved recipe.</h2>
						<p className="help-intro">(You can save the recipe and always edit it later.)</p>
						<div className="unsaved-warning-actions">
							<button className="button-primary" onClick={reviewUnsavedRecipe} type="button">Review recipe</button>
							<button className="button-secondary" onClick={discardUnsavedRecipe} type="button">
								{unsavedWarningAction === 'navigate' ? 'Discard and continue' : unsavedWarningAction === 'collapse' ? 'Discard and close' : 'Discard draft'}
							</button>
						</div>
					</section>
				</div>
			)}
		</section>
	);
}

function RecipeImportDialog({
	recipes,
	showMeasurements,
	formatIngredient,
	stripIngredientMeasurement,
	onClose,
	onImport,
}) {
	const [selectedIndices, setSelectedIndices] = useState(() => new Set(recipes.map((_, index) => index)));
	const [previewIndex, setPreviewIndex] = useState(null);
	const [error, setError] = useState('');
	const selectedRecipes = recipes.filter((_, index) => selectedIndices.has(index));

	useEffect(() => {
		const previousBodyOverflow = document.body.style.overflow;
		const previousRootOverflow = document.documentElement.style.overflow;
		document.body.style.overflow = 'hidden';
		document.documentElement.style.overflow = 'hidden';

		return () => {
			document.body.style.overflow = previousBodyOverflow;
			document.documentElement.style.overflow = previousRootOverflow;
		};
	}, []);

	const importSelectedRecipes = () => {
		setError('');
		try {
			onImport(selectedRecipes);
		} catch (importError) {
			setError(importError.message || 'The selected recipes could not be added.');
		}
	};

	const toggleRecipe = (index) => {
		setSelectedIndices((current) => {
			const next = new Set(current);
			if (next.has(index)) next.delete(index);
			else next.add(index);
			return next;
		});
	};

	return (
		<div className="dialog-backdrop import-review-backdrop" role="presentation" onMouseDown={(event) => {
			if (event.target === event.currentTarget) onClose();
		}}>
			<section aria-labelledby={previewIndex === null ? 'recipe-import-title' : 'import-preview-title'} aria-modal="true" className="help-dialog import-review-dialog" role="dialog">
				{previewIndex === null ? (
					<>
						<span className="eyebrow">RECIPE IMPORT</span>
						<h2 id="recipe-import-title">Review your recipes</h2>
						<p className="help-intro">Choose which recipes to add to Your recipes on this device. Existing recipes will be kept.</p>
						<div className="import-review-list">
							{recipes.map((recipe, index) => (
								<article className="import-review-item" key={`${recipe.id}-${index}`}>
									{recipes.length > 1 && (
										<label className="import-recipe-checkbox">
											<input
												aria-label={`Add ${recipe.title}`}
												checked={selectedIndices.has(index)}
												onChange={() => toggleRecipe(index)}
												type="checkbox"
											/>
										</label>
									)}
									<div className="import-review-copy">
										<strong>{recipe.title}</strong>
										<span>{recipe.category} · {recipe.ingredients.length} ingredients</span>
									</div>
									<button className="button-secondary" onClick={() => setPreviewIndex(index)} type="button">Quick view</button>
								</article>
							))}
						</div>
						{error && <p className="import-review-error" role="alert">{error}</p>}
						<div className="unsaved-warning-actions import-review-actions">
							<button className="button-primary" disabled={!selectedRecipes.length} onClick={importSelectedRecipes} type="button">
								{selectedRecipes.length ? `Add ${selectedRecipes.length} selected recipe${selectedRecipes.length === 1 ? '' : 's'}` : 'Add selected recipes'}
							</button>
							<button className="button-secondary" onClick={onClose} type="button">Cancel</button>
						</div>
					</>
				) : (
					<ImportRecipePreview
						recipe={recipes[previewIndex]}
						showMeasurements={showMeasurements}
						formatIngredient={formatIngredient}
						stripIngredientMeasurement={stripIngredientMeasurement}
						onBack={() => setPreviewIndex(null)}
					/>
				)}
			</section>
		</div>
	);
}

function ImportRecipePreview({
	recipe,
	showMeasurements,
	formatIngredient,
	stripIngredientMeasurement,
	onBack,
}) {
	return (
		<>
			<button className="button-secondary import-preview-back" onClick={onBack} type="button">Back to import list</button>
			<p className="import-view-mode">VIEW MODE · Preview only; recipe controls are disabled.</p>
			{recipe.image && <img alt="" className="import-preview-image" src={getRecipeImageSrc(recipe.image, true)} />}
			<span className="eyebrow">{recipe.category.toUpperCase()} · {recipe.difficulty.toUpperCase()}</span>
			<h2 id="import-preview-title">{recipe.title}</h2>
			{recipe.description && <p className="help-intro">{recipe.description}</p>}
			<p className="import-preview-meta">{recipe.time ? formatCookingTime(recipe.time) : 'Time varies'} · {recipe.servings ? `Serves ${recipe.servings}` : 'Servings vary'}</p>
			<div className="import-preview-content">
				<div>
					<h3>What you’ll need</h3>
					<ul>
						{recipe.ingredients.map((ingredient, index) => {
							const formatted = formatIngredient(ingredient);
							return <li key={`${formatted}-${index}`}>{showMeasurements ? formatted : stripIngredientMeasurement(formatted)}</li>;
						})}
					</ul>
				</div>
				<div>
					<h3>Instructions</h3>
					<ol>{recipe.steps.map((step, index) => <li key={`${step}-${index}`}>{step}</li>)}</ol>
				</div>
			</div>
		</>
	);
}
