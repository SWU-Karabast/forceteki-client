import type { DeckLine, Seat, SwuPgnFile } from '@swupgn/format';
import type { StepBoard, StepTimeline } from './swupgnTimeline';

/**
 * What a file says about a seat's deck at a step.
 *
 * A card in a deck is not an entity: a deck is its seat's `deckCount` (SPEC §7.1). What a deck
 * holds needs no attribute and no rule of the game (§7.3): it is the `main` of the seat's
 * complete DECKS line (§12.1) less the cards of the entities that seat owns outside zone
 * `deck`, tokens, leaders and the base left out. It is exact from one board, in a `full` file
 * and in a seat's own file.
 *
 * A line that is not complete (the other seat in a perspective file, both seats in a public
 * one) lists only the cards the file reveals, with no counts, because one copy can appear as
 * two entities to a viewer. Nothing is subtracted from it: it is shown as what was seen.
 *
 * The order of a deck is the seat's `deckOrder` attribute: its card ids, top first, current at
 * every step ([W-69]). Only a `full` file holds it, and a writer may write none. When the board
 * has it the next draws are read off it; when it has not, the file does not record them, and
 * nothing here works an order out from anything else.
 */
export interface DeckCount { cardId: string; count: number }

export interface SeatDeck {
    seat: Seat;

    /** The seat's DECKS line is its whole deck, with counts. */
    complete: boolean;

    /** `deckCount` on the board: how many cards the deck holds. Undefined when the file does not say. */
    deckCount: number | undefined;

    /** With a complete list: what is still in the deck. */
    remaining?: DeckCount[];

    /**
     * With a complete list: how many more cards `remaining` holds than `deckCount` says. Zero when
     * the list and the board agree. It is above zero when the file names a card by one id in its
     * deck list and another on the board (two printings of one card, which [W-17] forbids a
     * writer): such a card cannot be taken off the list, and the viewer does not guess which it is.
     */
    drift?: number;

    /** With a partial list: the cards this file has shown from the deck, in the order it showed them. */
    seen?: string[];

    /** The sideboard, when the line gives one. */
    sideboard?: DeckCount[];

    /** The deck, top card first, when the board holds the seat's `deckOrder`. */
    next?: string[];

    /**
     * Why there is no `next`: this file is not a `full` one, which alone can hold a deck's order
     * (`not-full`), or it is and its writer wrote none (`not-recorded`).
     */
    orderUnknown?: 'not-full' | 'not-recorded';
}

const isSeat = (v: unknown): v is Seat => v === 1 || v === 2;
const isToken = (cardId: string): boolean => cardId.startsWith('TOKEN:');

function lineOf(file: SwuPgnFile, seat: Seat): DeckLine | undefined {
    return file.decks.find((d) => d && typeof d === 'object' && d.p === seat);
}

const counted = (entries: unknown): DeckCount[] =>
    (Array.isArray(entries) ? entries : [])
        .filter((e): e is [string, number] => Array.isArray(e) && typeof e[0] === 'string' && Number.isSafeInteger(e[1]) && (e[1] as number) > 0)
        .map(([cardId, count]) => ({ cardId, count: Math.min(count, 1000) }));

/** The most deck cards read off one `deckOrder`: a deck has a few dozen, and the file is untrusted. */
const MAX_ORDER = 500;

/** A seat's deck on one board. */
export function seatDeck(file: SwuPgnFile, timeline: StepTimeline, index: number, seat: Seat): SeatDeck {
    const sb: StepBoard = timeline.at(index);
    const line = lineOf(file, seat);
    const seatAttrs = sb.board.entities[`p${seat}`]?.a ?? {};
    const n = seatAttrs.deckCount;
    const deckCount = typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : undefined;
    const out: SeatDeck = { seat, complete: line?.complete === true, deckCount };

    // The order of the deck is on the board or nowhere.
    const order = Array.isArray(seatAttrs.deckOrder) ? seatAttrs.deckOrder.slice(0, MAX_ORDER).filter((id): id is string => typeof id === 'string') : undefined;
    if (order) out.next = order;
    else out.orderUnknown = file.header.Visibility === 'full' ? 'not-recorded' : 'not-full';
    if (!line) return out;

    if (line.complete !== true) {
        out.seen = (Array.isArray(line.main) ? line.main : []).map((e) => (Array.isArray(e) ? e[0] : undefined)).filter((id): id is string => typeof id === 'string');
        return out;
    }

    const left = new Map<string, number>();
    for (const { cardId, count } of counted(line.main)) left.set(cardId, (left.get(cardId) ?? 0) + count);
    // Every card the seat owns that is on the board outside its deck is out of the deck, whoever
    // holds it now. A deck card that is only being looked at (zone `deck`) is still in it. Tokens,
    // the leaders and the base were never in it.
    const notDeckCards = new Set<unknown>([...(Array.isArray(line.leaders) ? line.leaders : []), line.base]);
    for (const e of Object.values(sb.board.entities)) {
        if (!isSeat(e.owner) || e.owner !== seat || typeof e.card !== 'string' || e.zone === 'deck' || isToken(e.card) || notDeckCards.has(e.card)) continue;
        const have = left.get(e.card);
        if (have !== undefined && have > 0) left.set(e.card, have - 1);
    }
    out.remaining = [...left].filter(([, count]) => count > 0).map(([cardId, count]) => ({ cardId, count }));
    if (deckCount !== undefined) out.drift = out.remaining.reduce((sum, r) => sum + r.count, 0) - deckCount;
    const side = counted(line.sideboard);
    if (side.length) out.sideboard = side;

    return out;
}
