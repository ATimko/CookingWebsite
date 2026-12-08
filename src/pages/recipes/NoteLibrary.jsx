import { useEffect, useRef, useState } from 'react';
import {
	FileDown,
	FileUp,
	Notebook,
	Pencil,
	Save,
	Search,
	Trash2,
	X,
} from 'lucide-react';
import Pagination from './Pagination';
import {
	createNoteId,
	exportNotesJson,
	exportNotesText,
	filterDuplicateNotes,
	parseNotesFile,
} from '../../utils/noteFiles';
import { formatAbsoluteDateTime } from '../../utils/recipeDisplay';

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

function noteExportFilename(title, extension) {
	const slug = title
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '') || 'note';
	return `${slug}.${extension}`;
}

const NOTES_PER_PAGE = 5;

export default function NoteLibrary({ notes, onSave, onDelete, onImport }) {
	const [title, setTitle] = useState('');
	const [content, setContent] = useState('');
	const [editingId, setEditingId] = useState('');
	const [search, setSearch] = useState('');
	const [notePage, setNotePage] = useState(1);
	const [viewNote, setViewNote] = useState(null);
	const [noteToDelete, setNoteToDelete] = useState(null);
	const [message, setMessage] = useState(null);
	const fileInput = useRef(null);
	const noteListRef = useRef(null);
	useEffect(() => {
		if (!viewNote) return undefined;
		const previousBodyOverflow = document.body.style.overflow;
		const previousRootOverflow = document.documentElement.style.overflow;
		document.body.style.overflow = 'hidden';
		document.documentElement.style.overflow = 'hidden';

		return () => {
			document.body.style.overflow = previousBodyOverflow;
			document.documentElement.style.overflow = previousRootOverflow;
		};
	}, [viewNote]);
	const filteredNotes = notes.filter((note) => (
		`${note.title} ${note.content}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
	));
	const orderedFilteredNotes = [...filteredNotes].reverse();
	const notePageCount = Math.max(1, Math.ceil(orderedFilteredNotes.length / NOTES_PER_PAGE));
	const displayedNotePage = Math.min(notePage, notePageCount);
	const visibleNotes = orderedFilteredNotes.slice(
		(displayedNotePage - 1) * NOTES_PER_PAGE,
		displayedNotePage * NOTES_PER_PAGE,
	);

	function changeNotePage(page) {
		setNotePage(page);
		if (noteListRef.current) {
			noteListRef.current.scrollTop = 0;
			noteListRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
		}
	}

	const clearForm = () => {
		setTitle('');
		setContent('');
		setEditingId('');
	};

	const editNote = (note) => {
		setTitle(note.title);
		setContent(note.content);
		setEditingId(note.id);
		setMessage(null);
		document.getElementById('note-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	};

	const saveNote = (event) => {
		event.preventDefault();
		const trimmedTitle = title.trim();
		const trimmedContent = content.trim();
		if (!trimmedTitle || !trimmedContent) {
			setMessage({ type: 'error', text: 'Enter a title and note before saving.' });
			return;
		}

		try {
			const existingNote = notes.find((note) => note.id === editingId);
			onSave({
				id: editingId || createNoteId(),
				title: trimmedTitle,
				content: trimmedContent,
				createdAt: existingNote?.createdAt || new Date().toISOString(),
				updatedAt: new Date().toISOString(),
			});
			clearForm();
			setMessage({ type: 'success', text: editingId ? 'Your note has been updated.' : 'Your note has been saved on this device.' });
		} catch (error) {
			setMessage({ type: 'error', text: error.message || 'The note could not be saved.' });
		}
	};

	const exportNote = (note, format) => {
		const isJson = format === 'json';
		try {
			downloadFile(
				noteExportFilename(note.title, isJson ? 'json' : 'txt'),
				isJson ? 'application/json' : 'text/plain;charset=utf-8',
				isJson ? exportNotesJson([note]) : exportNotesText([note]),
			);
		} catch (error) {
			setMessage({ type: 'error', text: error.message || 'The note could not be exported.' });
		}
	};

	const exportNotes = (format) => {
		const isJson = format === 'json';
		try {
			downloadFile(
				`grassy-notes.${isJson ? 'json' : 'txt'}`,
				isJson ? 'application/json' : 'text/plain;charset=utf-8',
				isJson ? exportNotesJson(notes) : exportNotesText(notes),
			);
		} catch (error) {
			setMessage({ type: 'error', text: error.message || 'The notes could not be exported.' });
		}
	};

	const importFile = async (event) => {
		const file = event.target.files?.[0];
		if (!file) return;
		setMessage(null);
		try {
			if (file.size > 5 * 1024 * 1024) throw new Error('Notes files must be 5 MB or smaller.');
			const imported = parseNotesFile(await file.text(), file.name);
			const { notesToAdd, duplicateTitles } = filterDuplicateNotes(notes, imported);
			if (notesToAdd.length) onImport(notesToAdd);
			setMessage(duplicateTitles.length
				? {
					type: 'warning',
					text: `${notesToAdd.length ? `Added ${notesToAdd.length} note${notesToAdd.length === 1 ? '' : 's'}. ` : 'No notes added. '}Skipped identical duplicate${duplicateTitles.length === 1 ? '' : 's'}: ${duplicateTitles.join(', ')}.`,
				}
				: { type: 'success', text: `Added ${notesToAdd.length} note${notesToAdd.length === 1 ? '' : 's'} to your notes on this device.` });
		} catch (error) {
			setMessage({ type: 'error', text: error.message || 'The notes could not be imported.' });
		} finally {
			event.target.value = '';
		}
	};

	const confirmDelete = () => {
		if (!noteToDelete) return;
		try {
			onDelete(noteToDelete.id);
			setNoteToDelete(null);
			setMessage({ type: 'success', text: 'Note removed from this device.' });
		} catch (error) {
			setMessage({ type: 'error', text: error.message || 'The note could not be deleted.' });
		}
	};

	return (
		<section className="recipe-library note-library" id="notepad">
			<div className="library-heading">
				<div>
					<span className="eyebrow"><span className="eyebrow-line" /> YOUR PERSONAL NOTEPAD</span>
					<h1>A place for your thoughts.</h1>
					<p>Keep the little ideas, reminders, and kitchen notes you want close at hand.</p>
				</div>
				<div className="library-file-actions">
					<button className="button-secondary" disabled={!notes.length} onClick={() => exportNotes('json')} type="button"><FileDown size={15} /> Export JSON</button>
					<button className="button-secondary" disabled={!notes.length} onClick={() => exportNotes('text')} type="button"><FileDown size={15} /> Export text</button>
					<label className="button-secondary library-import-button"><FileUp size={15} /> Import file<input accept=".json,.txt,application/json,text/plain" onChange={importFile} ref={fileInput} type="file" /></label>
				</div>
			</div>

			{message && <p className={`library-message is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}

			<div className="library-grid">
				<form className="recipe-editor-card note-editor-card" id="note-editor" onSubmit={saveNote}>
					<div className="library-card-heading">
						<span className="library-icon"><Notebook size={18} /></span>
						<div>
							<h2>{editingId ? 'Edit your note' : 'Write a note'}</h2>
							<p>Save a thought on this device for later.</p>
						</div>
					</div>
					<div className="note-form-fields">
						<label className="library-field">
							<span>Title *</span>
							<input maxLength="160" onChange={(event) => setTitle(event.target.value)} required value={title} />
						</label>
						<label className="library-field">
							<span>Description *</span>
							<textarea maxLength="20000" onChange={(event) => setContent(event.target.value)} required rows="14" value={content} />
						</label>
					</div>
					<div className="recipe-editor-actions">
						<button className="button-primary" type="submit"><Save size={15} />{editingId ? 'Save changes' : 'Save note'}</button>
						<button className="button-secondary" onClick={() => { clearForm(); setMessage(null); }} type="button"><X size={14} /> Clear form</button>
						{editingId && <button className="button-secondary" onClick={() => { clearForm(); setMessage(null); }} type="button"><X size={14} /> Cancel edit</button>}
					</div>
				</form>

				<aside className="saved-recipes-card note-list-card" id="saved-notes">
					<div className="saved-recipes-heading">
						<div><span className="eyebrow">SAVED ON THIS DEVICE</span><h2>Your notes <span>{notes.length}</span></h2></div>
						<Notebook size={19} />
					</div>
					<label className="saved-recipe-search">
						<Search aria-hidden="true" size={15} />
						<input
							aria-label="Search saved notes"
							onChange={(event) => {
								setSearch(event.target.value);
								setNotePage(1);
								if (noteListRef.current) noteListRef.current.scrollTop = 0;
							}}
							placeholder="Search your notes..."
							type="search"
							value={search}
						/>
					</label>
					{filteredNotes.length ? (
						<div aria-label="Saved notes list" className="saved-recipe-list" ref={noteListRef} tabIndex={0}>
							{visibleNotes.map((note) => (
								<article className="saved-recipe" key={note.id}>
									<div className="saved-recipe-photo note-list-icon"><Notebook size={18} /></div>
									<div className="saved-recipe-copy">
										<h3>{note.title}</h3>
										<p className="note-card-excerpt">{note.content}</p>
										<span className="note-card-created">Created on {formatAbsoluteDateTime(note.createdAt)}</span>
										<div className="saved-recipe-actions">
											<button onClick={() => setViewNote(note)} type="button">View</button>
											<button aria-label={`Edit ${note.title}`} onClick={() => editNote(note)} type="button"><Pencil size={13} /> Edit</button>
											<button aria-label={`Export ${note.title} as JSON`} className="saved-recipe-export" onClick={() => exportNote(note, 'json')} type="button"><FileDown size={13} /> JSON</button>
											<button aria-label={`Export ${note.title} as text`} className="saved-recipe-export" onClick={() => exportNote(note, 'text')} type="button"><FileDown size={13} /> Text</button>
											<button aria-label={`Delete ${note.title}`} className="saved-recipe-delete" onClick={() => { setMessage(null); setNoteToDelete(note); }} type="button"><Trash2 size={13} /> Delete</button>
										</div>
									</div>
								</article>
							))}
						</div>
					) : notes.length ? (
						<div className="saved-recipes-empty"><span>✳</span><p>No notes match that search.</p><small>Try another title or phrase.</small></div>
					) : (
						<div className="saved-recipes-empty"><span>✳</span><p>Your personal notes will show up here.</p><small>Write one on the left to get started.</small></div>
					)}
					<Pagination
						className="saved-recipe-pagination"
						label="Saved note pages"
						onPageChange={changeNotePage}
						page={displayedNotePage}
						pageCount={notePageCount}
					/>
				</aside>
			</div>

			{viewNote && (
				<div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
					if (event.target === event.currentTarget) setViewNote(null);
				}}>
					<section aria-labelledby="note-view-title" aria-modal="true" className="help-dialog note-view-dialog" role="dialog">
						<button aria-label="Close note" className="dialog-close" onClick={() => setViewNote(null)} type="button"><X size={20} /></button>
						<span className="eyebrow">YOUR NOTE</span>
						<h2 id="note-view-title">{viewNote.title}</h2>
						<div className="note-view-content">{viewNote.content}</div>
					</section>
				</div>
			)}

			{noteToDelete && (
				<div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
					if (event.target === event.currentTarget) setNoteToDelete(null);
				}}>
					<section aria-labelledby="note-delete-title" aria-modal="true" className="help-dialog note-delete-dialog" role="dialog">
						<span className="eyebrow">DELETE NOTE</span>
						<h2 id="note-delete-title">Are you sure?</h2>
						<p>Delete “{noteToDelete.title}” from this device?</p>
						{message?.type === 'error' && <p className="note-delete-error" role="alert">{message.text}</p>}
						<div className="unsaved-warning-actions">
							<button className="button-primary note-delete-confirm" onClick={confirmDelete} type="button">Yes</button>
							<button className="button-secondary" onClick={() => setNoteToDelete(null)} type="button">Cancel</button>
						</div>
					</section>
				</div>
			)}
		</section>
	);
}
