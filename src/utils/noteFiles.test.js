import test from 'node:test';
import assert from 'node:assert/strict';
import {
	appendImportedNotes,
	exportNotesJson,
	exportNotesText,
	filterDuplicateNotes,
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
	const createdAt = '2024-02-03T04:05:06.000Z';
	const datedNotes = notes.map((note) => ({ ...note, createdAt, updatedAt: createdAt }));
	const imported = parseNotesFile(exportNotesText(datedNotes), 'notes.txt');
	assert.deepEqual(imported.map(({ id, title, content }) => ({ id, title, content })), notes);
	assert.deepEqual(imported.map(({ createdAt: created, updatedAt: updated }) => [created, updated]), [
		[createdAt, createdAt],
		[createdAt, createdAt],
	]);
});

test('JSON note backups preserve creation and update timestamps', () => {
	const createdAt = '2024-02-03T04:05:06.000Z';
	const updatedAt = '2024-02-04T07:08:09.000Z';
	const [imported] = parseNotesFile(exportNotesJson([{ ...notes[0], createdAt, updatedAt }]));
	assert.equal(imported.createdAt, createdAt);
	assert.equal(imported.updatedAt, updatedAt);
	assert.match(exportNotesText([{ ...notes[0], createdAt, updatedAt }]), /Updated at: 2024-02-04T07:08:09\.000Z/);
});

test('appends notes with ID conflicts rather than replacing existing notes', () => {
	const existing = { ...notes[0], title: 'Saved version' };
	const appended = appendImportedNotes([existing], [notes[0]]);
	assert.equal(appended.length, 2);
	assert.equal(appended[0], existing);
	assert.equal(appended[1].title, notes[0].title);
	assert.notEqual(appended[1].id, existing.id);
});

test('filters identical notes by title and content and retains distinct notes', () => {
	const duplicate = { ...notes[0], id: 'note-copy' };
	const distinct = { ...notes[0], id: 'note-other', content: 'Oranges\nBread' };
	const result = filterDuplicateNotes([notes[0]], [duplicate, distinct]);

	assert.deepEqual(result.notesToAdd, [distinct]);
	assert.deepEqual(result.duplicateTitles, [notes[0].title]);
});
