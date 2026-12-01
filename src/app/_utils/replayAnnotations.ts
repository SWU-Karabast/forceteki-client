import type { Annotation, SwuPgnFile } from '@swupgn/format';
import { openDB, closeWhenSettled, ANNOTATIONS_STORE, REPLAYS_STORE } from './replayStorage';

/**
 * A working-copy annotation: a file Annotation (SPEC §14) plus two client-only fields. `_id`
 * gives stable React keys and edit/delete targeting, and `ts` (epoch milliseconds) orders a
 * thread while it is being written. Neither is part of the format: an annotation line holds
 * only `seq`, `text`, `nag`, `by`, `id` and `parent`, so both are left out on export, where a
 * note's place in the file is its order. Working notes are kept apart from the file's own
 * annotations (which stay read-only in the app); export appends them.
 */
export interface WorkingAnnotation extends Annotation {
    _id: string;
    ts?: number;
}

interface AnnotationRecord {
    replayId: string;
    annotations: WorkingAnnotation[];
    // `_id`s of notes deleted in any tab. A stale tab still holding a deleted note in memory
    // would otherwise put it back on its next save, so the merge drops every id listed here.
    deleted?: string[];
    lastModified: number;
}

/**
 * Union two note lists by `_id`. A note in both takes the `overlay` copy (this tab's edit);
 * order is base first, then the overlay's new notes. Ids in `deleted` are dropped.
 */
export function mergeAnnotations(
    base: WorkingAnnotation[],
    overlay: WorkingAnnotation[],
    deleted: Iterable<string> = [],
): WorkingAnnotation[] {
    const byId = new Map<string, WorkingAnnotation>();
    for (const a of base) byId.set(a._id, a);
    for (const a of overlay) byId.set(a._id, a);
    for (const id of deleted) byId.delete(id);
    return [...byId.values()];
}

/** Load the working-copy notes for a replay, or [] if none / no replayId. */
export async function loadAnnotations(replayId: string | null): Promise<WorkingAnnotation[]> {
    if (!replayId) return [];
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(ANNOTATIONS_STORE, 'readonly');
        closeWhenSettled(db, tx);
        const request = tx.objectStore(ANNOTATIONS_STORE).get(replayId);
        request.onsuccess = () => {
            const rec = request.result as AnnotationRecord | undefined;
            resolve(rec?.annotations ?? []);
        };
        request.onerror = () => reject(request.error);
    });
}

/**
 * Persist the working-copy notes for a replay. No-op without a replayId (in-memory only).
 * Another tab may have saved notes since this one loaded, so the write reads the stored
 * record and merges into it by `_id` rather than overwriting it. `deletedIds` are the notes
 * this tab removed; they join the record's tombstones so no tab resurrects them. Nothing is
 * written once the replay itself is gone: deleting it (in any tab) dropped its notes and
 * tombstones, and a stale tab's save would put them back for a re-upload to find.
 */
export async function saveAnnotations(
    replayId: string | null,
    annotations: WorkingAnnotation[],
    now = 0,
    deletedIds: string[] = [],
): Promise<void> {
    if (!replayId) return;
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction([ANNOTATIONS_STORE, REPLAYS_STORE], 'readwrite');
        closeWhenSettled(db, tx);
        const store = tx.objectStore(ANNOTATIONS_STORE);
        const replay = tx.objectStore(REPLAYS_STORE).get(replayId);
        const request = store.get(replayId);
        request.onsuccess = () => {
            if (replay.result === undefined) return;
            const stored = request.result as AnnotationRecord | undefined;
            const deleted = [...new Set([...(stored?.deleted ?? []), ...deletedIds])];
            const record: AnnotationRecord = {
                replayId,
                annotations: mergeAnnotations(stored?.annotations ?? [], annotations, deleted),
                ...(deleted.length ? { deleted } : {}),
                lastModified: now,
            };
            store.put(record);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        // A commit that fails (QuotaExceededError) aborts the transaction and fires no error.
        tx.onabort = () => reject(tx.error ?? new Error('Replay notes transaction aborted'));
    });
}

/**
 * Convert a working note to a file Annotation. The client `_id` is written as the stable `id`
 * so threaded replies (which name a parent id) survive export and import.
 *
 * Only the fields the format defines go out, never the stored record as a whole: the schema
 * allows no other, and the viewer refuses a file that is not valid. `text` and `by` are
 * written in Unicode NFC (SPEC §14), so two notes that look the same compare the same.
 */
export function toAnnotation(w: WorkingAnnotation): Annotation {
    return {
        seq: w.seq,
        ...(typeof w.text === 'string' ? { text: w.text.normalize('NFC') } : {}),
        ...(typeof w.nag === 'string' ? { nag: w.nag } : {}),
        ...(typeof w.by === 'string' ? { by: w.by.normalize('NFC') } : {}),
        id: w.id ?? w._id,
        ...(typeof w.parent === 'string' ? { parent: w.parent } : {}),
    };
}

/**
 * The file to export: its own annotations, then the working copy. An annotator only adds
 * notes, after the ones already there, and changes none (SPEC §14).
 */
export function mergeForExport(file: SwuPgnFile, working: WorkingAnnotation[]): SwuPgnFile {
    return { ...file, annotations: [...file.annotations, ...working.map(toAnnotation)] };
}
