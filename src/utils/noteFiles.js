const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_NOTES = 200;
const MAX_NOTE_LENGTH = 20000;
const TEXT_SEPARATOR = '--- GATHER NOTE ---';

export function createNoteId() {
	const uuid = globalThis.crypto?.randomUUID?.();
	return `note-${uuid || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}

function normalizeNote(note) {
	if (!note || typeof note !== 'object' || Array.isArray(note)) {
		throw new Error('Each imported note must be an object.');
	}
	const title = typeof note.title === 'string' ? note.title.trim() : '';
	const content = typeof note.content === 'string' ? note.content.trim() : '';
	if (!title) throw new Error('Every note needs a title.');
	if (!content) throw new Error(`“${title}” needs a description.`);
	if (title.length > 160 || content.length > MAX_NOTE_LENGTH) {
		throw new Error(`“${title}” exceeds the note title or description limit.`);
	}

	return {
		id: typeof note.id === 'string' && note.id.startsWith('note-') ? note.id : createNoteId(),
		title,
		content,
		createdAt: typeof note.createdAt === 'string' ? note.createdAt : new Date().toISOString(),
		updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : new Date().toISOString(),
	};
}

function parseTextNotes(contents) {
	if (!contents.startsWith('GATHER NOTES TEXT V1')) {
		const [title = '', ...contentLines] = contents.trim().split(/\r?\n/);
		return [normalizeNote({ title, content: contentLines.join('\n').trim() })];
	}

	const blocks = contents
		.split(new RegExp(`^${TEXT_SEPARATOR.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'))
		.map((block) => block.trim())
		.filter(Boolean);
	return blocks.map((block) => {
		const title = block.match(/^Title:\s*(.*)$/m)?.[1] || '';
		const id = block.match(/^ID:\s*(.*)$/m)?.[1] || '';
		const contentMarker = /^Content:\s*$/m.exec(block);
		if (!contentMarker) throw new Error('A note text file is missing its Content section.');
		const contentStart = contentMarker.index + contentMarker[0].length;
		const contentEnd = block.lastIndexOf('\nEND NOTE');
		if (contentEnd < contentStart) throw new Error('A note text file is missing an END NOTE marker.');
		return normalizeNote({ id, title, content: block.slice(contentStart, contentEnd).trim() });
	});
}

export function parseNotesFile(contents, fileName = 'notes.json') {
	if (typeof contents !== 'string' || !contents.trim()) throw new Error('The selected notes file is empty.');
	if (new Blob([contents]).size > MAX_FILE_SIZE) throw new Error('Notes files must be 5 MB or smaller.');

	let notes;
	if (/\.txt$/i.test(fileName) || contents.trimStart().startsWith('GATHER NOTES TEXT V1')) {
		notes = parseTextNotes(contents.trim());
	} else {
		let parsed;
		try {
			parsed = JSON.parse(contents);
		} catch (error) {
			throw new Error('This file is not valid notes JSON or Grassy notes text.');
		}
		notes = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.notes) ? parsed.notes : parsed?.title ? [parsed] : null;
		if (!Array.isArray(notes) || !notes.length) throw new Error('The JSON file must contain one note or a notes array.');
		notes = notes.map(normalizeNote);
	}

	if (!notes.length) throw new Error('No notes were found in this file.');
	if (notes.length > MAX_NOTES) throw new Error(`A file may contain at most ${MAX_NOTES} notes.`);
	return notes;
}

export function exportNotesJson(notes) {
	return JSON.stringify({ format: 'gather-notes', version: 1, notes }, null, 2);
}

export function exportNotesText(notes) {
	return [
		'GATHER NOTES TEXT V1',
		...notes.flatMap((note) => [
			'',
			`ID: ${note.id}`,
			`Title: ${note.title.replace(/\s+/g, ' ').trim()}`,
			'Content:',
			note.content,
			'END NOTE',
			TEXT_SEPARATOR,
		]),
	].join('\n').replace(new RegExp(`\\n${TEXT_SEPARATOR}$`), '');
}

export function appendImportedNotes(existingNotes, importedNotes) {
	const noteIds = new Set(existingNotes.map((note) => note.id));
	const notesToAdd = importedNotes.map((note) => {
		if (!noteIds.has(note.id)) {
			noteIds.add(note.id);
			return note;
		}

		let id = createNoteId();
		while (noteIds.has(id)) id = createNoteId();
		noteIds.add(id);
		return { ...note, id };
	});
	return [...existingNotes, ...notesToAdd];
}
