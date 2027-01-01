import { describe, expect, it } from 'vitest';
import { SwuGameFormat } from '@/app/_constants/constants';
import { savedDecksForFormat } from '@/app/_utils/deckFormatUtils';
import { getReadableDeckErrors } from '@/app/_validators/DeckValidation/getReadableDeckErrors';
import { DeckValidationFailureReason } from '@/app/_validators/DeckValidation/DeckValidationTypes';
import { StoredDeck } from '@/app/_components/_sharedcomponents/Cards/CardTypes';

const deck = (deckID: string, secondLeader?: string): StoredDeck => ({
    deckID,
    leader: { id: 'SOR_005' },
    ...(secondLeader ? { secondLeader: { id: secondLeader } } : {}),
    base: { id: 'SOR_022' },
    name: deckID,
    favourite: false,
    deckLink: '',
    deckLinkID: deckID,
    source: 'SWUDB' as StoredDeck['source'],
});

describe('the saved decks a picker offers', () => {
    const premier = deck('premier');
    const twinSuns = deck('twinSuns', 'SOR_010');

    it('offers only decks with one leader for Premier, and falls back from a Twin Suns choice', () => {
        expect(savedDecksForFormat([twinSuns, premier], 'twinSuns', SwuGameFormat.Premier))
            .toEqual({ decks: [premier], selectedDeckId: 'premier' });
    });

    it('offers only decks with two leaders for 1v1 Twin Suns, keeping a choice that fits', () => {
        expect(savedDecksForFormat([premier, twinSuns], 'twinSuns', SwuGameFormat.FauxSuns))
            .toEqual({ decks: [twinSuns], selectedDeckId: 'twinSuns' });
    });

    it('selects nothing when no deck fits', () => {
        expect(savedDecksForFormat([premier], 'premier', SwuGameFormat.FauxSuns))
            .toEqual({ decks: [], selectedDeckId: '' });
    });
});

describe('the error for a deck of the wrong format', () => {
    it('sends a Twin Suns deck to a 1v1 Twin Suns lobby', () => {
        expect(getReadableDeckErrors({ [DeckValidationFailureReason.TooManyLeaders]: true }, SwuGameFormat.Premier)).toEqual([
            'This deck has two leaders, so it is a Twin Suns deck. Use it in a 1v1 Twin Suns lobby, or choose a deck with one leader for Premier.',
        ]);
    });

    it('asks for a Twin Suns deck in a 1v1 Twin Suns lobby, without the errors that follow from it', () => {
        const failures = {
            [DeckValidationFailureReason.MissingSecondLeader]: true,
            [DeckValidationFailureReason.MinDecklistSizeNotMet]: { minDecklistSize: 80, actualDecklistSize: 50 },
        };
        expect(getReadableDeckErrors(failures, SwuGameFormat.FauxSuns)).toEqual([
            'We couldn\'t find two leaders in this deck. 1v1 Twin Suns needs a deck with two leaders. If your deck has two, its deckbuilder may be exporting them in a format we don\'t support yet.',
        ]);
    });
});
