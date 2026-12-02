import { applyRecord, emptyBoard, type BlockRecord, type Seat, type SwuPgnFile } from '@swupgn/format';
import { displayText, shorten } from './displayText';

/**
 * What a block says beyond the line the SDK's `render` writes for it.
 *
 * `render` words a block from its kind, its seat and its references (SPEC §15, informative).
 * Three fields it does not word, and a reader of the story wants all three (§13.1):
 *  - `text` on an `ability` or `trigger` block: the ability's name (Epic Action, When Played).
 *  - `how`: the way it happened, from the short list the kind's contract gives (§22.4).
 *  - `by`: the seat that chose, when it is not the seat that acted.
 * A `gameEnd` block's `p` is the winner, which `render` does not say either.
 *
 * `how` is an open vocabulary to a reader: a value this table does not hold is shown as the
 * file writes it, never dropped and never guessed at. Nothing here reads `ability`: it is an
 * opaque id, used only to tie a block to a limited use or an effect (swupgnEffects).
 */
const HOW_WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    damage: { combat: 'combat damage', excess: 'excess damage', indirect: 'indirect damage' },
    play: { smuggle: 'with Smuggle', plot: 'with Plot', piloting: 'as a pilot' },
    discard: { random: 'at random' },
    return: { random: 'at random' },
    defeat: { damage: 'by damage', unique: 'by the uniqueness rule', effect: 'by an effect', cost: 'to pay a cost' },
    gameEnd: { base: 'a base was defeated', concede: 'a player conceded', timeout: 'a player ran out of time' },
};

/** The kinds whose `render` line already says the `how`: a `deck` block's top or bottom. */
const HOW_IN_LINE: Readonly<Record<string, ReadonlySet<string>>> = { deck: new Set(['top', 'bottom']) };

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const isSeat = (v: unknown): v is Seat => v === 1 || v === 2;
const safe = (v: string): string => shorten(displayText(v.replace(/[\r\n]+/g, ' ')));

/** A block's `how` in words, or as the file writes it when this viewer does not know the value. Undefined when it has none. */
export function howWords(kind: unknown, how: unknown): string | undefined {
    if (typeof how !== 'string' || !how.trim()) return undefined;
    const known = typeof kind === 'string' && has(HOW_WORDS, kind) ? HOW_WORDS[kind] : undefined;
    return known && has(known, how) ? known[how] : safe(how);
}

/** The kinds whose `src` is absent when its card had left the board before the block was written (W-72). */
const SOURCE_MAY_HAVE_LEFT: ReadonlySet<string> = new Set(['trigger', 'heal', 'exhaust', 'ready', 'search', 'name']);

/** The kinds whose `src` is the card a block is about; for any other kind it is its one target. */
const SOURCE_IS_SRC: ReadonlySet<string> = new Set(['trigger', 'ability', 'play', 'deploy', 'heal', 'exhaust', 'ready', 'search', 'name']);

/**
 * The card behind each block that has no `src` because that card had left the board when the
 * block was written (W-72), by block id. The block's `parent` leads back to the block that last
 * named the card: a `trigger` or other ability block by its `src`, a `defeat` or a `deck` by
 * its one target, and a parent with no `src` of its own by its own parent. The name is the
 * card's when that block was written, as `render` names it. A block whose parent names no
 * card, or more than one, has none here: the card is not guessed.
 */
export function sourcesThatLeft(file: SwuPgnFile): Map<unknown, string> {
    const names = new Map<string, string>();
    for (const c of file.cards) if (c && typeof c.id === 'string' && typeof c.name === 'string') names.set(c.id, c.name);
    const board = emptyBoard();
    const nameOf = (ref: unknown): string | undefined => {
        if (typeof ref !== 'number' && typeof ref !== 'string') return undefined;
        const card = board.entities[String(ref)]?.card;
        return typeof card === 'string' ? (names.get(card) ?? card) : undefined;
    };
    // What each block was about, by id, named when it was written.
    const about = new Map<unknown, string | undefined>();
    const out = new Map<unknown, string>();
    for (const r of file.records) {
        try {
            applyRecord(board, r);
        } catch {
            // As in `render`: a record the applier rejects names nothing, and stops nothing.
        }
        if (!r || typeof r !== 'object' || r.t !== 'block') continue;
        const kind = typeof r.kind === 'string' ? r.kind : '';
        let card: string | undefined;
        if (r.src === undefined && SOURCE_MAY_HAVE_LEFT.has(kind)) {
            card = r.parent === undefined ? undefined : about.get(r.parent);
            if (card !== undefined) out.set(r.id, card);
        } else if (SOURCE_IS_SRC.has(kind)) {
            card = nameOf(r.src);
        } else if (Array.isArray(r.targets) && r.targets.length === 1) {
            card = nameOf(r.targets[0]);
        }
        about.set(r.id, card);
    }
    return out;
}

/**
 * The details of a block that its `render` line leaves out, in reading order: the card whose
 * ability it is when that card had left the board (`source`, from `sourcesThatLeft`), the
 * ability's name, the way it happened, the cards a `deck` block put there that it does not
 * name, who won (a `gameEnd`), who chose. Empty for most blocks.
 */
export function blockDetails(b: BlockRecord, seatName: (seat: Seat) => string, source?: string): string[] {
    const out: string[] = [];
    if (source !== undefined && b.src === undefined) out.push(`${b.kind === 'trigger' ? '' : 'by '}${safe(source)}, which had left the board`);
    // A choice's text and a name's are in the line already; any other kind's `text` is for a human and stays as the SDK treats it.
    if ((b.kind === 'ability' || b.kind === 'trigger') && typeof b.text === 'string' && b.text.trim()) out.push(safe(b.text));
    const inLine = typeof b.kind === 'string' && has(HOW_IN_LINE, b.kind) && typeof b.how === 'string' && HOW_IN_LINE[b.kind].has(b.how);
    const how = inLine ? undefined : howWords(b.kind, b.how);
    // A `deck` block names only the cards that are still entities (§22.4): its `amount` counts them all.
    const named = Array.isArray(b.targets) ? b.targets.length : 0;
    if (b.kind === 'deck' && named > 0 && typeof b.amount === 'number' && b.amount > named) out.push(`${b.amount} cards in all`);
    if (b.kind === 'gameEnd') {
        if (isSeat(b.p)) out.push(`${seatName(b.p)} wins`);
        if (how) out.push(how);
    } else if (how) {
        out.push(how);
    }
    if (isSeat(b.by) && b.by !== b.p) out.push(`${seatName(b.by)} chose`);
    return out;
}

/** A `render` line with a block's details added: "X is defeated by Y (by an effect; Player 2 chose)." */
export function withDetails(line: string, details: readonly string[]): string {
    if (!details.length) return line;
    const add = ` (${details.join('; ')})`;
    return line.endsWith('.') ? `${line.slice(0, -1)}${add}.` : `${line}${add}`;
}
