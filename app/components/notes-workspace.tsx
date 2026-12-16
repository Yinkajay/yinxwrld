"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type SyntheticEvent } from "react";
import { useWorkspace } from "@/app/hooks/use-workspace";
import { createId, type ChecklistItem, type Note } from "@/app/lib/workspace";
import StorageNotice from "@/app/components/storage-notice";

type NotesView = "notes" | "archived" | "trash";
type NoteDraft =
  | { type: "text"; title: string; body: string }
  | { type: "checklist"; title: string; items: ChecklistItem[] };

function toDraft(note: Note): NoteDraft {
  return note.type === "text"
    ? { type: "text", title: note.title, body: note.body }
    : { type: "checklist", title: note.title, items: note.items.map((item) => ({ ...item })) };
}

function draftKey(draft: NoteDraft) {
  return JSON.stringify(draft);
}

function textForSearch(note: Note) {
  return [note.title, note.type === "text" ? note.body : note.items.map((item) => item.text).join(" ")]
    .join(" ").toLocaleLowerCase();
}

function sortNotes(notes: Note[]) {
  return [...notes].sort((left, right) => Number(right.pinned) - Number(left.pinned) || right.updatedAt.localeCompare(left.updatedAt));
}

function updateDraftNote(note: Note, draft: NoteDraft): Note {
  const updatedAt = new Date().toISOString();
  if (note.type === "text" && draft.type === "text") return { ...note, title: draft.title, body: draft.body, updatedAt };
  if (note.type === "checklist" && draft.type === "checklist") return { ...note, title: draft.title, items: draft.items, updatedAt };
  return note;
}

function NoteEditor({
  note,
  onClose,
  onSave,
  onRetryConnection,
}: {
  note: Note;
  onClose: () => void;
  onSave: (noteId: string, draft: NoteDraft) => Promise<boolean>;
  onRetryConnection: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<NoteDraft>(() => toDraft(note));
  const draftRef = useRef(draft);
  const savedDraftRef = useRef(draftKey(draft));
  const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  const saveDraft = useCallback((snapshot: NoteDraft) => {
    const snapshotKey = draftKey(snapshot);
    const queued = saveChainRef.current.catch(() => false).then(async () => {
      if (snapshotKey === savedDraftRef.current) return true;
      setSaveStatus("saving");
      setSaveError("");
      const succeeded = await onSave(note.id, snapshot);
      if (succeeded) {
        savedDraftRef.current = snapshotKey;
        setSaveStatus(draftKey(draftRef.current) === snapshotKey ? "saved" : "saving");
      } else {
        setSaveStatus("error");
        setSaveError("This note could not be saved. Your edits are still here.");
      }
      return succeeded;
    });
    saveChainRef.current = queued;
    return queued;
  }, [note.id, onSave]);

  useEffect(() => {
    if (draftKey(draft) === savedDraftRef.current) return;
    const timeout = window.setTimeout(() => { void saveDraft(draft); }, 500);
    return () => window.clearTimeout(timeout);
  }, [draft, saveDraft]);

  function changeDraft(next: NoteDraft) {
    draftRef.current = next;
    setDraft(next);
    setSaveStatus("saving");
    setSaveError("");
  }

  function changeChecklistItems(change: (items: ChecklistItem[]) => ChecklistItem[]) {
    const current = draftRef.current;
    if (current.type !== "checklist") return;
    changeDraft({ ...current, items: change(current.items) });
  }

  function changeTextBody(body: string) {
    const current = draftRef.current;
    if (current.type === "text") changeDraft({ ...current, body });
  }

  async function closeAfterSaving() {
    if (draftKey(draftRef.current) !== savedDraftRef.current) {
      const saved = await saveDraft(draftRef.current);
      if (!saved) return;
    }
    onClose();
  }

  async function retrySave() {
    await onRetryConnection();
    await saveDraft(draftRef.current);
  }

  function handleDialogCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    void closeAfterSaving();
  }

  return (
    <dialog ref={dialogRef} className="note-editor-dialog" aria-labelledby="note-editor-heading"
      onCancel={handleDialogCancel} onClick={(event) => { if (event.target === event.currentTarget) void closeAfterSaving(); }}>
      <section className="note-editor">
        <header className="note-editor-header">
          <div>
            <p className="panel-kicker">{draft.type === "text" ? "A LITTLE SPACE TO THINK" : "A LIST TO KEEP HANDY"}</p>
            <h2 id="note-editor-heading">{draft.type === "text" ? "Your note" : "Your checklist"}</h2>
          </div>
          <div className="note-editor-header-actions">
            <span className={`note-save-state${saveStatus === "error" ? " is-error" : ""}`} role="status" aria-live="polite">
              {saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "Not saved" : "Saved"}
            </span>
            <button className="icon-action" type="button" aria-label="Close note editor" onClick={() => void closeAfterSaving()}>×</button>
          </div>
        </header>

        {saveError && <div className="note-save-error" role="alert"><span>{saveError}</span><button className="text-button" type="button" onClick={() => void retrySave()}>Retry</button></div>}

        <label className="note-editor-title-label">
          <span className="sr-only">Note title, optional</span>
          <input autoFocus value={draft.title} onChange={(event) => changeDraft({ ...draftRef.current, title: event.target.value })} maxLength={180} placeholder="Title" />
        </label>

        {draft.type === "text" ? (
          <label className="note-editor-body-label">
            <span className="sr-only">Note text</span>
            <textarea value={draft.body} onChange={(event) => changeTextBody(event.target.value)} placeholder="Write whatever you need to remember…" />
          </label>
        ) : (
          <div className="note-editor-checklist">
            {[...draft.items].sort((left, right) => Number(left.completed) - Number(right.completed)).map((item) => (
              <div className={`note-checklist-edit-row${item.completed ? " is-complete" : ""}`} key={item.id}>
                <input type="checkbox" aria-label={`Mark ${item.text || "checklist item"} ${item.completed ? "incomplete" : "complete"}`}
                  data-sound={item.completed ? "reopen" : "complete"} checked={item.completed}
                  onChange={(event) => changeChecklistItems((items) => items.map((entry) => entry.id === item.id ? { ...entry, completed: event.target.checked } : entry))} />
                <input aria-label="Checklist item" value={item.text} onChange={(event) => changeChecklistItems((items) => items.map((entry) => entry.id === item.id ? { ...entry, text: event.target.value } : entry))} placeholder="List item" />
                <button className="icon-action note-item-delete" type="button" aria-label={`Remove ${item.text || "checklist item"}`}
                  data-sound="delete" onClick={() => changeChecklistItems((items) => items.filter((entry) => entry.id !== item.id))}>×</button>
              </div>
            ))}
            <button className="text-button note-add-item" type="button" data-sound="add" onClick={() => changeChecklistItems((items) => [...items, { id: createId(), text: "", completed: false }])}>+ Add item</button>
          </div>
        )}

        <footer className="note-editor-actions">
          <span className="note-editor-hint">Edits save automatically.</span>
          <button className="button button-primary button-small note-editor-done" type="button" data-sound="save" onClick={() => void closeAfterSaving()}>Done</button>
        </footer>
      </section>
    </dialog>
  );
}

function NoteCard({
  note,
  view,
  onOpen,
  onChangeNote,
  onRestore,
  onDelete,
}: {
  note: Note;
  view: NotesView;
  onOpen: () => void;
  onChangeNote: (noteId: string, change: (note: Note) => Note) => Promise<boolean>;
  onRestore: (noteId: string) => Promise<boolean>;
  onDelete: (noteId: string) => void;
}) {
  const previewItems = note.type === "checklist" ? [...note.items].sort((a, b) => Number(a.completed) - Number(b.completed)) : [];
  return (
    <article className={`note-card${note.pinned && view !== "trash" ? " is-pinned" : ""}${note.type === "checklist" ? " is-checklist" : ""}`}>
      <div className="note-card-topline">
        <span className="note-type-label">{note.type === "checklist" ? "CHECKLIST" : "NOTE"}</span>
        {view !== "trash" && <button className={`note-pin-button${note.pinned ? " is-pinned" : ""}`} type="button" aria-label={`${note.pinned ? "Unpin" : "Pin"} note`}
          aria-pressed={note.pinned} data-sound="tap" onClick={() => void onChangeNote(note.id, (current) => ({ ...current, pinned: !current.pinned, updatedAt: new Date().toISOString() }))}>✦</button>}
      </div>
      <button className="note-card-content" type="button" onClick={onOpen}>
        {note.title && <span className="note-card-title">{note.title}</span>}
        {note.type === "text" ? (
          <span className={`note-card-body${note.body ? "" : " is-empty"}`}>{note.body || "An empty note"}</span>
        ) : (
          <span className="note-card-checklist">
            {previewItems.length ? previewItems.map((item) => <span className={`note-card-checklist-item${item.completed ? " is-complete" : ""}`} key={item.id}>
              <span className="note-card-checkbox" aria-hidden="true">{item.completed ? "✓" : ""}</span><span>{item.text || "Untitled item"}</span>
            </span>) : <span className="note-card-body is-empty">An empty checklist</span>}
          </span>
        )}
      </button>
      <footer className="note-card-actions">
        {view === "trash" ? <>
          <button className="text-button" type="button" data-sound="save" onClick={() => void onRestore(note.id)}>Restore</button>
          <button className="text-button danger-text" type="button" data-sound="delete" onClick={() => onDelete(note.id)}>Delete forever</button>
        </> : view === "archived" ? <>
          <button className="text-button" type="button" data-sound="save" onClick={() => void onChangeNote(note.id, (current) => ({ ...current, archivedAt: undefined, updatedAt: new Date().toISOString() }))}>Return to Notes</button>
          <button className="text-button muted-button" type="button" data-sound="delete" onClick={() => void onChangeNote(note.id, (current) => ({ ...current, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }))}>Move to trash</button>
        </> : <>
          <button className="text-button muted-button" type="button" onClick={() => void onChangeNote(note.id, (current) => ({ ...current, archivedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }))}>Archive</button>
          <button className="text-button muted-button" type="button" data-sound="delete" onClick={() => void onChangeNote(note.id, (current) => ({ ...current, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }))}>Trash</button>
        </>}
      </footer>
    </article>
  );
}

export default function NotesWorkspace() {
  const { data, isLoaded, isConnected, storageMessage, saveError, retryConnection, updateWorkspace } = useWorkspace();
  const [view, setView] = useState<NotesView>("notes");
  const [query, setQuery] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<"text" | "checklist">("text");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>([]);
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const notes = data.notes ?? [];
  const selectedNote = notes.find((note) => note.id === selectedNoteId) ?? null;

  const onSaveDraft = useCallback((noteId: string, draft: NoteDraft) => updateWorkspace((current) => {
    const existing = (current.notes ?? []).find((note) => note.id === noteId);
    if (!existing) throw new Error("This note was removed from the workspace. Close it and reopen Notes.");
    const updated = updateDraftNote(existing, draft);
    return { ...current, notes: (current.notes ?? []).map((note) => note.id === noteId ? updated : note) };
  }), [updateWorkspace]);

  const onChangeNote = useCallback((noteId: string, change: (note: Note) => Note) => updateWorkspace((current) => {
    const exists = (current.notes ?? []).some((note) => note.id === noteId);
    if (!exists) return current;
    return { ...current, notes: (current.notes ?? []).map((note) => note.id === noteId ? change(note) : note) };
  }), [updateWorkspace]);

  const onRestore = useCallback((noteId: string) => onChangeNote(noteId, (note) => ({ ...note, deletedAt: undefined, updatedAt: new Date().toISOString() })), [onChangeNote]);

  const visibleNotes = useMemo(() => {
    const matchingView = notes.filter((note) => view === "trash" ? Boolean(note.deletedAt)
      : view === "archived" ? Boolean(note.archivedAt) && !note.deletedAt
        : !note.archivedAt && !note.deletedAt);
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return sortNotes(matchingView.filter((note) => !normalizedQuery || textForSearch(note).includes(normalizedQuery)));
  }, [notes, query, view]);

  function resetComposer() {
    setComposerOpen(false);
    setComposerType("text");
    setTitle("");
    setBody("");
    setChecklistItems([{ id: createId(), text: "", completed: false }]);
    setCreateError("");
  }

  function openComposer() {
    setChecklistItems([{ id: createId(), text: "", completed: false }]);
    setComposerOpen(true);
  }

  async function createNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isConnected || creating) return;
    const now = new Date().toISOString();
    const note: Note = composerType === "text"
      ? { id: createId(), type: "text", title: title.trim(), body, createdAt: now, updatedAt: now, pinned: false }
      : { id: createId(), type: "checklist", title: title.trim(), items: checklistItems.filter((item) => item.text.trim()).map((item) => ({ ...item, text: item.text.trim() })), createdAt: now, updatedAt: now, pinned: false };
    if (!note.title && (note.type === "text" ? !note.body.trim() : note.items.length === 0)) return;
    setCreating(true);
    setCreateError("");
    const saved = await updateWorkspace((current) => ({ ...current, notes: [note, ...(current.notes ?? [])] }));
    setCreating(false);
    if (saved) {
      resetComposer();
      setSelectedNoteId(note.id);
    } else {
      setCreateError("Couldn’t save this note. Your writing is still here. Try again.");
    }
  }

  function deleteForever(noteId: string) {
    const note = notes.find((item) => item.id === noteId);
    if (!note || !window.confirm(`Delete “${note.title || (note.type === "checklist" ? "Checklist" : "Note") }” forever? This cannot be undone.`)) return;
    void updateWorkspace((current) => ({ ...current, notes: (current.notes ?? []).filter((item) => item.id !== noteId) }));
  }

  const totalForView = notes.filter((note) => view === "trash" ? Boolean(note.deletedAt)
    : view === "archived" ? Boolean(note.archivedAt) && !note.deletedAt
      : !note.archivedAt && !note.deletedAt).length;
  const canCreate = composerType === "text" ? Boolean(title.trim() || body.trim())
    : Boolean(title.trim() || checklistItems.some((item) => item.text.trim()));

  return (
    <div className="page-content notes-page">
      <header className="page-heading notes-heading">
        <div className="heading-copy">
          <p className="eyebrow">A PLACE TO PUT IT DOWN</p>
          <h1>Little notes, kept close.</h1>
          <p className="page-subtitle">Thoughts, lists, and things you don’t want to lose.</p>
        </div>
      </header>

      {storageMessage && <StorageNotice message={storageMessage} onRetry={isConnected ? undefined : retryConnection} />}
      {!storageMessage && saveError && !selectedNote && <StorageNotice message={`${saveError} Try that action again.`} />}

      <section className="notes-workspace" aria-label="Notes workspace">
        <form className={`note-quick-add${composerOpen ? " is-open" : ""}`} data-submit-sound="add" onSubmit={createNote}>
          {!composerOpen ? (
            <button className="note-quick-start" type="button" disabled={!isLoaded || !isConnected} onClick={openComposer}>
              <span>Take a note…</span><span aria-hidden="true">＋</span>
            </button>
          ) : <>
            <div className="note-composer-type" role="group" aria-label="New note type">
              <button className={composerType === "text" ? "is-selected" : ""} type="button" aria-pressed={composerType === "text"} onClick={() => setComposerType("text")}>Note</button>
              <button className={composerType === "checklist" ? "is-selected" : ""} type="button" aria-pressed={composerType === "checklist"} onClick={() => setComposerType("checklist")}>Checklist</button>
            </div>
            <label className="sr-only" htmlFor="new-note-title">Optional title</label>
            <input id="new-note-title" className="note-composer-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="Title (optional)" />
            {composerType === "text" ? (
              <label className="sr-only" htmlFor="new-note-body">Note text</label>
            ) : null}
            {composerType === "text" ? (
              <textarea id="new-note-body" className="note-composer-body" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Jot something down…" rows={3} />
            ) : (
              <div className="note-composer-checklist">
                {checklistItems.map((item) => <div className="note-composer-item" key={item.id}>
                  <span aria-hidden="true" className="note-card-checkbox" />
                  <label className="sr-only" htmlFor={`new-checklist-${item.id}`}>Checklist item</label>
                  <input id={`new-checklist-${item.id}`} value={item.text} onChange={(event) => setChecklistItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, text: event.target.value } : entry))} placeholder="List item" />
                  {checklistItems.length > 1 && <button className="icon-action" type="button" aria-label="Remove checklist item" data-sound="delete" onClick={() => setChecklistItems((current) => current.filter((entry) => entry.id !== item.id))}>×</button>}
                </div>)}
                <button className="text-button note-add-item" type="button" data-sound="add" onClick={() => setChecklistItems((current) => [...current, { id: createId(), text: "", completed: false }])}>+ Add item</button>
              </div>
            )}
            {createError && <p className="note-save-error" role="alert">{createError}</p>}
            <div className="note-composer-actions">
              <button className="button button-primary button-small" type="submit" data-sound="add" disabled={!canCreate || !isConnected || creating}>{creating ? "Saving…" : "Add note"}</button>
              <button className="button button-quiet button-small" type="button" onClick={resetComposer}>Cancel</button>
            </div>
          </>}
        </form>

        <div className="notes-toolbar">
          <div className="notes-view-tabs" role="group" aria-label="Note location">
            {(["notes", "archived", "trash"] as const).map((item) => <button key={item} type="button" aria-pressed={view === item}
              className={view === item ? "is-selected" : ""} onClick={() => setView(item)}>
              {item === "notes" ? "Notes" : item === "archived" ? "Archived" : "Trash"}
              <span>{notes.filter((note) => item === "trash" ? Boolean(note.deletedAt) : item === "archived" ? Boolean(note.archivedAt) && !note.deletedAt : !note.archivedAt && !note.deletedAt).length}</span>
            </button>)}
          </div>
          <label className="notes-search">
            <span aria-hidden="true">⌕</span>
            <span className="sr-only">Search {view}</span>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${view}…`} />
            {query && <button className="icon-action" type="button" aria-label="Clear search" onClick={() => setQuery("")}>×</button>}
          </label>
        </div>

        {!isLoaded ? (
          <div className="notes-loading" aria-label="Loading notes"><div /><div /><div /></div>
        ) : !isConnected ? (
          <div className="empty-state notes-empty"><span className="empty-mark" aria-hidden="true">!</span><p>Reconnect to MongoDB to open your notes.</p><span>Your notes are not stored on this device.</span></div>
        ) : visibleNotes.length ? (
          <div className="notes-grid">
            {visibleNotes.map((note) => <NoteCard key={note.id} note={note} view={view} onOpen={() => setSelectedNoteId(note.id)}
              onChangeNote={onChangeNote} onRestore={onRestore} onDelete={deleteForever} />)}
          </div>
        ) : (
          <div className="empty-state notes-empty">
            <span className="empty-mark" aria-hidden="true">{query ? "⌕" : view === "trash" ? "⌑" : view === "archived" ? "▤" : "✧"}</span>
            <p>{query ? "Nothing matched that search." : view === "trash" ? "Your trash is empty." : view === "archived" ? "Nothing tucked away here yet." : "A clear page for whatever comes to mind."}</p>
            <span>{query ? `No results in ${view}.` : view === "notes" ? "Add a note or checklist above, then open it whenever you need to add more." : view === "archived" ? "Archive notes when you want to keep them without seeing them in your main list." : "Deleted notes will stay here until you restore or delete them forever."}</span>
            {query && totalForView > 0 && <button className="text-button" type="button" onClick={() => setQuery("")}>Clear search</button>}
          </div>
        )}
      </section>

      {selectedNote && <NoteEditor key={selectedNote.id} note={selectedNote} onClose={() => setSelectedNoteId(null)} onSave={onSaveDraft} onRetryConnection={retryConnection} />}
    </div>
  );
}
