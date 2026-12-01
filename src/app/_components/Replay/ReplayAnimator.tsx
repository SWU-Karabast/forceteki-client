'use client';
import React, { useLayoutEffect, useRef } from 'react';
import { SEAT_TO_ID, useReplay } from '@/app/_contexts/Replay.context';
import { planBeat, type Intent } from '@/app/_utils/frameAnimationPlan';
import { createBoardGeometry, snapOf, type Snapshot } from '@/app/_utils/boardGeometry';
import { RAPID_STEP_MS } from '@/app/_utils/replayTiming';
import * as P from '@/app/_utils/animPrimitives';
import { parseSetId } from '@/app/_utils/swupgnBoardAdapter';
import { s3CardImageURL, type CardImageLocale } from '@/app/_utils/s3Utils';
import { useCardImageLocale } from '@/app/_contexts/CardImageLocale.context';
import type { Seat } from '@swupgn/format';
import type { IReplayAnimatorProps } from './ReplayTypes';

/**
 * Card motion between steps. Runs AFTER React commits the new frame (useLayoutEffect on
 * currentIndex): measures every [data-card-uuid] rect, diffs against the previous step's
 * rects, plans intents from the step's transitions, and runs them as Web Animations on
 * clones in this overlay. Forward by exactly one step animates; anything else snaps.
 */
const ReplayAnimator: React.FC<IReplayAnimatorProps> = ({ containerRef }) => {
    const { currentIndex, transitionsAt, speed, isPlaying, bottomSeat, animate, gameState, board, view } = useReplay();
    const locale = useCardImageLocale();
    const overlayRef = useRef<HTMLDivElement>(null);
    const prevRects = useRef<Snapshot | null>(null);
    const prevIndex = useRef(currentIndex);
    const lastRun = useRef(0);
    const prevView = useRef(view);
    // Each animation with the cleanup it owes: a cancel fires `oncancel` on a LATER
    // task, so the previous beat's `show()` / zIndex restore would land after the new
    // beat had already hidden its cards. The cleanup runs them itself instead.
    const active = useRef<{ anim: Animation; onDone?: () => void }[]>([]);
    const timers = useRef<number[]>([]);
    const hidden = useRef<HTMLElement[]>([]);

    useLayoutEffect(() => {
        const container = containerRef.current, overlay = overlayRef.current;
        if (!container || !overlay) return;
        // 1. cancel whatever is still running, restore hidden live cards, empty the overlay
        active.current.forEach(({ anim, onDone }) => { anim.onfinish = anim.oncancel = null; anim.cancel(); onDone?.(); }); active.current = [];
        timers.current.forEach((t) => window.clearTimeout(t)); timers.current = [];
        hidden.current.forEach((el) => { el.style.opacity = ''; }); hidden.current = [];
        overlay.replaceChildren();
        // 2. measure the committed frame, unless no animation can follow it: measuring forces a
        // layout and serializes every card, on every frame of a scrub or autoplay.
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!animate || reduced) {
            prevRects.current = null;
            prevIndex.current = currentIndex;
            return;
        }
        const geom = createBoardGeometry(container);
        const next = geom.measureAll();
        const old = prevRects.current;
        prevRects.current = next;
        const from = prevIndex.current; prevIndex.current = currentIndex;
        const now = performance.now(); const dt = now - lastRun.current; lastRun.current = now;
        // 3. animate only a deliberate forward step of exactly one step, in the same view: entity
        // keys are per file, so a change of view is a different set of cards, not a move.
        const sameView = prevView.current === view; prevView.current = view;
        if (!old || !sameView || currentIndex !== from + 1 || dt < RAPID_STEP_MS) return;
        // 4. plan and run
        const cRect = container.getBoundingClientRect();
        const ids = SEAT_TO_ID;
        // The planner names a seat's base `base@<seat>`, resolved off the board's own layout.
        const baseEls = geom.bases(bottomSeat);
        const intents = planBeat({
            prev: old, next, transitions: transitionsAt(currentIndex), bottomSeat,
            piles: { resource: { 1: geom.pile('resource', ids[1]), 2: geom.pile('resource', ids[2]) }, discard: { 1: geom.pile('discard', ids[1]), 2: geom.pile('discard', ids[2]) } },
            bases: { 1: snapOf(baseEls[1]), 2: snapOf(baseEls[2]) },
            hidden: { 1: geom.hidden(ids[1]), 2: geom.hidden(ids[2]) },
            arenaBand: geom.arenaBand(),
        });
        const rate = isPlaying ? Math.max(0.05, speed) : 1;   // manual steps play at natural pace
        const stage: P.Stage = {
            rate,
            findCard: (u) => {
                const base = /^base@([12])$/.exec(u);
                if (base) return baseEls[Number(base[1]) as Seat];
                return container.querySelector<HTMLElement>(`[data-card-uuid="${CSS.escape(u)}"]`);
            },
            clone: (snap, z) => { const el = fromCopy(snap.copy); Object.assign(el.style, { position: 'absolute', left: `${snap.x - cRect.left}px`, top: `${snap.y - cRect.top}px`, width: `${snap.w}px`, height: `${snap.h}px`, margin: '0', pointerEvents: 'none', transformOrigin: '0 0', zIndex: z != null ? String(z) : '' }); overlay.appendChild(el); return el; },
            layer: (snap, z, opts) => { const outer = document.createElement('div'); Object.assign(outer.style, { position: 'absolute', left: `${snap.x - cRect.left}px`, top: `${snap.y - cRect.top}px`, width: `${snap.w}px`, height: `${snap.h}px`, transformOrigin: opts?.origin ?? 'center', pointerEvents: 'none', zIndex: String(z), filter: opts?.shadow ?? '' }); const inner = document.createElement('div'); Object.assign(inner.style, { width: '100%', height: '100%', position: 'relative', transformOrigin: 'center' }); outer.appendChild(inner); overlay.appendChild(outer); return { outer, inner }; },
            face: (copy) => { const el = fromCopy(copy); Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', margin: '0' }); return el; },
            node: () => document.createElement('div'),
            mount: (el) => overlay.appendChild(el),
            rel: (p) => ({ left: p.x - cRect.left, top: p.y - cRect.top }),
            hide: (el) => { if (el) { el.style.opacity = '0'; hidden.current.push(el); } },
            show: (el) => { if (el) el.style.opacity = ''; },
            animate: (el, kf, timing, onDone) => { const a = el.animate(kf, timing); a.playbackRate = rate; active.current.push({ anim: a, onDone }); a.onfinish = a.oncancel = () => onDone?.(); },
            later: (ms, fn) => { timers.current.push(window.setTimeout(fn, ms / rate)); },
            board: () => container,
        };
        // A face-down play has no rendered face to clone: its art comes from the card the entity is on this board.
        const artOf = (uuid: string) => faceArt(board.board.entities[uuid]?.card, locale);
        for (const intent of intents) run(intent, stage, artOf);
    // gameState is in the deps so the effect runs after the board re-rendered the new frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentIndex, gameState]);

    return <div ref={overlayRef} aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 5 }} />;
};

// A fresh clone of the copy measured with the frame: never a re-parse of serialized HTML.
function fromCopy(copy: Element | null): HTMLElement {
    const el = (copy?.cloneNode(true) as HTMLElement | undefined) ?? document.createElement('div');
    // A clone must never answer a `[data-card-uuid]` query: it would be measured as
    // the card's rect next beat, or hidden in place of the live node.
    el.removeAttribute('data-card-uuid');
    return el;
}

/** A card's own art from its card id, for a face-down play. The id comes from an untrusted
 *  file: one that names no printed card gets no art and the cardback stays. */
const faceArt = (cardId: unknown, locale: CardImageLocale): string | undefined => {
    const setId = parseSetId(cardId);
    return setId ? s3CardImageURL({ setId, type: '', id: String(cardId) }, locale) : undefined;
};

function run(i: Intent, s: P.Stage, artOf: (uuid: string) => string | undefined): void {
    switch (i.type) {
        case 'move': return P.slide(s, { uuid: i.uuid, from: i.from, to: i.to, delay: i.delay });
        case 'enter': return P.enterFade(s, { uuid: i.uuid, delay: i.delay });
        case 'exit': return P.exitFade(s, { from: i.rect, delay: i.delay });
        case 'playFlip': return P.playFlip(s, { uuid: i.uuid, from: i.from, to: i.to, faceDown: i.faceDown });
        case 'lunge': return P.lunge(s, { uuid: i.uuid, from: i.from, to: i.to, delay: i.delay });
        case 'shake': return P.shake(s, { uuid: i.uuid, amplitude: i.amplitude, delay: i.delay });
        case 'tracer': return P.tracer(s, { from: i.from, to: i.to, color: i.color, delay: i.delay });
        case 'flash': return P.flash(s, { rect: i.rect, color: i.color, delay: i.delay });
        case 'eventStage': return P.eventStage(s, { ...i, faceUp: i.faceDown ? artOf(i.uuid) : undefined });
        case 'upgradeStage': return P.upgradeStage(s, { ...i, faceUp: i.faceDown ? artOf(i.uuid) : undefined });
        case 'resourceStage': return P.resourceStage(s, i);
        case 'leaderDeploy': return P.leaderDeploy(s, i);
        default: {
            // A new Intent variant that isn't handled above fails the build here instead of
            // silently doing nothing at runtime.
            const _exhaustive: never = i;
            void _exhaustive;
        }
    }
}
export default ReplayAnimator;
