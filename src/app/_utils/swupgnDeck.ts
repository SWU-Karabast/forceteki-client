import type { BlockRecord, DeckLine, Seat, SwuPgnFile } from '@swupgn/format';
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
 *
 * What a file without `deckOrder` can still say is what its blocks say was put on an end of a
 * deck: a `deck` block names the cards put on the top or the bottom, in order, in every file
 * whose viewer saw them, and that stays known until a `shuffle` (SPEC §22.4, §23). That is
 * `knownTop` and `knownBottom`, built from blocks by `deckKnowledge` below.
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

    /**
     * Without `next`: the cards the file's blocks say sit on top of the deck, top card first, and
     * at its bottom, bottom card last. Absent when the blocks say nothing that still holds.
     */
    knownTop?: string[];
    knownBottom?: string[];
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
    if (order) {
        out.next = order;
    } else {
        out.orderUnknown = file.header.Visibility === 'full' ? 'not-recorded' : 'not-full';
        const ends = deckKnowledge(timeline)[index]?.[seat];
        if (ends?.top.length) out.knownTop = ends.top.slice(0, MAX_ORDER);
        if (ends?.bottom.length) out.knownBottom = ends.bottom.slice(0, MAX_ORDER);
    }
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

// ---- What the blocks say about the ends of a deck -------------------------------------------

/** The cards known to sit at the ends of one deck: `top` top card first, `bottom` bottom card last. */
export interface DeckEnds { top: string[]; bottom: string[] }

const knowledgeCache = new WeakMap<StepTimeline, Record<Seat, DeckEnds>[]>();
const isObject = (r: unknown): r is Record<string, unknown> => typeof r === 'object' && r !== null && !Array.isArray(r);
const amountOf = (b: BlockRecord): number | undefined => (typeof b.amount === 'number' && Number.isSafeInteger(b.amount) && b.amount >= 0 ? b.amount : undefined);

/**
 * At each step, for each seat's deck: the cards this file's blocks say are on top of it and at
 * its bottom. It is what the file's viewer knows of the deck, and in a `full` file what anyone
 * was shown: a card put back from a search by the seat that searched, a unit put on top of its
 * owner's deck in front of both seats.
 *
 * Built from blocks: a `deck` block (p = the deck's seat) adds its `targets` to the end its
 * `how` names, the last one outermost, and a `shuffle` of that deck ends everything known of
 * it. A `draw` by the seat takes its cards off the top.
 *
 * It never says more than the file does. What is known of a deck is dropped whenever something
 * else may have touched it:
 *  - a `search` or `look` block that names a card of that deck, or that lost a reference (the
 *    cards were lifted, and the file does not say from which deck);
 *  - a `deck` block whose cards the file does not all name: unknown cards now cover that end;
 *  - a drawn card that is not the card thought to be on top;
 *  - a step at which the deck's `deckCount` moved by anything other than what the step's `draw`,
 *    `deck` and `shuffle` blocks account for (a card discarded or played off the deck).
 * The last is the only use of the board here, and only to forget. A file with no blocks knows
 * nothing of a deck's ends (SPEC §23).
 */
export function deckKnowledge(timeline: StepTimeline): readonly Record<Seat, DeckEnds>[] {
    const cached = knowledgeCache.get(timeline);
    if (cached) return cached;
    const out: Record<Seat, DeckEnds>[] = [];
    const know: Record<Seat, DeckEnds> = { 1: { top: [], bottom: [] }, 2: { top: [], bottom: [] } };
    const forget = (seat: Seat): void => { know[seat] = { top: [], bottom: [] }; };
    // What the records say of each entity so far, to name a block's cards and tell a card
    // lifted out of a deck (zone `deck`) from one that came from elsewhere.
    const ents = new Map<string, { zone?: string; owner?: Seat; card?: string }>();
    const count: Record<Seat, number | undefined> = { 1: undefined, 2: undefined };
    const ent = (ref: unknown) => ents.get(String(ref));

    for (let index = 0; index < timeline.length && timeline.hasBlocks; index++) {
        const before = { ...count };
        // How this step's blocks say each `deckCount` moves, and whether they leave that open.
        const moved: Record<Seat, number> = { 1: 0, 2: 0 };
        const open: Record<Seat, boolean> = { 1: false, 2: false };
        for (const r of timeline.group(index)) {
            if (!isObject(r)) continue;
            if (r.t === 'create') {
                ents.set(String(r.e), { ...(typeof r.zone === 'string' ? { zone: r.zone } : {}), ...(isSeat(r.owner) ? { owner: r.owner } : {}), ...(typeof r.card === 'string' ? { card: r.card } : {}) });
            } else if (r.t === 'set') {
                const e = ent(r.e);
                if (e && typeof r.zone === 'string') e.zone = r.zone;
                const seat = r.e === 'p1' ? 1 : r.e === 'p2' ? 2 : undefined;
                if (seat && isObject(r.a) && 'deckCount' in r.a) count[seat] = typeof r.a.deckCount === 'number' ? r.a.deckCount : undefined;
            } else if (r.t === 'reveal') {
                const e = ent(r.e);
                if (e && typeof r.card === 'string') e.card = r.card;
            } else if (r.t === 'block') {
                const b = r as BlockRecord;
                const seat = isSeat(b.p) ? b.p : undefined;
                const n = amountOf(b);
                if (b.kind === 'shuffle' && seat) {
                    forget(seat);
                    if (n === undefined) open[seat] = true;
                    else moved[seat] += n;
                } else if (b.kind === 'search' || b.kind === 'look') {
                    // The cards looked at: a search's options, a look's targets.
                    const seen = (b.kind === 'search' ? b.options : b.targets) ?? [];
                    const all = [...seen, ...(b.targets ?? [])].map(ent);
                    if (n === undefined || seen.length < n || all.some((e) => !e)) {
                        forget(1);
                        forget(2);
                    } else {
                        for (const e of all) if (e?.zone === 'deck' && e.owner) forget(e.owner);
                    }
                } else if (b.kind === 'draw' && seat) {
                    if (n === undefined) open[seat] = true;
                    else moved[seat] -= n;
                    for (let i = 0; i < (n ?? know[seat].top.length); i++) {
                        const drawn = b.targets?.[i] === undefined ? undefined : ent(b.targets[i])?.card;
                        if (!know[seat].top.length) break;
                        if (drawn !== undefined && drawn !== know[seat].top[0]) {
                            forget(seat);
                            break;
                        }
                        know[seat].top.shift();
                    }
                } else if (b.kind === 'deck' && seat) {
                    const cards = (b.targets ?? []).map(ent);
                    const named = n !== undefined && cards.length === n && cards.every((e) => typeof e?.card === 'string');
                    if (named) moved[seat] += cards.filter((e) => e?.zone !== 'deck').length;
                    else open[seat] = true;
                    const ids = cards.map((e) => e?.card as string);
                    if (b.how === 'top' && named) for (const id of ids) know[seat].top.unshift(id);
                    else if (b.how === 'bottom' && named) know[seat].bottom.push(...ids);
                    else if (b.how === 'top') know[seat].top = [];
                    else if (b.how === 'bottom') know[seat].bottom = [];
                    else forget(seat);
                }
            }
        }
        for (const seat of [1, 2] as const) {
            const now = count[seat];
            const was = before[seat];
            if (now === undefined || open[seat] || (was !== undefined && now - was !== moved[seat]) || know[seat].top.length > now || know[seat].bottom.length > now) forget(seat);
        }
        out.push({ 1: { top: [...know[1].top], bottom: [...know[1].bottom] }, 2: { top: [...know[2].top], bottom: [...know[2].bottom] } });
    }
    knowledgeCache.set(timeline, out);
    return out;
}
