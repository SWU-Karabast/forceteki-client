import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Resources from '@/app/_components/Gameboard/_subcomponents/PlayerTray/Resources';
import { PlotRevealStatus } from '@/app/_constants/constants';
import { loadRenderCapture, renderGameState } from '../../helpers/gameState';
import {
    deployingPlayer,
    markedResourceCount,
    passTime,
    PREVIEW_REST_MS,
    plotBadge,
    plotPreview,
    revealedCards,
} from '../../helpers/plotReveal';

// The board: player1, deploying a leader, has revealed two cards with Plot in their resources, passed on the first of
// them (Tala Durith) and has yet to decide on the other (Sneaking Suspicion).
describe('Cards revealed to be played using Plot, for the player who revealed them', () => {
    const state = loadRenderCapture('plot-revealed', 'player1');

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('marks their own resource count as their opponent sees it', () => {
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, 'player1');

        expect(screen.getByRole('status', { name: '1 card revealed to play using Plot, 1 passed on' })).toBe(plotBadge());
    });

    it('previews the cards they revealed while the pointer rests on their count', () => {
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, 'player1');

        fireEvent.mouseEnter(markedResourceCount());
        passTime(PREVIEW_REST_MS);
        expect(revealedCards(plotPreview()!)).toEqual([
            ['Sneaking Suspicion', PlotRevealStatus.Pending],
            ['Tala Durith', PlotRevealStatus.Passed],
        ]);
    });
});
