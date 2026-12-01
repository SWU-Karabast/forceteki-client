import type { BlockRecord, DeckLine, Seat, SwuPgnFile } from '@swupgn/format';
import type { StepBoard, StepTimeline } from './swupgnTimeline';

/**
 * What a file says about a seat's deck at a step.
 *
 * A card in a deck is not an entity: a deck is its seat's `deckCount` (SPEC §7.1). So what is
 * still in a deck is never listed. But a `complete` DECKS line gives the whole main deck with
 * counts (§12.1), and every card of it that is NOT in the deck is an entity on the board. The
 * remaining deck is the list minus those entities: exact, from one board, with no history.
 *
 * A line that is not complete (the other seat in a perspective file, both seats in a public
 * one) lists only the cards the file reveals, with no counts, because one copy can appear as
 * two entities to a viewer. Nothing is subtracted from it: it is shown as what was seen.
 *
 * The order of the remaining cards is known in one case only: a `full` file gives the
 * starting order, and that order holds until something a board cannot show happens to the
 * deck (a shuffle, a search, a look). Only blocks say whether that happened, so a file with no
 * blocks never gets an order.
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

    /** The next cards, top first, when their order is known; else why it is not. */
    next?: string[];
    orderUnknown?: 'not-full' | 'no-blocks' | 'changed';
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

/** Block kinds that do something to their own seat's deck order that no board shows. */
const REORDERS_OWN = new Set(['shuffle', 'mulligan']);

/**
 * Block kinds that may have touched either deck: a search or a look names the seat that
 * looked, not the deck looked at, and by the step's end the cards are back in it. Either
 * deck's order is taken as unknown from then on, which can only hide an order, never show a wrong one.
 */
const REORDERS_ANY = new Set(['search', 'look']);

/**
 * The frame at which a seat's starting deck order stops being known, or undefined while it
 * holds through the whole file. Step 0's group is the opening (the setup shuffle the order was
 * taken after, and the opening draw); from then on a shuffle or a mulligan of that seat ends
 * it, and so does any search or look, and a card going into the deck.
 */
export function orderLostAt(timeline: StepTimeline, seat: Seat): number | undefined {
    let deck: number | undefined;
    for (let i = 0; i < timeline.length; i++) {
        const now = timeline.at(i).board.entities[`p${seat}`]?.a.deckCount;
        const count = typeof now === 'number' ? now : undefined;
        if (deck !== undefined && count !== undefined && count > deck) return i;
        deck = count ?? deck;
        if (i === 0) continue;
        const touched = timeline.blocksOf(i).some((b: BlockRecord) =>
            REORDERS_ANY.has(b.kind) || (REORDERS_OWN.has(b.kind) && b.p === seat && !(b.kind === 'mulligan' && b.amount === 0)));
        if (touched) return i;
    }
    return undefined;
}

/** A seat's deck on one board. `orderLost` is `orderLostAt` for the seat, computed once per file. */
export function seatDeck(file: SwuPgnFile, timeline: StepTimeline, index: number, seat: Seat, orderLost: number | undefined): SeatDeck {
    const sb: StepBoard = timeline.at(index);
    const line = lineOf(file, seat);
    const n = sb.board.entities[`p${seat}`]?.a.deckCount;
    const deckCount = typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : undefined;
    const out: SeatDeck = { seat, complete: line?.complete === true, deckCount };
    if (!line) return out;

    if (line.complete !== true) {
        out.seen = (Array.isArray(line.main) ? line.main : []).map((e) => (Array.isArray(e) ? e[0] : undefined)).filter((id): id is string => typeof id === 'string');
        out.orderUnknown = 'not-full';
        return out;
    }

    const left = new Map<string, number>();
    for (const { cardId, count } of counted(line.main)) left.set(cardId, (left.get(cardId) ?? 0) + count);
    // Every card of the seat's deck that is on the board is out of the deck, whoever holds it now.
    // A deck card that is only being looked at (zone `deck`) is still in it.
    for (const e of Object.values(sb.board.entities)) {
        if (!isSeat(e.owner) || e.owner !== seat || typeof e.card !== 'string' || e.zone === 'deck' || isToken(e.card)) continue;
        const have = left.get(e.card);
        if (have !== undefined && have > 0) left.set(e.card, have - 1);
    }
    out.remaining = [...left].filter(([, count]) => count > 0).map(([cardId, count]) => ({ cardId, count }));
    if (deckCount !== undefined) out.drift = out.remaining.reduce((sum, r) => sum + r.count, 0) - deckCount;
    const side = counted(line.sideboard);
    if (side.length) out.sideboard = side;

    const order = Array.isArray(line.order) ? line.order.filter((id): id is string => typeof id === 'string') : undefined;
    if (!order?.length) {
        out.orderUnknown = 'not-full';
    } else if (!timeline.hasBlocks) {
        out.orderUnknown = 'no-blocks';
    } else if ((orderLost !== undefined && index >= orderLost) || deckCount === undefined || deckCount > order.length) {
        out.orderUnknown = 'changed';
    } else {
        // Only draws from the top so far: what is left is the tail of the starting order.
        out.next = order.slice(order.length - deckCount);
    }
    return out;
}
