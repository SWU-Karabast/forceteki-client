import React from 'react';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EndGameOptions from '@/app/_components/_sharedcomponents/Preferences/_subComponents/EndGameOptions';
import { MatchmakingType, SwuGameFormat } from '@/app/_constants/constants';
import { loadRenderCapture, renderGameState } from '../helpers/gameState';

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: () => {} }),
}));

vi.mock('@/app/_contexts/ServerSettings.context', () => ({
    useServerSettings: () => ({
        gamesEnabled: true,
        maintenanceMessage: '',
        hasLoaded: true,
        ifGamesEnabled: (action: () => void) => action,
    }),
}));

/**
 * The end-of-game options of a finished best of one in a lobby of `gameType`, as player1 sees them, with each player
 * logged in or anonymous as given.
 */
const renderEndOfBestOfOne = (gameType: MatchmakingType, { player1LoggedIn, player2LoggedIn }: { player1LoggedIn: boolean; player2LoggedIn: boolean }) => {
    const board = loadRenderCapture('board', 'player1');
    const [player1Id, player2Id] = Object.keys(board.players);
    const lobbyState = {
        gameType,
        gameFormat: SwuGameFormat.Premier,
        users: [
            { id: player1Id, authenticated: player1LoggedIn },
            { id: player2Id, authenticated: player2LoggedIn },
        ],
    };
    return renderGameState(
        <EndGameOptions handleOpenBugReport={() => {}} handleOpenPersonReport={() => {}} gameType={gameType} />,
        board,
        'player1',
        { lobbyState }
    );
};

const convertButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Convert to Best of 3' });
const offeredDescription = 'Convert this match to a best of 3, counting this game as game 1.';
const loginNeededDescription = 'A player must be logged in to convert this match to a best of 3.';

describe('Convert to Best of 3', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it.each([MatchmakingType.PublicLobby, MatchmakingType.Quick])('is disabled in a %s game between two anonymous players, as the server refuses it', (gameType) => {
        renderEndOfBestOfOne(gameType, { player1LoggedIn: false, player2LoggedIn: false });

        expect(convertButton().disabled).toBe(true);
        expect(screen.getByText(loginNeededDescription)).toBeTruthy();
    });

    it.each([
        ['the player is', { player1LoggedIn: true, player2LoggedIn: false }],
        ['the opponent is', { player1LoggedIn: false, player2LoggedIn: true }],
    ])('is offered in a public game when %s logged in', (_, players) => {
        renderEndOfBestOfOne(MatchmakingType.PublicLobby, players);

        expect(convertButton().disabled).toBe(false);
        expect(screen.getByText(offeredDescription)).toBeTruthy();
    });

    it('is offered in a private lobby between two anonymous players', () => {
        renderEndOfBestOfOne(MatchmakingType.PrivateLobby, { player1LoggedIn: false, player2LoggedIn: false });

        expect(convertButton().disabled).toBe(false);
        expect(screen.getByText(offeredDescription)).toBeTruthy();
    });

    it('is offered to anonymous players by a development client, unless NEXT_PUBLIC_FORCE_BLOCK_BO3_ANON_LOCAL is set', () => {
        vi.stubEnv('NODE_ENV', 'development');
        const { unmount } = renderEndOfBestOfOne(MatchmakingType.PublicLobby, { player1LoggedIn: false, player2LoggedIn: false });
        expect(convertButton().disabled).toBe(false);
        unmount();

        vi.stubEnv('NEXT_PUBLIC_FORCE_BLOCK_BO3_ANON_LOCAL', 'true');
        renderEndOfBestOfOne(MatchmakingType.PublicLobby, { player1LoggedIn: false, player2LoggedIn: false });
        expect(convertButton().disabled).toBe(true);
    });
});
