'use client';
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef, ReactNode } from 'react';
import { serialize, type Annotation, type SwuPgnFile } from '@swupgn/format';
import {
    loadAnnotations, saveAnnotations, mergeAnnotations, mergeForExport, type WorkingAnnotation,
} from '@/app/_utils/replayAnnotations';
import { getAnnotationAuthor, setAnnotationAuthor } from '@/app/_utils/annotationAuthor';
import { downloadSwuPgn } from '@/app/_utils/downloadBlob';

export interface IReplayAnnotationsContext {
    // Session-authored notes (the editable working copy).
    working: WorkingAnnotation[];
    // All notes on the step with this seq: the file's own (read-only) then the working copy.
    threadFor: (seq: number) => Annotation[];

    /** Whether any note is about the step with this seq. */
    hasNotes: (seq: number) => boolean;

    /** Add a note about the step with this `seq` (SPEC §14: a note points at a step the file has). */
    addAnnotation: (seq: number, fields: { nag?: string; text?: string; parent?: string }) => void;
    updateAnnotation: (id: string, patch: { nag?: string; text?: string }) => void;
    deleteAnnotation: (id: string) => void;
    author: string;
    setAuthor: (name: string) => void;
    // The file with its own notes and then the working notes, for export.
    exportFile: () => SwuPgnFile;
    // Download the .swupgn including the working notes.
    downloadWithAnnotations: () => void;
}

const ReplayAnnotationsContext = createContext<IReplayAnnotationsContext | null>(null);

export function useReplayAnnotations(): IReplayAnnotationsContext {
    const ctx = useContext(ReplayAnnotationsContext);
    if (!ctx) throw new Error('useReplayAnnotations must be used within a ReplayAnnotationsProvider');
    return ctx;
}

// Client-only id for React keys + edit/delete. Stripped before serialize. crypto.randomUUID
// needs a secure context; fall back to time+counter so non-HTTPS dev origins still work.
let idCounter = 0;
function makeId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    idCounter += 1;
    return `a${Date.now().toString(36)}-${idCounter}`;
}

interface ProviderProps {

    /** The file as it was opened. Notes belong to it, whichever view of it is on screen: a note points at a step, and every view has the same steps. */
    file: SwuPgnFile;
    replayId: string | null;
    children: ReactNode;
}

export const ReplayAnnotationsProvider: React.FC<ProviderProps> = ({ file, replayId, children }) => {
    const [working, setWorking] = useState<WorkingAnnotation[]>([]);
    const [author, setAuthorState] = useState<string>('');

    // The replayId whose stored notes the working copy holds (null: none loaded yet).
    const loadedFor = useRef<string | null>(null);

    // Each mutation persists the working copy to IndexedDB (no-op without a replayId —
    // an un-saved upload stays in-memory but is still exportable). A failed write (e.g.
    // QuotaExceededError) is logged rather than silently dropped, so the on-disk copy
    // diverging from the in-memory notes is at least visible in the console.
    const persist = useCallback((next: WorkingAnnotation[], deletedIds: string[] = []) => {
        saveAnnotations(replayId, next, Date.now(), deletedIds).catch((err) =>
            console.warn('Failed to persist replay annotations', err));
    }, [replayId]);

    // Load the working copy + author when the replay changes. After an upload the board
    // mounts with replayId=null and the id arrives later: notes made in between are merged
    // with the stored ones (and saved, since persist was a no-op until now), not replaced.
    useEffect(() => {
        let active = true;
        setAuthorState(getAnnotationAuthor(''));
        // Switching from one stored replay to another: the old replay's notes are not this one's.
        const carryOver = loadedFor.current === null;
        if (!carryOver) setWorking([]);
        loadAnnotations(replayId).then((anns) => {
            if (!active) return;
            loadedFor.current = replayId;
            setWorking((prev) => {
                if (!carryOver || prev.length === 0) return anns;
                const merged = mergeAnnotations(anns, prev);
                persist(merged);
                return merged;
            });
        }).catch((err) => {
            // Keep the working notes; only the stored copy is unavailable.
            console.warn('Failed to load replay annotations', err);
        });
        return () => { active = false; };
    }, [replayId, persist]);

    const addAnnotation = useCallback((seq: number, fields: { nag?: string; text?: string; parent?: string }) => {
        const note: WorkingAnnotation = {
            _id: makeId(),
            seq,
            ts: Date.now(),
            ...(fields.nag ? { nag: fields.nag } : {}),
            ...(fields.text ? { text: fields.text } : {}),
            ...(fields.parent ? { parent: fields.parent } : {}),
            ...(author ? { by: author } : {}),
        };
        setWorking((prev) => {
            const next = [...prev, note];
            persist(next);
            return next;
        });
    }, [author, persist]);

    const updateAnnotation = useCallback((id: string, patch: { nag?: string; text?: string }) => {
        setWorking((prev) => {
            const next = prev.map((w) => (w._id === id
                ? { ...w, nag: patch.nag ?? w.nag, text: patch.text ?? w.text }
                : w));
            persist(next);
            return next;
        });
    }, [persist]);

    const deleteAnnotation = useCallback((id: string) => {
        setWorking((prev) => {
            const next = prev.filter((w) => w._id !== id);
            persist(next, [id]);
            return next;
        });
    }, [persist]);

    const setAuthor = useCallback((name: string) => {
        setAuthorState(name);
        setAnnotationAuthor(name);
    }, []);

    const annotatedSteps = useMemo(() => {
        const seqs = new Set<number>();
        for (const a of file.annotations) seqs.add(a.seq);
        for (const w of working) seqs.add(w.seq);
        return seqs;
    }, [file.annotations, working]);
    const hasNotes = useCallback((seq: number) => annotatedSteps.has(seq), [annotatedSteps]);

    const threadFor = useCallback((seq: number): Annotation[] => [
        ...file.annotations.filter((a) => a.seq === seq),
        ...working.filter((w) => w.seq === seq),
    ], [file.annotations, working]);

    const exportFile = useCallback(() => mergeForExport(file, working), [file, working]);

    // The SDK's serializer writes the file in canonical form (SPEC §4.5): every record, tag and
    // section the file had, its own notes, then this session's notes after them (§14).
    const downloadWithAnnotations = useCallback(() => {
        downloadSwuPgn(file.header, serialize(exportFile()));
    }, [file, exportFile]);

    const value = useMemo<IReplayAnnotationsContext>(() => ({
        working, threadFor, hasNotes,
        addAnnotation, updateAnnotation, deleteAnnotation,
        author, setAuthor, exportFile, downloadWithAnnotations,
    }), [working, threadFor, hasNotes, addAnnotation, updateAnnotation, deleteAnnotation,
        author, setAuthor, exportFile, downloadWithAnnotations]);

    return <ReplayAnnotationsContext.Provider value={value}>{children}</ReplayAnnotationsContext.Provider>;
};
