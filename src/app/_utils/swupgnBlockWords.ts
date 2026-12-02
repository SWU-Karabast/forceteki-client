import type { BlockRecord, Seat } from '@swupgn/format';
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

/**
 * The details of a block that its `render` line leaves out, in reading order: the ability's
 * name, the way it happened, who won (a `gameEnd`), who chose. Empty for most blocks.
 */
export function blockDetails(b: BlockRecord, seatName: (seat: Seat) => string): string[] {
    const out: string[] = [];
    // A choice's text and a name's are in the line already; any other kind's `text` is for a human and stays as the SDK treats it.
    if ((b.kind === 'ability' || b.kind === 'trigger') && typeof b.text === 'string' && b.text.trim()) out.push(safe(b.text));
    const inLine = typeof b.kind === 'string' && has(HOW_IN_LINE, b.kind) && typeof b.how === 'string' && HOW_IN_LINE[b.kind].has(b.how);
    const how = inLine ? undefined : howWords(b.kind, b.how);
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
