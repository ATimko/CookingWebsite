import test from 'node:test';
import assert from 'node:assert/strict';
import {
	appendImportedNotes,
	exportNotesJson,
	exportNotesText,
	parseNotesFile,
} from './noteFiles.js';

const notes = [
	{ id: 'note-one', title: 'Market list', content: 'Apples\nBread' },
	{ id: 'note-two', title: 'Dinner idea', content: 'Try the lemon pasta.' },
];

test('JSON note backups round-trip', () => {
	const imported = parseNotesFile(exportNotesJson(notes));
	assert.deepEqual(imported.map(({ id, title, content }) => ({ id, title, content })), notes);
});

test('text note backups round-trip multiline descriptions', () => {
	const imported = parseNotesFile(exportNotesText(notes), 'notes.txt');
	assert.deepEqual(imported.map(({ id, title, content }) => ({ id, title, content })), notes);
});

test('appends notes with ID conflicts rather than replacing existing notes', () => {
	const existing = { ...notes[0], title: 'Saved version' };
	const appended = appendImportedNotes([existing], [notes[0]]);
	assert.equal(appended.length, 2);
	assert.equal(appended[0], existing);
	assert.equal(appended[1].title, notes[0].title);
	assert.notEqual(appended[1].id, existing.id);
});
