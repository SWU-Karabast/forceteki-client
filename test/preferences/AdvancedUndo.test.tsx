import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CurrentGameTab from '@/app/_components/_sharedcomponents/Preferences/PreferencesSubElementVariants/CurrentGameTab';
import { MatchmakingType, QuickUndoAvailableState } from '@/app/_constants/constants';
import { loadRenderCapture, renderGameState } from '../helpers/gameState';

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: () => {} }),
}));

// Advanced Undo is offered in a private lobby's game with undo on. The client reads `users` without checking for it
const privateLobby = { gameType: MatchmakingType.PrivateLobby, users: [] };

/** The render capture's board as player1 sees it, with undo on and player1's `availableSnapshots` as given. */
const renderAdvancedUndo = (availableSnapshots: object) => {
    const board = loadRenderCapture('board', 'player1');
    const [player1Id] = Object.keys(board.players);
    const state = {
        ...board,
        undoEnabled: true,
        players: { ...board.players, [player1Id]: { ...board.players[player1Id], availableSnapshots } },
    };
    return renderGameState(<CurrentGameTab />, state, 'player1', { lobbyState: privateLobby });
};

const phaseButton = (name: 'Action Phase' | 'Regroup Phase') => screen.getByRole<HTMLButtonElement>('button', { name });

describe('Advanced Undo', () => {
    it('sends an undo to the start of a phase when it is free, and asks the opponent for one when it is a request', () => {
        const { sent } = renderAdvancedUndo({
            phaseSnapshotsAvailable: {
                action: QuickUndoAvailableState.FreeUndoAvailable,
                regroup: QuickUndoAvailableState.RequestUndoAvailable,
            },
        });

        expect(phaseButton('Action Phase').disabled).toBe(false);
        expect(screen.getByText('Revert to the start of the most recent action phase')).toBeTruthy();
        expect(phaseButton('Regroup Phase').disabled).toBe(false);
        expect(screen.getByText('Ask your opponent to revert to the start of the most recent regroup phase')).toBeTruthy();

        fireEvent.click(phaseButton('Regroup Phase'));
        expect(sent.mock.calls.map(([message]) => message)).toEqual([['rollbackToSnapshot', { type: 'phase', phaseName: 'regroup' }]]);
    });

    it.each([
        [QuickUndoAvailableState.NoSnapshotAvailable, 'Revert to the start of the most recent action phase'],
        [QuickUndoAvailableState.UndoRequestsBlocked, 'Your opponent has blocked your undo requests'],
        [QuickUndoAvailableState.WaitingForConfirmation, 'Waiting for an answer to an undo request'],
    ])('disables the button of an undo the server would refuse (%s), and only that one', (state, description) => {
        renderAdvancedUndo({
            phaseSnapshotsAvailable: { action: state, regroup: QuickUndoAvailableState.FreeUndoAvailable },
        });

        expect(phaseButton('Action Phase').disabled).toBe(true);
        expect(screen.getByText(description)).toBeTruthy();
        expect(phaseButton('Regroup Phase').disabled).toBe(false);
    });

    it('goes by the phase states over the snapshot counts, which a game that has ended leaves out', () => {
        renderAdvancedUndo({
            phaseSnapshotsAvailable: {
                action: QuickUndoAvailableState.NoSnapshotAvailable,
                regroup: QuickUndoAvailableState.NoSnapshotAvailable,
            },
        });

        expect(phaseButton('Action Phase').disabled).toBe(true);
        expect(phaseButton('Regroup Phase').disabled).toBe(true);
    });

    it('reads the snapshot counts of a server that sends no phase states, as before', () => {
        renderAdvancedUndo({ actionPhaseSnapshots: 0, regroupPhaseSnapshots: 2 });

        expect(phaseButton('Action Phase').disabled).toBe(true);
        expect(phaseButton('Regroup Phase').disabled).toBe(false);
    });
});
