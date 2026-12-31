import React from 'react';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Bo3ScoreCard from '@/app/_components/Lobby/_subcomponents/Bo3ScoreCard/Bo3ScoreCard';
import { GamesToWinMode } from '@/app/_constants/constants';
import { DeckValidationFailureReason, IDeckValidationFailures } from '@/app/_validators/DeckValidation/DeckValidationTypes';
import { sideboardingErrorText } from '@/app/_validators/DeckValidation/sideboardingErrors';
import { loadRenderCapture, renderGameState } from '../helpers/gameState';

/** The lobby card between a best-of-three set's first and second games, as player1 sees it with these errors in their deck. */
const renderBetweenGames = (deckErrors: IDeckValidationFailures) => {
    const board = loadRenderCapture('board', 'player1');
    const [player1Id, player2Id] = Object.keys(board.players);
    const lobbyState = {
        users: [
            { id: player1Id, username: 'Player 1', ready: false, deck: { name: 'Player 1 deck' }, deckErrors },
            { id: player2Id, username: 'Player 2', ready: false },
        ],
        winHistory: {
            gamesToWinMode: GamesToWinMode.BestOfThree,
            currentGameNumber: 2,
            winsPerPlayer: { [player1Id]: 0, [player2Id]: 1 },
            playerNames: { [player1Id]: 'Player 1', [player2Id]: 'Player 2' },
        },
    };
    return renderGameState(<Bo3ScoreCard owner={true} readyStatus={false} />, board, 'player1', { lobbyState });
};

const readyButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Mark as ready' });

describe('Readying between the games of a best of 3', () => {
    it.each([
        ['main deck too small', { [DeckValidationFailureReason.MinMainboardSizeNotMet]: { minBoardedSize: 50, actualBoardedSize: 49 } }],
        ['sideboard too large', { [DeckValidationFailureReason.MaxSideboardSizeExceeded]: { maxSideboardSize: 10, actualSideboardSize: 11 } }],
    ])('is not offered while sideboarding has left the %s, as the server refuses it, and says why', (_, deckErrors) => {
        renderBetweenGames(deckErrors);

        expect(readyButton().disabled).toBe(true);
        expect(screen.getByText(sideboardingErrorText)).toBeTruthy();
    });

    it('is offered with a deck that can start the next game', () => {
        renderBetweenGames({});

        expect(readyButton().disabled).toBe(false);
        expect(screen.queryByText(sideboardingErrorText)).toBeNull();
    });
});
