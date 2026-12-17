import { SwuGameFormat } from '@/app/_constants/constants';
import { StoredDeck } from '@/app/_components/_sharedcomponents/Cards/CardTypes';

/**
 * Whether a saved deck can be played in a format: a deck with two leaders only in 1v1 Twin Suns,
 * and a deck with one leader in every other format.
 */
export function isSavedDeckForFormat(deck: Pick<StoredDeck, 'secondLeader'>, format: SwuGameFormat): boolean {
    return !!deck.secondLeader === (format === SwuGameFormat.FauxSuns);
}

export interface ISavedDecksForFormat {
    decks: StoredDeck[];

    /** The deck to use: the one the player last chose if it can be played in the format, else the first that can. */
    selectedDeckId: string;
}

/**
 * The saved decks a deck picker offers for a format. The player's last choice is left as it is when it does not fit,
 * so switching back to a format it fits picks it again.
 */
export function savedDecksForFormat(savedDecks: StoredDeck[], chosenDeckId: string, format: SwuGameFormat): ISavedDecksForFormat {
    const decks = savedDecks.filter((deck) => isSavedDeckForFormat(deck, format));
    const selectedDeckId = decks.some((deck) => deck.deckID === chosenDeckId)
        ? chosenDeckId
        : decks[0]?.deckID ?? '';
    return { decks, selectedDeckId };
}

/** What a deck picker says when the player has no saved deck for the format. */
export function noSavedDecksMessage(format: SwuGameFormat): string {
    return format === SwuGameFormat.FauxSuns ? 'No saved 1v1 Twin Suns decks found' : 'No saved decks found';
}
