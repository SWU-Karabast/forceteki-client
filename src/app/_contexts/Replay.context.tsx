'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */
// gameState mirrors the live board's gameState, which is typed `any`
// (IBoardState.gameState: any, same as Game.context.tsx which disables this rule).
import React, { useContext, useState, useCallback, useEffect, useMemo, useRef, ReactNode } from 'react';
import type { Header, Seat, SwuPgnFile } from '@swupgn/format';
import type { Issue } from '@swupgn/format/validate';
import { redact } from '@swupgn/format/writer';
import type { IOngoingEffectSummary } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import { adaptBoard, type AdaptOptions, type SeatToPlayerId } from '@/app/_utils/swupgnBoardAdapter';
import { cardNames, entityName, type CardNames } from '@/app/_utils/swupgnNames';
import { StepTimeline, type StepBoard } from '@/app/_utils/swupgnTimeline';
import { viewOf, type FileView, type OpenedReplay } from '@/app/_utils/swupgnOpen';
import { chapterMarks as chapterMarksOf, formatRoundPhase, type ChapterMark } from '@/app/_utils/replayPosition';
import { SPEEDS, dwellMs } from '@/app/_utils/replayTiming';
import { stepTransitions, type Transition } from '@/app/_utils/replayTransitions';
import { changedKeys, diffBoards, type BoardChange } from '@/app/_utils/swupgnChanges';
import { buildStory, storyText, type StepStory } from '@/app/_utils/swupgnStory';
import { parseSetId } from '@/app/_utils/swupgnBoardAdapter';
import { seatDeck, type SeatDeck } from '@/app/_utils/swupgnDeck';
import { abilityNames, activeEffectRows, effectNotesByEntity, ongoingEffectSummaries, counterRows, spentAbilityRows, type EffectRow, type SpentAbilityRow } from '@/app/_utils/swupgnEffects';
import { fileNotes as fileNotesOf, type FileNote } from '@/app/_utils/swupgnFileNotes';
import { triggerBlobDownload, sanitizeFilename } from '@/app/_utils/downloadBlob';
import { readPrefs, PREFS_KEY, DEFAULT_PREFS } from '@/app/_utils/replayPrefs';
import { resolveStepRef } from '@/app/_utils/replayDeepLink';
import { ReplayContext } from '@/app/_contexts/ReplayContextCore';

export interface IReplayContextType {
    gameState: any;
    connectedPlayer: string;
    getOpponent: (p: string) => string;

    /** The board's active effects in the live trays' shape. Empty when none is in force ([W-31]). */
    ongoingEffects: IOngoingEffectSummary[];

    /** The file as it was opened: what annotations, export and share links are about. */
    source: OpenedReplay;

    /**
     * The file on screen. It is `source.file`, except for a `full` file viewed as a seat or as
     * the public: then it is what the SDK's `redact` makes of it (SPEC §11). Entity ids are per
     * file, so nothing keyed by one carries over from `source` to here or back.
     */
    file: SwuPgnFile;
    timeline: StepTimeline;
    header: Header;

    /** What the validator said about the opened file: warnings only, since it is valid. */
    warnings: readonly Issue[];

    /** Whose view the opened file is, the view on screen, and the views it can be shown as. */
    sourceView: FileView;
    view: FileView;
    viewChoices: readonly FileView[];
    setView: (v: FileView) => void;

    /** One frame per step. `currentIndex` is the frame on screen; for a valid file it is the step's `seq`. */
    currentIndex: number;
    totalFrames: number;

    /** The board on screen, and the board of the step before it (undefined at the first step). */
    board: StepBoard;
    prevBoard: StepBoard | undefined;
    replayId: string | null;

    /** Card names from the file's `CARDS` section. */
    names: CardNames;

    /** An entity's name as it reads at frame `index` (the current one by default); "a card" when the file does not identify it. */
    nameOfEntity: (key: string | number, index?: number) => string;

    /**
     * Each step's story: the file's blocks in the SDK's words when it has them, else what
     * changed on the board. `stepStory` is the current step's.
     */
    story: StepStory[];
    stepStory: StepStory;

    /** What changed on the board between the step before and the current one. */
    changes: BoardChange[];

    /** What moves on screen going into frame `index` (the animator, the autoplay hold). */
    transitionsAt: (index: number) => Transition[];

    /** Each seat's deck on the current board: what is left of a complete list, or what a partial one has shown. */
    deckNow: Record<Seat, SeatDeck>;

    /** The lasting effects and spent limited abilities the current board holds. An empty list is "none recorded", not "none". */
    activeEffects: EffectRow[];
    spentAbilities: SpentAbilityRow[];

    /** The plan and blast counters a seat has taken this round, where the game has them. */
    countersTaken: EffectRow[];

    /** What the viewer has to say about the opened file: the validator's warnings, where it came from, what kind of file it is. */
    fileNotes: FileNote[];

    /** Download the game as plain text: the story as the Story tab tells it, from the blocks or from the board changes. */
    downloadTextLog: () => void;

    /** Round and phase boundaries, as scrubber marks, and a frame's "Round 2, Action Phase". */
    chapterMarks: ChapterMark[];
    positionLabel: (index: number) => string;

    // Clip range [start,end] (frame indices); playback loops within it. Null = whole game.
    clip: { start: number; end: number } | null;
    setClipStart: () => void;
    setClipEnd: () => void;
    clearClip: () => void;

    play: () => void; pause: () => void; isPlaying: boolean;
    speed: number; setSpeed: (s: number) => void;

    /** Whether step-to-step card motion animates. Persisted with the replay prefs. */
    animate: boolean; setAnimate: (a: boolean) => void;
    stepForward: () => void; stepBack: () => void; seekTo: (i: number) => void;

    /** Seek to the step with this `seq`; nothing happens when the file has none. */
    seekToSeq: (seq: number) => void;

    /** Which seat sits at the bottom of the board, and turning the table. Changes no information. */
    bottomSeat: Seat;
    togglePerspective: () => void; currentPerspective: string;
}

// Created in ReplayContextCore so useGame can read it without importing this module.
export { ReplayContext };

export function useReplay(): IReplayContextType {
    const ctx = useContext(ReplayContext);
    if (!ctx) throw new Error('useReplay must be used within a ReplayProvider');
    return ctx;
}

const P1 = 'Player 1';
const P2 = 'Player 2';
export const SEAT_TO_ID: SeatToPlayerId = { 1: P1, 2: P2 };

/** The views a file can be shown as. Only a `full` file holds enough to show another (SPEC §10.1). */
const viewsOf = (v: FileView): readonly FileView[] => (v === 'full' ? ['full', 1, 2, 'public'] : [v]);

/** The seat a view sits behind: a perspective's own seat, else seat 1. */
const seatBehind = (v: FileView): Seat => (v === 2 ? 2 : 1);

interface ReplayProviderProps {
    replay: OpenedReplay;
    children: ReactNode;
    replayId?: string | null;

    /** Opening position: a step's `seq` (`?t=`), as written in the link. */
    initialStep?: string | null;
    // Deep-linked clip range (?from&to): seek to start and auto-play the range on load. Each
    // end is a step's `seq`.
    clipStart?: string | null;
    clipEnd?: string | null;
}

export const ReplayProvider: React.FC<ReplayProviderProps> = ({
    replay, children, replayId = null, initialStep = null, clipStart = null, clipEnd = null,
}) => {
    const sourceView = viewOf(replay.file);
    const viewChoices = useMemo(() => viewsOf(sourceView), [sourceView]);
    const [view, setViewState] = useState<FileView>(sourceView);
    const [bottomSeat, setBottomSeat] = useState<Seat>(seatBehind(sourceView));

    // The file on screen. A full file shown as a seat or as the public is redacted by the SDK,
    // the same algorithm that made the files the server hands out: the viewer never decides
    // for itself what a seat could see.
    const shown = useMemo<{ file: SwuPgnFile; timeline: StepTimeline }>(() => {
        if (view === sourceView || sourceView !== 'full' || view === 'full') return replay;
        try {
            const file = redact(replay.file, view);
            return { file, timeline: new StepTimeline(file) };
        } catch (err) {
            console.warn('Could not show this file as another view', err);
            return replay;
        }
    }, [replay, view, sourceView]);
    const { file, timeline } = shown;
    const totalFrames = timeline.length;

    const [currentIndex, setIndexState] = useState(0);
    const setCurrentIndex = useCallback((next: number | ((p: number) => number)) => {
        setIndexState((p) => {
            const n = typeof next === 'function' ? next(p) : next;
            return Number.isFinite(n) ? Math.max(0, Math.min(Math.trunc(n), totalFrames - 1)) : p;
        });
    }, [totalFrames]);
    const [isPlaying, setIsPlaying] = useState(false);
    const [speed, setSpeedState] = useState<number>(DEFAULT_PREFS.speed);
    // Ignore a speed outside the supported list rather than let the dwell divide by a stray value.
    const setSpeed = useCallback((s: number) => { if ((SPEEDS as readonly number[]).includes(s)) setSpeedState(s); }, []);
    const [animate, setAnimate] = useState<boolean>(DEFAULT_PREFS.animate);
    // The write effect below fires on mount too, which would commit the still-default values
    // right over whatever the read effect just found. Skipping its first run avoids that.
    const skippedFirstWrite = useRef(false);
    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const prefs = readPrefs(window.localStorage.getItem(PREFS_KEY));
            setSpeedState(prefs.speed);
            setAnimate(prefs.animate);
        } catch { /* localStorage unavailable (private mode, denied) — keep the defaults */ }
    }, []);
    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (!skippedFirstWrite.current) { skippedFirstWrite.current = true; return; }
        try {
            window.localStorage.setItem(PREFS_KEY, JSON.stringify({ speed, animate }));
        } catch { /* localStorage unavailable — the preference just won't survive a reload */ }
    }, [speed, animate]);
    const [clip, setClipState] = useState<{ start: number; end: number } | null>(null);

    const names = useMemo(() => cardNames(file), [file]);

    // A new file: its own view, its seat at the bottom, and the moment its link names.
    useEffect(() => {
        setViewState(viewOf(replay.file));
        setBottomSeat(seatBehind(viewOf(replay.file)));
        const steps = replay.timeline;
        const last = Math.max(0, steps.length - 1);
        const from = resolveStepRef(steps, clipStart);
        const to = resolveStepRef(steps, clipEnd);
        if (from != null && to != null && to >= from) {
            // A deep-linked clip seeks to its start and plays.
            setClipState({ start: Math.min(from, last), end: Math.min(to, last) });
            setIndexState(Math.min(from, last));
            setIsPlaying(to > from);
        } else {
            setClipState(null);
            // Open at the first step (the opening hands) unless the link names a step. One that
            // names no step of this file opens at the start (SPEC §18).
            setIndexState(Math.min(resolveStepRef(steps, initialStep) ?? resolveStepRef(steps, clipStart) ?? 0, last));
            setIsPlaying(false);
        }
    }, [replay, initialStep, clipStart, clipEnd]);

    const setView = useCallback((v: FileView) => {
        if (!viewChoices.includes(v)) return;
        setViewState(v);
        // A seat's view sits behind that seat; the full and public views keep the table as it is.
        if (v === 1 || v === 2) setBottomSeat(v);
    }, [viewChoices]);

    // Every view of a game has the same steps ([R-10]), so the frame carries across a change of view.
    const index = Math.min(currentIndex, totalFrames - 1);
    const board = useMemo(() => timeline.at(index), [timeline, index]);
    const prevBoard = useMemo(() => (index > 0 ? timeline.at(index - 1) : undefined), [timeline, index]);

    const nameOfEntity = useCallback((key: string | number, at: number = index) => {
        const i = Number.isInteger(at) && at >= 0 && at < timeline.length ? at : index;
        return entityName(timeline.at(i).board.entities[String(key)], names);
    }, [timeline, names, index]);

    const chapterMarks = useMemo(() => chapterMarksOf(timeline.steps), [timeline]);
    const positionLabel = useCallback((i: number) => formatRoundPhase(timeline.steps[i]), [timeline]);

    const perspective = SEAT_TO_ID[bottomSeat];

    // The story of every step, once per file on screen.
    const story = useMemo(() => buildStory(file, timeline, (seat) => SEAT_TO_ID[seat]), [file, timeline]);
    const stepStory = story[index];
    const changes = useMemo(() => diffBoards(prevBoard, board), [prevBoard, board]);
    const blocks = useMemo(() => timeline.blocksOf(index), [timeline, index]);
    const transitionsAt = useCallback((i: number): Transition[] => {
        if (!Number.isInteger(i) || i <= 0 || i >= timeline.length) return [];
        const before = timeline.at(i - 1);
        const after = timeline.at(i);
        return stepTransitions(diffBoards(before, after), timeline.blocksOf(i), before, after);
    }, [timeline]);

    // The card last played, as the live board previews it: only a `play` block says a card was
    // played, so a file without blocks shows none. One pass, since a step shows the last play at or before it.
    const lastPlayedByStep = useMemo(() => {
        const out: Array<{ set: string; number: number } | undefined> = new Array(timeline.length).fill(undefined);
        if (!timeline.hasBlocks) return out;
        let last: { set: string; number: number } | undefined;
        for (let i = 0; i < timeline.length; i++) {
            const plays = timeline.blocksOf(i).filter((b) => b.kind === 'play' && b.src !== undefined);
            if (plays.length) {
                const entities = timeline.at(i).board.entities;
                for (const b of plays) last = parseSetId(entities[String(b.src)]?.card) ?? last;
            }
            out[i] = last;
        }
        return out;
    }, [timeline]);

    const words = useMemo(() => ({ names, seatName: (seat: Seat) => SEAT_TO_ID[seat], abilityName: abilityNames(timeline) }), [names, timeline]);
    const activeEffects = useMemo(() => activeEffectRows(board.board, words), [board, words]);
    const spentAbilities = useMemo(() => spentAbilityRows(board.board, words), [board, words]);
    const countersTaken = useMemo(() => counterRows(board.board, words), [board, words]);
    const ongoingEffects = useMemo(() => ongoingEffectSummaries(board.board, SEAT_TO_ID, words), [board, words]);
    const effectNotes = useMemo(() => effectNotesByEntity(board.board, words), [board, words]);

    const deckNow = useMemo<Record<Seat, SeatDeck>>(() => ({
        1: seatDeck(file, timeline, index, 1),
        2: seatDeck(file, timeline, index, 2),
    }), [file, timeline, index]);

    // About the file as opened: a redacted view of it is the viewer's own making.
    const fileNotes = useMemo(() => fileNotesOf(replay.file, replay.timeline, replay.warnings), [replay]);

    const gameState = useMemo(() => {
        // Glow what the step was about: the entities its blocks name, or the ones that changed.
        const named = blocks.flatMap((b) => [b.src, ...(b.targets ?? [])]).filter((k) => k !== undefined).map(String);
        const highlight = new Set((named.length ? named : changedKeys(changes, board)).filter((k) => Object.prototype.hasOwnProperty.call(board.board.entities, k)));
        // The attack arrows are the board's own (`g.attacker`, `g.defender`): the adapter reads them.
        const opts: AdaptOptions = {
            highlight,
            lastPlayedCard: lastPlayedByStep[index],
            effectNotes,
        };
        return adaptBoard(board, file, SEAT_TO_ID, opts);
    }, [board, file, blocks, changes, lastPlayedByStep, index, effectNotes]);

    const downloadTextLog = useCallback(() => {
        const blob = new Blob([storyText(file, timeline, story)], { type: 'text/plain' });
        triggerBlobDownload(blob, sanitizeFilename(`${file.header.P1 || 'Player 1'}-vs-${file.header.P2 || 'Player 2'}.txt`));
    }, [file, timeline, story]);

    const getOpponent = useCallback((p: string) => (p === P1 ? P2 : P1), []);
    const togglePerspective = useCallback(() => setBottomSeat((s) => (s === 1 ? 2 : 1)), []);

    const stepForward = useCallback(() => setCurrentIndex((p) => p + 1), [setCurrentIndex]);
    const stepBack = useCallback(() => setCurrentIndex((p) => p - 1), [setCurrentIndex]);
    const seekTo = useCallback((i: number) => setCurrentIndex(i), [setCurrentIndex]);
    const seekToSeq = useCallback((seq: number) => {
        const i = timeline.indexOfSeq(seq);
        if (i !== undefined) setCurrentIndex(i);
    }, [timeline, setCurrentIndex]);

    /** Where playback goes from `frame`: the next step, the clip's start at its end, or nowhere. */
    const nextFrame = useCallback((frame: number): number | null => {
        const lastFrame = clip ? clip.end : totalFrames - 1;
        if (frame >= lastFrame) return clip && clip.start < clip.end ? clip.start : null;
        return frame + 1;
    }, [clip, totalFrames]);

    const play = useCallback(() => {
        setIsPlaying(true);
        // Advance immediately so Play gives instant feedback instead of a dead wait for the first tick.
        setCurrentIndex((prev) => {
            const next = nextFrame(prev);
            return next !== null && next > prev ? next : prev;
        });
    }, [nextFrame, setCurrentIndex]);
    const pause = useCallback(() => setIsPlaying(false), []);

    // Clip authoring: set the in/out point to the current frame; clear to drop the clip.
    const setClipStart = useCallback(() => setClipState((c) => ({ start: index, end: Math.max(index, c?.end ?? index) })), [index]);
    const setClipEnd = useCallback(() => setClipState((c) => ({ start: Math.min(index, c?.start ?? index), end: index })), [index]);
    const clearClip = useCallback(() => setClipState(null), []);

    useEffect(() => {
        if (!isPlaying) return;
        // A clip loops within [start, end]; normal playback runs to the end and stops.
        const next = nextFrame(index);
        if (next === null) { setIsPlaying(false); return; }
        // The hold is timed for the step ON SCREEN, whose animation is playing now, plus a pause
        // when the turn passes to the other seat.
        const handoff = next > index && timeline.steps[next]?.active !== undefined && timeline.steps[index]?.active !== undefined
            && timeline.steps[next].active !== timeline.steps[index].active;
        const t = setTimeout(() => setCurrentIndex(next), dwellMs(transitionsAt(index), handoff, speed));
        return () => clearTimeout(t);
    }, [isPlaying, speed, index, nextFrame, setCurrentIndex, timeline, transitionsAt]);

    const value: IReplayContextType = useMemo(() => ({
        gameState, connectedPlayer: perspective, getOpponent, ongoingEffects,
        source: replay, file, timeline, header: file.header, warnings: replay.warnings,
        sourceView, view, viewChoices, setView,
        currentIndex: index, totalFrames, board, prevBoard, replayId,
        names, nameOfEntity, story, stepStory, changes, transitionsAt, downloadTextLog, chapterMarks, positionLabel,
        deckNow, activeEffects, spentAbilities, countersTaken, fileNotes,
        clip, setClipStart, setClipEnd, clearClip,
        play, pause, isPlaying, speed, setSpeed, animate, setAnimate,
        stepForward, stepBack, seekTo, seekToSeq,
        bottomSeat, togglePerspective, currentPerspective: perspective,
    }), [gameState, perspective, getOpponent, ongoingEffects, deckNow, activeEffects, spentAbilities, countersTaken, fileNotes, replay, file, timeline, sourceView, view, viewChoices, setView,
        index, totalFrames, board, prevBoard, replayId, names, nameOfEntity, story, stepStory, changes, transitionsAt, downloadTextLog, chapterMarks, positionLabel,
        clip, setClipStart, setClipEnd, clearClip, play, pause, isPlaying, speed, setSpeed, animate,
        stepForward, stepBack, seekTo, seekToSeq, bottomSeat, togglePerspective]);

    return <ReplayContext.Provider value={value}>{children}</ReplayContext.Provider>;
};
