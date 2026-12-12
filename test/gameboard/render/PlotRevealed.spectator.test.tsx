import React from 'react';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Resources from '@/app/_components/Gameboard/_subcomponents/PlayerTray/Resources';
import { loadRenderCapture, renderGameState } from '../../helpers/gameState';
import { deployingPlayer, plotBadge } from '../../helpers/plotReveal';

// The board: player1, deploying a leader, has revealed two cards with Plot in their resources, passed on the first of
// them (Tala Durith) and has yet to decide on the other (Sneaking Suspicion).
describe('Cards revealed to be played using Plot, for a spectator', () => {
    const state = loadRenderCapture('plot-revealed', 'spectator');

    it('marks the deploying player\'s resource count as the players see it', () => {
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, 'spectator');

        expect(screen.getByRole('status', { name: '1 card revealed to play using Plot, 1 passed on' })).toBe(plotBadge());
    });
});
