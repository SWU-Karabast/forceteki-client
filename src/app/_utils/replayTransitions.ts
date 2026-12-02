import type { BlockRecord, Entity, Seat } from '@swupgn/format';
import { seatOf } from './swupgnBoardAdapter';
import type { BoardChange } from './swupgnChanges';
import type { StepBoard } from './swupgnTimeline';

export type Arena = 'groundArena' | 'spaceArena';
export type Transition =
    | { kind: 'play'; card: string; seat: Seat; to: Arena; token: boolean }
    | { kind: 'upgrade'; card: string; seat: Seat; host: string }
    | { kind: 'event'; card: string; seat: Seat }
    | { kind: 'leaderDeploy'; card: string; seat: Seat; to: Arena; pilotHost?: string }
    | { kind: 'leaderReturn'; card: string; seat: Seat }
    | { kind: 'leaderFlip'; card: string; seat: Seat }
    | { kind: 'attack'; atk: string; def: string; seat: Seat; defenderType: 'unit' | 'base'; survived: boolean }
    | { kind: 'damage'; src?: string; tgt: string; amt: number; hp: number; survived: boolean }
    | { kind: 'baseHit'; seat: Seat; amt: number; hp: number }
    | { kind: 'heal'; tgt: string; amt: number; hp: number }
    | { kind: 'defeat'; card: string; seat: Seat; reason: string; by?: string }
    | { kind: 'resource'; card: string; seat: Seat }
    | { kind: 'draw'; seat: Seat; cards: string[] }
    | { kind: 'discard'; seat: Seat; cards: string[] }
    | { kind: 'capture'; card: string; by?: string }
    | { kind: 'release'; card: string }
    | { kind: 'transfer'; card: string; from: string; to: string }
    | { kind: 'steal'; card: string; to: Seat }
    | { kind: 'badge'; card: string; token: string; delta: number }
    | { kind: 'exhaust'; card: string }
    | { kind: 'ready'; card: string };

// ---- From a step to its transitions -------------------------------------------------------


const ARENA: Record<string, Arena> = { ground: 'groundArena', space: 'spaceArena' };
const isArena = (z: string | undefined): z is 'ground' | 'space' => z === 'ground' || z === 'space';
const isToken = (e: Entity | undefined): boolean => e?.a.kind === 'token' || (e?.a.kind === undefined && typeof e?.card === 'string' && e.card.startsWith('TOKEN:'));

/** The planner's name for a seat's base: Board lays the bases out by seat, not by card. */
const baseRef = (seat: Seat): string => `base@${seat}`;

/**
 * What moves on screen between the board at one step and the board at the next, for the
 * animator and the autoplay hold. Every transition is keyed by entity key, which is what a
 * board card's `data-card-uuid` is.
 *
 * Motion is read off the two boards (`changes`, from swupgnChanges): what entered, left,
 * moved, was damaged or changed hands. Those are facts, so a file with no blocks animates
 * too. Who struck whom is in one of two places and is never worked out from damage: an
 * `attack` block, or the board itself, which names the attacker and the defender while an
 * attack is being resolved at a step (`g.attacker`, `g.defender`). The lunge is drawn for
 * either; with neither, the damage flashes where it landed and nothing lunges.
 */
export function stepTransitions(changes: readonly BoardChange[], blocks: readonly BlockRecord[], prev: StepBoard | undefined, next: StepBoard): Transition[] {
    if (!prev) return [];
    const before = prev.board.entities;
    const after = next.board.entities;
    const has = (m: Record<string, Entity>, k: string): boolean => Object.prototype.hasOwnProperty.call(m, k);
    const ent = (key: string): Entity | undefined => (has(after, key) ? after[key] : has(before, key) ? before[key] : undefined);
    const inArenaAfter = (key: string): boolean => has(after, key) && isArena(after[key].zone);
    const out: Transition[] = [];

    // Attacks, from blocks: attacker, defender, and whether each pair's combat damage is the lunge's.
    const combat = new Set<string>();
    const lunge = (atk: string, target: string, seat: Seat): void => {
        const seatTarget = /^p([12])$/.exec(target);
        const defender = ent(target);
        const onBase = !!seatTarget || defender?.a.kind === 'base';
        const defSeat = seatTarget ? (Number(seatTarget[1]) as Seat) : seatOf(defender);
        const def = onBase && defSeat ? baseRef(defSeat) : target;
        out.push({ kind: 'attack', atk, def, seat, defenderType: onBase ? 'base' : 'unit', survived: onBase || inArenaAfter(target) });
        combat.add(atk);
        if (!onBase) combat.add(target);
    };
    for (const b of blocks) {
        if (b.kind !== 'attack' || b.src === undefined || !b.targets?.length || (b.p !== 1 && b.p !== 2)) continue;
        lunge(String(b.src), String(b.targets[0]), b.p);
    }
    // An attack the board shows being resolved at this step and not at the last, which no block of the step told.
    for (const c of changes) {
        if (c.kind !== 'attack' || c.def === undefined || combat.has(c.atk)) continue;
        const seat = seatOf(ent(c.atk));
        if (seat) lunge(c.atk, c.def, seat);
    }

    const draws: Record<Seat, string[]> = { 1: [], 2: [] };
    const drew: Record<Seat, boolean> = { 1: false, 2: false };
    for (const c of changes) {
        switch (c.kind) {
            case 'move': {
                const e = ent(c.key);
                const seat = c.seat ?? c.fromSeat;
                if (!seat) break;
                const leader = e?.a.kind === 'leader';
                if (c.from === 'hand' && isArena(c.to)) {
                    if (c.host !== undefined) out.push({ kind: 'upgrade', card: c.key, seat: c.fromSeat ?? seat, host: c.host });
                    else out.push({ kind: 'play', card: c.key, seat, to: ARENA[c.to], token: false });
                } else if (c.from === 'hand' && c.to === 'base' && c.host !== undefined) {
                    out.push({ kind: 'upgrade', card: c.key, seat: c.fromSeat ?? seat, host: c.host });
                } else if (leader && c.from === 'base' && isArena(c.to)) {
                    out.push({ kind: 'leaderDeploy', card: c.key, seat, to: ARENA[c.to], ...(c.host !== undefined ? { pilotHost: c.host } : {}) });
                } else if (leader && isArena(c.from) && c.to === 'base') {
                    out.push({ kind: 'leaderReturn', card: c.key, seat });
                } else if (c.from === 'hand' && c.to === 'resource') {
                    out.push({ kind: 'resource', card: c.key, seat });
                } else if (c.from === 'hand' && c.to === 'discard') {
                    // An event card going from a hand to the discard pile is shown on its way, whatever sent it there.
                    if (e?.a.kind === 'event') out.push({ kind: 'event', card: c.key, seat: c.fromSeat ?? seat });
                    else out.push({ kind: 'discard', seat: c.fromSeat ?? seat, cards: [c.key] });
                } else if (isArena(c.from) && isArena(c.to)) {
                    out.push({ kind: 'transfer', card: c.key, from: ARENA[c.from], to: ARENA[c.to] });
                } else if (isArena(c.from) && c.to === 'captured') {
                    out.push({ kind: 'capture', card: c.key, ...(c.host !== undefined ? { by: c.host } : {}) });
                } else if (c.from === 'captured' && isArena(c.to)) {
                    out.push({ kind: 'release', card: c.key });
                } else if (isArena(c.from) && c.to === 'discard') {
                    // A unit left play for a discard pile: its exit, by whatever cause. An upgrade
                    // has no place of its own on the board to fade from; it goes with its strip.
                    if (has(before, c.key) && before[c.key].parent === undefined) out.push({ kind: 'defeat', card: c.key, seat: c.fromSeat ?? seat, reason: '' });
                } else if (c.to === 'hand' && c.seat) {
                    draws[c.seat].push(c.key);
                    drew[c.seat] = true;
                }
                break;
            }
            case 'enter': {
                const e = ent(c.key);
                if (!c.seat) break;
                if (c.zone === 'hand') {
                    draws[c.seat].push(c.key);
                    drew[c.seat] = true;
                } else if (c.zone === 'resource') {
                    out.push({ kind: 'resource', card: c.key, seat: c.seat });
                } else if (isArena(c.zone) && c.host !== undefined && isToken(e)) {
                    out.push({ kind: 'badge', card: c.host, token: String(e?.card ?? ''), delta: 1 });
                } else if (isArena(c.zone) && c.host === undefined) {
                    // A token unit appears where it stands; a card a perspective file first sees as it is played comes from its owner's hand.
                    out.push({ kind: 'play', card: c.key, seat: c.seat, to: ARENA[c.zone], token: isToken(e) });
                } else if (isArena(c.zone) && c.host !== undefined) {
                    out.push({ kind: 'upgrade', card: c.key, seat: c.seat, host: c.host });
                } else if (c.zone === 'discard' && e?.a.kind === 'event') {
                    out.push({ kind: 'event', card: c.key, seat: c.seat });
                }
                break;
            }
            case 'leave': {
                const e = ent(c.key);
                if (c.host !== undefined && isToken(e)) out.push({ kind: 'badge', card: c.host, token: String(e?.card ?? ''), delta: -1 });
                else if (isArena(c.zone) && c.host === undefined && c.seat) out.push({ kind: 'defeat', card: c.key, seat: c.seat, reason: '' });
                break;
            }
            case 'control':
                if (c.to) out.push({ kind: 'steal', card: c.key, to: c.to });
                break;
            case 'damage': {
                const e = ent(c.key);
                const seat = seatOf(e);
                const left = c.hp !== undefined ? Math.max(0, c.hp - c.now) : 0;
                if (c.base) {
                    if (seat && c.delta > 0) out.push({ kind: 'baseHit', seat, amt: c.delta, hp: left });
                } else if (c.delta < 0) {
                    out.push({ kind: 'heal', tgt: c.key, amt: -c.delta, hp: left });
                } else if (!combat.has(c.key)) {
                    // Combat damage is drawn by the lunge; anything else is a flash where it landed.
                    out.push({ kind: 'damage', tgt: c.key, amt: c.delta, hp: left, survived: inArenaAfter(c.key) });
                }
                break;
            }
            case 'exhaust':
            case 'ready':
                if (c.zone !== 'resource') out.push({ kind: c.kind, card: c.key });
                break;
            case 'flip': {
                const seat = seatOf(ent(c.key));
                if (seat) out.push({ kind: 'leaderFlip', card: c.key, seat });
                break;
            }
            case 'hand':
                // A hand that grew by cards this file does not show: the draw is still seen, face down.
                if (c.delta > 0 && !drew[c.seat]) drew[c.seat] = true;
                break;
            default:
                break;
        }
    }
    for (const seat of [1, 2] as Seat[]) {
        if (drew[seat]) out.push({ kind: 'draw', seat, cards: draws[seat] });
    }
    return out;
}
