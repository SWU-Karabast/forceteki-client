import React from 'react';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EndGameTab from '@/app/_components/_sharedcomponents/Preferences/PreferencesSubElementVariants/EndGameTab';
import { GamesToWinMode, MatchmakingType, SwuGameFormat } from '@/app/_constants/constants';
import { ServerSettingsProvider } from '@/app/_contexts/ServerSettings.context';
import { loadRenderCapture, renderGameState } from '../helpers/gameState';

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: () => {} }),
}));

/** The end-game menu as player1 sees it after a best-of-one game in a private lobby of this format. */
const renderEndGameMenu = (gameFormat: SwuGameFormat) => renderGameState(
    <ServerSettingsProvider><EndGameTab /></ServerSettingsProvider>,
    loadRenderCapture('board', 'player1'),
    'player1',
    { lobbyState: {
        gameType: MatchmakingType.PrivateLobby,
        gameFormat,
        users: [],
        winHistory: { gamesToWinMode: GamesToWinMode.BestOfOne },
    } }
);

const convertButton = () => screen.queryByRole('button', { name: 'Convert to Best of 3' });

describe('The end-game menu', () => {
    // the menu's server settings check never answers, so the menu is not in maintenance
    beforeEach(() => vi.stubGlobal('fetch', () => new Promise(() => {})));
    afterEach(() => vi.unstubAllGlobals());

    it('offers to convert a Premier game to a best of 3', () => {
        renderEndGameMenu(SwuGameFormat.Premier);

        expect(convertButton()).toBeTruthy();
    });

    it('offers a 1v1 Twin Suns game a rematch, but not a best of 3, which the format is not played as', () => {
        renderEndGameMenu(SwuGameFormat.FauxSuns);

        expect(screen.getByRole('button', { name: 'Reset Game/Quick Rematch' })).toBeTruthy();
        expect(convertButton()).toBeNull();
    });
});
