import type { CardLine, Entity, SwuPgnFile } from '@swupgn/format';
import { displayText, shorten } from './displayText';

/** Display names for card ids, from a file's own `CARDS` section (SPEC §12.2). */
export interface CardNames {

    /** The name to show for a card id; the id itself when the file lists none ([P-18]). */
    nameOf(cardId: string): string;

    /** The name of the card's other side, when its `CARDS` line gives one. */
    backNameOf(cardId: string): string | undefined;
}

/** What the viewer calls an entity whose identity the file does not hold (SPEC §15). */
export const UNKNOWN_CARD = 'a card';

/** A name off the file as the viewer shows it: one line, safe to display, cut when over-long (SPEC §20). */
const shown = (v: unknown): string | undefined => (typeof v === 'string' ? shorten(displayText(v.replace(/[\r\n]+/g, ' '))) : undefined);

const namesCache = new WeakMap<SwuPgnFile, CardNames>();

/**
 * The file's own card index. `CARDS` is optional: without it every card is shown by its id,
 * as [P-18] says, never by a guess. Built once per file.
 */
export function cardNames(file: SwuPgnFile): CardNames {
    const cached = namesCache.get(file);
    if (cached) return cached;
    const front = new Map<string, string>();
    const back = new Map<string, string>();
    for (const line of file.cards as readonly Partial<CardLine>[]) {
        if (!line || typeof line !== 'object' || typeof line.id !== 'string') continue;
        const name = shown(line.name);
        if (name !== undefined && !front.has(line.id)) front.set(line.id, name);
        const other = shown(line.backSideName);
        if (other !== undefined && !back.has(line.id)) back.set(line.id, other);
    }
    const names: CardNames = {
        nameOf: (cardId) => front.get(cardId) ?? shorten(displayText(String(cardId))),
        backNameOf: (cardId) => back.get(cardId),
    };
    namesCache.set(file, names);
    return names;
}

/**
 * The name of an entity as it reads on this board.
 *
 * - No identity in this file: "a card".
 * - Its `name` attribute, when the writer gives one: the registry says it holds the name to show
 *   when that differs from the `CARDS` name (a copy, a leader's other side).
 * - Otherwise the side that is up (SPEC §12.2): a leader whose `CARDS` line has a
 *   `backSideName` is named by it while it is deployed or off its starting side.
 */
export function entityName(e: Entity | undefined, names: CardNames): string {
    if (!e || typeof e.card !== 'string') return UNKNOWN_CARD;
    const stated = shown(e.a.name);
    if (stated) return stated;
    const flipped = e.a.kind === 'leader' && (e.a.deployed === true || e.a.onStartingSide === false);
    return (flipped ? names.backNameOf(e.card) : undefined) ?? names.nameOf(e.card);
}
