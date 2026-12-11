import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Resources from '@/app/_components/Gameboard/_subcomponents/PlayerTray/Resources';
import PopupShell from '@/app/_components/_sharedcomponents/Popup/Popup';
import { PlotRevealStatus } from '@/app/_constants/constants';
import { loadRenderCapture, renderGameState } from '../../helpers/gameState';
import {
    deployingPlayer,
    markedResourceCount,
    passTime,
    PREVIEW_REST_MS,
    plotBadge,
    plotPreview,
    resourcesPopup,
    revealedCards,
} from '../../helpers/plotReveal';

// The board: player1, deploying a leader, has revealed two cards with Plot in their resources, passed on the first of
// them (Tala Durith) and has yet to decide on the other (Sneaking Suspicion). player2 sees those two face up, and the
// rest of player1's resources face down.
describe('Cards revealed to be played using Plot, for the opponent', () => {
    const state = loadRenderCapture('plot-revealed', 'player2');

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('marks the deploying player\'s resource count with how many of the cards can still be played', () => {
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, 'player2');

        // a card that is passed on is no longer counted, but stays revealed
        expect(screen.getByRole('status', { name: '1 card revealed to play using Plot, 1 passed on' })).toBe(plotBadge());
    });

    it('previews the revealed cards while the pointer rests on the count, the ones that can still be played first', () => {
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, 'player2');

        fireEvent.mouseEnter(markedResourceCount());
        passTime(PREVIEW_REST_MS - 1);
        expect(plotPreview(), 'before the pointer has rested on the count').toBeNull();

        passTime(1);
        // the passed card comes first in the resources; the preview puts it last, dimmed and labelled
        expect(revealedCards(plotPreview()!)).toEqual([
            ['Sneaking Suspicion', PlotRevealStatus.Pending],
            ['Tala Durith', PlotRevealStatus.Passed],
        ]);
        expect(within(plotPreview()!).getAllByText('Passed').length).toBe(1);

        fireEvent.mouseLeave(markedResourceCount());
        passTime(1000);
        expect(plotPreview(), 'once the pointer has left the count').toBeNull();
    });

    it('does not preview anything when the pointer only passes over the count', () => {
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, 'player2');

        fireEvent.mouseEnter(markedResourceCount());
        passTime(PREVIEW_REST_MS - 1);
        fireEvent.mouseLeave(markedResourceCount());
        passTime(1000);
        expect(plotPreview()).toBeNull();
    });

    it('marks the revealed cards among the face-down ones in the deploying player\'s resources', () => {
        renderGameState(
            <>
                <Resources trayPlayer={deployingPlayer(state)} />
                <PopupShell />
            </>,
            state,
            'player2'
        );

        fireEvent.click(markedResourceCount());
        const popup = resourcesPopup('Your Opponent\'s Resources');

        expect(revealedCards(popup).map(([, status]) => status)).toEqual([PlotRevealStatus.Passed, PlotRevealStatus.Pending]);
        expect(within(popup).getAllByText('Passed').length).toBe(1);
        expect(within(popup).getByText(/highlighted cards are revealed to be played using/)).not.toBeNull();
        expect(within(popup).getByText(/dimmed ones were passed on/)).not.toBeNull();
    });
});
