import type { BlockRecord, Entity, Seat, SwuPgnFile } from '@swupgn/format';
import { byPlace, seatOf } from './swupgnBoardAdapter';
import { changeLines, diffBoards, type BoardChange, type WordContext } from './swupgnChanges';
import { displayText, shorten } from './displayText';
import { howWords } from './swupgnBlockWords';
import { cardNames, entityName } from './swupgnNames';
import type { StepTimeline } from './swupgnTimeline';
import { isInPlayZone } from './swupgnZones';

/**
 * What the review tabs read out of a file: resource choices, recorded choices, key moments, a
 * resourcing report and a digest per round.
 *
 * Two kinds of number, kept apart:
 *  - Board facts: how many resources a seat has, how many are exhausted when the action phase
 *    ends, which card is in the resource row now and was in the hand before. Any file has
 *    these.
 *  - Counts of things done: cards played, drawn, discarded, resources paid. These are counted
 *    from blocks and from nothing else (SPEC §13.1): a played event that moves to the discard
 *    pile is not a discard, and a move into a zone does not say why it happened. A file with no
 *    blocks has none of these counts, and the report says "not recorded", never zero.
 */
const SEATS: readonly Seat[] = [1, 2];
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Every step's changes, once per timeline. */
const changesCache = new WeakMap<StepTimeline, BoardChange[][]>();
export function allChanges(timeline: StepTimeline): BoardChange[][] {
    const cached = changesCache.get(timeline);
    if (cached) return cached;
    const out: BoardChange[][] = [];
    for (let i = 0; i < timeline.length; i++) out.push(diffBoards(i > 0 ? timeline.at(i - 1) : undefined, timeline.at(i)));
    changesCache.set(timeline, out);
    return out;
}

// ---- Resource choices ----------------------------------------------------------------------

/** A card that went from a hand into the resource row, with the hand it was in. */
export interface ResourceChoice {
    index: number;
    seat: Seat;
    round: number | undefined;

    /** The card, as an entity key on the board at `index`. */
    key: string;

    /** The hand it left, as entity keys on the board at `index - 1`, the card itself included, in the order the file gives the hand. */
    handBefore: string[];
}

/**
 * The cards each seat put into its resource row from a hand this file shows, each with the
 * hand it was chosen from. Read off two boards: the card is in the hand on one and in the row
 * on the next. The other seat's choices in a perspective file are not here: that file shows a
 * face-down card arriving, not which card or what it was chosen over.
 */
export function resourceChoices(timeline: StepTimeline): ResourceChoice[] {
    const out: ResourceChoice[] = [];
    allChanges(timeline).forEach((changes, index) => {
        for (const c of changes) {
            if (c.kind !== 'move' || c.from !== 'hand' || c.to !== 'resource' || !c.seat) continue;
            const before = timeline.at(index - 1);
            const hand = byPlace(before.board.entities, Object.keys(before.board.entities)
                .filter((k) => before.board.entities[k].zone === 'hand' && seatOf(before.board.entities[k]) === c.fromSeat));
            out.push({ index, seat: c.seat, round: timeline.steps[index].round, key: c.key, handBefore: hand });
        }
    });
    return out;
}

// ---- Recorded choices (blocks only) --------------------------------------------------------

export interface RecordedChoice {
    index: number;
    seat: Seat | undefined;
    kind: 'choice' | 'search' | 'mulligan';
    text: string;
}

/**
 * The choices a file's blocks record: a `choice` (a mode, a yes or no, a number, an order), a
 * `search` (what was looked at and what was taken) and a `mulligan` decision. A `choice` says
 * what was chosen: its `text` is the option, in the words both seats were shown ([W-54]), and
 * its `targets` the cards. For a choice among cards `options` says what it was between; the
 * options not chosen of a mode and the wording of the question are in no file (SPEC §23).
 *
 * A file with no blocks records none, and nothing on a board says a choice was made. `null`
 * then, which is "not recorded", not "no choices".
 */
export function recordedChoices(file: SwuPgnFile, timeline: StepTimeline, seatName: (seat: Seat) => string): RecordedChoice[] | null {
    if (!timeline.hasBlocks) return null;
    const names = cardNames(file);
    const out: RecordedChoice[] = [];
    for (let index = 0; index < timeline.length; index++) {
        const blocks = timeline.blocksOf(index).filter((b) => b.kind === 'choice' || b.kind === 'search' || b.kind === 'mulligan');
        if (!blocks.length) continue;
        // A block names entities that exist when it is written ([W-37]); by the step's end some
        // are gone again (a searched card back in the deck was created and removed inside the
        // step). The boards on either side name the ones that stayed; for the rest, the identity
        // is the `card` of the entity's own `create` or `reveal` in this step group.
        const before = index > 0 ? timeline.at(index - 1).board.entities : {};
        const after = timeline.at(index).board.entities;
        const inGroup = new Map<string, string>();
        for (const r of timeline.group(index)) {
            if ((r.t === 'create' || r.t === 'reveal') && typeof r.card === 'string') inGroup.set(String(r.e), r.card);
        }
        const ref = (id: unknown): string => {
            if (id === 'p1' || id === 'p2') return seatName(id === 'p1' ? 1 : 2);
            const key = String(id);
            const e: Entity | undefined = Object.prototype.hasOwnProperty.call(after, key) ? after[key] : Object.prototype.hasOwnProperty.call(before, key) ? before[key] : undefined;
            const card = inGroup.get(key);
            return entityName(e ?? (card !== undefined ? { card, a: {} } : undefined), names);
        };
        const list = (ids: unknown[] | undefined): string => (ids?.length ? ids.slice(0, 20).map(ref).join(', ') : '');
        for (const b of blocks) out.push({ index, seat: b.p === 1 || b.p === 2 ? b.p : undefined, kind: b.kind as RecordedChoice['kind'], text: choiceText(b, list, ref, seatName) });
    }
    return out;
}

function choiceText(b: BlockRecord, list: (ids: unknown[] | undefined) => string, ref: (id: unknown) => string, seatName: (seat: Seat) => string): string {
    const who = b.p === 1 || b.p === 2 ? seatName(b.p) : 'A player';
    const src = b.src !== undefined ? ` (${ref(b.src)})` : '';
    if (b.kind === 'mulligan') return b.amount ? `${who} takes a mulligan` : `${who} keeps their hand`;
    if (b.kind === 'search') {
        const seen = list(b.options);
        const took = list(b.targets);
        return `${who} searches${src}: ${seen ? `sees ${seen}` : `looks at ${b.amount ?? 'some'} cards`}; ${took ? `takes ${took}` : 'takes nothing this file shows'}`;
    }
    // The option's words are free text off the file: shown made safe, never interpreted.
    const option = typeof b.text === 'string' && b.text.trim() ? `“${shorten(displayText(b.text.replace(/[\r\n]+/g, ' ')))}”` : '';
    const chose = [option, list(b.targets)].filter(Boolean).join(', ') || (typeof b.amount === 'number' ? String(b.amount) : '');
    const from = list(b.options);
    return `${who} chooses${src}${chose ? `: ${chose}` : ''}${from ? ` (from ${from})` : ''}`;
}

// ---- Key moments ---------------------------------------------------------------------------

export interface KeyMoment {
    index: number;
    round: number | undefined;
    kind: 'damage' | 'leftPlay' | 'deploy' | 'initiative' | 'result';
    text: string;
}

/**
 * The swingy moments, read off the boards so every file has them: a hit of `bigDamage` or more,
 * a card that left play for a discard pile, a leader deployed, the initiative taken, the game's
 * result. Each is a fact two boards show and is worded as one. Which zones are in play is the
 * zone registry's flag (SPEC §22.2).
 *
 * When the step's blocks say how it happened, that is added and nothing else is: a `defeat`
 * block's `how` for the card it names (damage, the uniqueness rule, an effect, a cost), and a
 * `gameEnd` block's `how` for the result.
 */
export function keyMoments(file: SwuPgnFile, timeline: StepTimeline, seatName: (seat: Seat) => string, bigDamage = 4): KeyMoment[] {
    const ctx: WordContext = { names: cardNames(file), seatName };
    const out: KeyMoment[] = [];
    allChanges(timeline).forEach((changes, index) => {
        if (index === 0) return;
        const prev = timeline.at(index - 1);
        const next = timeline.at(index);
        const say = (c: BoardChange): string => changeLines([c], prev, next, ctx)[0]?.text ?? '';
        const round = timeline.steps[index].round;
        const blocks = timeline.hasBlocks ? timeline.blocksOf(index) : [];
        const why = (kind: string, names?: string): string => {
            const b = blocks.find((x) => x.kind === kind && typeof x.how === 'string' && (names === undefined || (x.targets ?? []).some((t) => String(t) === names)));
            const how = b ? howWords(kind, b.how) : undefined;
            return how ? ` (${how})` : '';
        };
        for (const c of changes) {
            if (c.kind === 'damage' && c.delta >= bigDamage) out.push({ index, round, kind: 'damage', text: say(c) });
            else if (c.kind === 'move' && isInPlayZone(c.from) && c.to === 'discard' && prev.board.entities[c.key]?.parent === undefined) out.push({ index, round, kind: 'leftPlay', text: `${say(c)}${why('defeat', c.key)}` });
            else if (c.kind === 'deploy' && c.deployed) out.push({ index, round, kind: 'deploy', text: say(c) });
            else if (c.kind === 'initiativeTaken' && c.now) out.push({ index, round, kind: 'initiative', text: say(c) });
            else if (c.kind === 'result') out.push({ index, round, kind: 'result', text: `${say(c)}${why('gameEnd')}` });
        }
    });
    return out;
}

// ---- Resourcing report ---------------------------------------------------------------------

export interface RoundResourcing {
    seat: Seat;
    round: number;

    /** The first step of the round's action phase, to seek to. */
    index: number;

    /** Resources in the seat's row when the round's action phase ends (the board). */
    pool: number | null;

    /** Of those, how many are exhausted then, and how many are still ready: resources left unspent. */
    exhausted: number | null;
    unspent: number | null;

    /** From blocks only; `null` when the file has none. */
    played: number | null;
    paid: number | null;
    drawn: number | null;
    resourced: number | null;
    discarded: number | null;
}

export interface ResourcingReport {
    rounds: number[];
    byRound: RoundResourcing[];

    /** Whether the played/paid/drawn/resourced/discarded counts exist: the file has blocks. */
    hasCounts: boolean;
}

/** Sum of a block's `amount` when its contract defines one, else one per block. */
const amountOf = (b: BlockRecord): number => (typeof b.amount === 'number' && b.amount >= 0 ? b.amount : 0);

export function resourcingReport(timeline: StepTimeline): ResourcingReport {
    const hasCounts = timeline.hasBlocks;
    const cells = new Map<string, RoundResourcing>();
    const rounds: number[] = [];
    const cell = (seat: Seat, round: number, index: number): RoundResourcing => {
        const key = `${round}:${seat}`;
        let c = cells.get(key);
        if (!c) {
            c = {
                seat, round, index, pool: null, exhausted: null, unspent: null,
                played: hasCounts ? 0 : null, paid: hasCounts ? 0 : null, drawn: hasCounts ? 0 : null, resourced: hasCounts ? 0 : null, discarded: hasCounts ? 0 : null,
            };
            cells.set(key, c);
            if (!rounds.includes(round)) rounds.push(round);
        }
        return c;
    };
    for (let index = 0; index < timeline.length; index++) {
        const step = timeline.steps[index];
        if (step.round === undefined || step.phase === 'setup') continue;
        for (const seat of SEATS) cell(seat, step.round, index);
        // The board at the last step of the action phase is the round's spending, as it stood.
        if (step.phase === 'action') {
            const entities = timeline.at(index).board.entities;
            for (const seat of SEATS) {
                const row = Object.values(entities).filter((e) => e.zone === 'resource' && seatOf(e) === seat);
                const c = cell(seat, step.round, index);
                c.pool = row.length;
                c.exhausted = row.filter((e) => e.a.exhausted === true).length;
                c.unspent = c.pool - c.exhausted;
            }
        }
        if (!hasCounts) continue;
        for (const b of timeline.blocksOf(index)) {
            if (b.p !== 1 && b.p !== 2) continue;
            const c = cell(b.p, step.round, index);
            if (b.kind === 'play') {
                c.played = (c.played ?? 0) + 1;
                c.paid = (c.paid ?? 0) + (num(b.amount) ?? 0);
            } else if (b.kind === 'draw') c.drawn = (c.drawn ?? 0) + amountOf(b);
            else if (b.kind === 'resource') c.resourced = (c.resourced ?? 0) + amountOf(b);
            else if (b.kind === 'discard') c.discarded = (c.discarded ?? 0) + amountOf(b);
        }
    }
    return { rounds, byRound: [...cells.values()], hasCounts };
}

// ---- The way things happened (blocks only) --------------------------------------------------

/** How often the file's blocks say something happened one way: one row per seat, kind and `how`. */
export interface HowCount {
    seat: Seat | undefined;
    kind: string;
    how: string;

    /** The row in words: "Plays with Smuggle", "Damage: combat damage". */
    text: string;

    /** Blocks, each one occurrence by its kind's meaning (SPEC §13.2). */
    count: number;
}

const HOW_KIND: Readonly<Record<string, string>> = {
    play: 'Cards played', damage: 'Damage dealt', discard: 'Discards', return: 'Returns to hand', defeat: 'Defeats', gameEnd: 'The game ended', deck: 'Cards put on a deck',
};

/**
 * Every `how` the blocks carry, counted (SPEC §13.1, §22.4): plays with Smuggle, with Plot or as
 * a pilot, combat, excess and indirect damage, random discards and returns, defeats by cause.
 * The seat is the block's `p`. A kind or a value this viewer does not know is counted like any
 * other and shown as the file writes it. Empty for a file whose blocks carry none, and for a
 * file with no blocks.
 */
export function howCounts(timeline: StepTimeline): HowCount[] {
    const rows = new Map<string, HowCount>();
    for (let index = 0; index < timeline.length && timeline.hasBlocks; index++) {
        for (const b of timeline.blocksOf(index)) {
            if (typeof b.how !== 'string' || !b.how.trim() || typeof b.kind !== 'string') continue;
            const seat = b.p === 1 || b.p === 2 ? b.p : undefined;
            const key = `${seat ?? 0}\n${b.kind}\n${b.how}`;
            const label = Object.prototype.hasOwnProperty.call(HOW_KIND, b.kind) ? HOW_KIND[b.kind] : shorten(displayText(b.kind));
            const row = rows.get(key) ?? { seat, kind: b.kind, how: b.how, text: `${label}: ${howWords(b.kind, b.how)}`, count: 0 };
            row.count++;
            rows.set(key, row);
        }
    }
    return [...rows.values()];
}

/** How many tokens a seat created and how often it took a counter, as the file's blocks record it. */
export interface MadeCount {
    seat: Seat;
    kind: 'token' | 'plan' | 'blast';
    text: string;
    count: number;
}

const MADE: Readonly<Record<MadeCount['kind'], string>> = { token: 'Tokens created', plan: 'The plan counter taken', blast: 'The blast counter taken' };

/**
 * Tokens created (`token` blocks: the block's `amount`, which its contract requires, SPEC §22.4)
 * and counters taken (`plan` and `blast` blocks, one each), by the block's seat. Counted from
 * blocks only: a token that is on a board says nothing of who made it or when, and a Credit or
 * the Force gained is no token block. Empty for a file with no blocks.
 */
export function madeCounts(timeline: StepTimeline): MadeCount[] {
    const rows = new Map<string, MadeCount>();
    for (let index = 0; index < timeline.length && timeline.hasBlocks; index++) {
        for (const b of timeline.blocksOf(index)) {
            if ((b.kind !== 'token' && b.kind !== 'plan' && b.kind !== 'blast') || (b.p !== 1 && b.p !== 2)) continue;
            const key = `${b.p}:${b.kind}`;
            const row = rows.get(key) ?? { seat: b.p, kind: b.kind, text: MADE[b.kind], count: 0 };
            row.count += b.kind === 'token' ? (num(b.amount) ?? b.targets?.length ?? 1) : 1;
            rows.set(key, row);
        }
    }
    return [...rows.values()].sort((x, y) => x.seat - y.seat || x.kind.localeCompare(y.kind));
}

// ---- Round digests -------------------------------------------------------------------------

export interface RoundDigest {
    round: number;
    index: number;
    perSeat: Partial<Record<Seat, RoundResourcing>>;
    moments: KeyMoment[];
}

/** One entry per round: each seat's resourcing row and the key moments that fell in it. */
export function roundDigests(file: SwuPgnFile, timeline: StepTimeline, seatName: (seat: Seat) => string): RoundDigest[] {
    const report = resourcingReport(timeline);
    const moments = keyMoments(file, timeline, seatName);
    return report.rounds.map((round) => {
        const rows = report.byRound.filter((r) => r.round === round);
        const perSeat: Partial<Record<Seat, RoundResourcing>> = {};
        for (const r of rows) perSeat[r.seat] = r;
        return { round, index: Math.min(...rows.map((r) => r.index)), perSeat, moments: moments.filter((m) => m.round === round) };
    });
}
