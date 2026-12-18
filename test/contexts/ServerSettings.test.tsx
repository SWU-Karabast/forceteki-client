import React, { StrictMode } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';
import {
    CHECK_TIMEOUT_MS,
    FRESH_FOR_MS,
    MAINTENANCE_POLL_INTERVAL_MS,
    ServerSettingsProvider,
    VISIBLE_POLL_INTERVAL_MS,
    useServerSettings,
    useServerSettingsActions,
} from '@/app/_contexts/ServerSettings.context';
import { ServerApiService } from '@/app/_services/ServerApiService';

const enabled = { gamesEnabled: true };
const disabled = { gamesEnabled: false, maintenanceMessage: 'Back soon' };

let visibility: DocumentVisibilityState = 'visible';

/** Hides or shows the tab, as the browser does when the player switches tabs or minimises the window. */
const setVisibility = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
};

/** A component that shows the settings, as the home page's play section does. */
const Reader = () => {
    const { gamesEnabled, hasLoaded, maintenanceMessage } = useServerSettings();
    return <p>{!hasLoaded ? 'loading' : gamesEnabled ? 'games enabled' : maintenanceMessage}</p>;
};

let actions: ReturnType<typeof useServerSettingsActions>;

/** A component that acts on the settings without showing them, as the game forms do. */
const Actor = () => {
    actions = useServerSettingsActions();
    return null;
};

/** Renders as Next.js does, in strict mode, where React runs each effect twice as the page opens. */
const renderPage = (children: React.ReactNode) =>
    render(<StrictMode><ServerSettingsProvider>{children}</ServerSettingsProvider></StrictMode>);

const advanceAsync = (ms: number) => act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
});

describe('The server settings', () => {
    let getSettings: MockInstance<typeof ServerApiService.getServerSettingsAsync>;

    beforeEach(() => {
        vi.useFakeTimers();
        visibility = 'visible';
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
        getSettings = vi.spyOn(ServerApiService, 'getServerSettingsAsync').mockResolvedValue(enabled);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('on a page that shows them', () => {
        it('are fetched once as the page opens, then every two minutes while it is visible', async () => {
            renderPage(<Reader />);
            await advanceAsync(0);
            expect(getSettings).toHaveBeenCalledTimes(1);

            // the old poll asked every 20 seconds
            await advanceAsync(20 * 1000);
            expect(getSettings).toHaveBeenCalledTimes(1);

            await advanceAsync(VISIBLE_POLL_INTERVAL_MS - 20 * 1000);
            expect(getSettings).toHaveBeenCalledTimes(2);
        });

        it('are fetched once for every component that shows them', async () => {
            renderPage(<><Reader /><Reader /></>);
            await advanceAsync(0);

            expect(getSettings).toHaveBeenCalledTimes(1);
        });

        it('are not fetched while the tab is hidden, and are fetched once when it is shown again', async () => {
            renderPage(<Reader />);
            await advanceAsync(0);

            setVisibility('hidden');
            await advanceAsync(30 * 60 * 1000);
            expect(getSettings).toHaveBeenCalledTimes(1);

            setVisibility('visible');
            await advanceAsync(0);
            expect(getSettings).toHaveBeenCalledTimes(2);

            await advanceAsync(VISIBLE_POLL_INTERVAL_MS - 1);
            expect(getSettings).toHaveBeenCalledTimes(2);
        });

        it('are not fetched in a tab opened in the background until it is shown', async () => {
            visibility = 'hidden';
            renderPage(<Reader />);
            await advanceAsync(10 * 60 * 1000);
            expect(getSettings).not.toHaveBeenCalled();

            setVisibility('visible');
            await advanceAsync(0);
            expect(getSettings).toHaveBeenCalledTimes(1);
        });

        it('show the normal view until the first answer, and maintenance only after two failures in a row', async () => {
            getSettings.mockReset()
                .mockResolvedValueOnce(enabled)
                .mockRejectedValueOnce(new Error('blip'))
                .mockRejectedValueOnce(new Error('down'));
            renderPage(<Reader />);
            expect(screen.getByText('loading')).toBeTruthy();

            await advanceAsync(0);
            expect(screen.getByText('games enabled')).toBeTruthy();

            await advanceAsync(VISIBLE_POLL_INTERVAL_MS);
            expect(screen.getByText('games enabled')).toBeTruthy();

            await advanceAsync(VISIBLE_POLL_INTERVAL_MS);
            expect(screen.getByText('Karabast is currently under maintenance. Be back soon!')).toBeTruthy();
        });

        it('show the normal view after a single failure as the page opens', async () => {
            getSettings.mockReset()
                .mockRejectedValueOnce(new Error('blip'))
                .mockResolvedValueOnce(enabled);
            renderPage(<Reader />);
            await advanceAsync(0);
            expect(screen.getByText('loading')).toBeTruthy();

            await advanceAsync(VISIBLE_POLL_INTERVAL_MS);
            expect(screen.getByText('games enabled')).toBeTruthy();
        });

        it('are fetched every fifteen seconds during maintenance, and every two minutes again once it ends', async () => {
            getSettings.mockResolvedValue(disabled);
            renderPage(<Reader />);
            await advanceAsync(0);
            expect(screen.getByText('Back soon')).toBeTruthy();

            await advanceAsync(MAINTENANCE_POLL_INTERVAL_MS - 1);
            expect(getSettings).toHaveBeenCalledTimes(1);

            getSettings.mockResolvedValue(enabled);
            await advanceAsync(1);
            expect(getSettings).toHaveBeenCalledTimes(2);
            expect(screen.getByText('games enabled')).toBeTruthy();

            await advanceAsync(VISIBLE_POLL_INTERVAL_MS - 1);
            expect(getSettings).toHaveBeenCalledTimes(2);

            await advanceAsync(1);
            expect(getSettings).toHaveBeenCalledTimes(3);
        });

        it('are fetched every two minutes while the server is not answering, not as often as during maintenance', async () => {
            getSettings.mockRejectedValue(new Error('down'));
            renderPage(<Reader />);
            await advanceAsync(0);
            expect(screen.getByText('loading')).toBeTruthy();

            await advanceAsync(VISIBLE_POLL_INTERVAL_MS);
            expect(screen.getByText('Karabast is currently under maintenance. Be back soon!')).toBeTruthy();
            expect(getSettings).toHaveBeenCalledTimes(2);

            await advanceAsync(VISIBLE_POLL_INTERVAL_MS - 1);
            expect(getSettings).toHaveBeenCalledTimes(2);
        });
    });

    describe('on a page that does not show them', () => {
        it('are never fetched on their own', async () => {
            renderPage(<Actor />);
            await advanceAsync(30 * 60 * 1000);

            expect(getSettings).not.toHaveBeenCalled();
        });
    });

    describe('before a player rematches or requeues', () => {
        it('are fetched again unless the last answer is under five seconds old', async () => {
            renderPage(<><Reader /><Actor /></>);
            await advanceAsync(0);

            await act(async () => expect(await actions.checkGamesEnabledAsync()).toBe(true));
            expect(getSettings).toHaveBeenCalledTimes(1);

            getSettings.mockResolvedValue(disabled);
            await advanceAsync(FRESH_FOR_MS);
            await act(async () => expect(await actions.checkGamesEnabledAsync()).toBe(false));
            expect(getSettings).toHaveBeenCalledTimes(2);
            expect(screen.getByText('Back soon')).toBeTruthy();
        });

        it('stop the action while games are disabled', async () => {
            getSettings.mockResolvedValue(disabled);
            renderPage(<Actor />);
            const action = vi.fn();

            await act(() => actions.ifGamesEnabled(action)());
            expect(action).not.toHaveBeenCalled();

            getSettings.mockResolvedValue(enabled);
            await advanceAsync(FRESH_FOR_MS);
            await act(() => actions.ifGamesEnabled(action)());
            expect(action).toHaveBeenCalledTimes(1);
        });

        it('let the action go when they cannot be fetched, leaving the decision to the server', async () => {
            getSettings.mockRejectedValue(new Error('down'));
            renderPage(<Actor />);
            const action = vi.fn();

            await act(() => actions.ifGamesEnabled(action)());
            expect(action).toHaveBeenCalledTimes(1);
        });

        it('let the action go when the check takes longer than two seconds', async () => {
            getSettings.mockReturnValueOnce(new Promise(() => {}));
            renderPage(<Actor />);
            const action = vi.fn();

            void actions.ifGamesEnabled(action)();
            await advanceAsync(CHECK_TIMEOUT_MS - 1);
            expect(action).not.toHaveBeenCalled();

            await advanceAsync(1);
            expect(action).toHaveBeenCalledTimes(1);
        });
    });

    describe('when the server refuses to create, join or queue for a game', () => {
        it('show maintenance with the refusal\'s message without being fetched again, then are checked as during maintenance', async () => {
            renderPage(<><Reader /><Actor /></>);
            await advanceAsync(0);
            expect(getSettings).toHaveBeenCalledTimes(1);

            act(() => actions.showGamesDisabled('Back soon'));
            expect(screen.getByText('Back soon')).toBeTruthy();
            expect(getSettings).toHaveBeenCalledTimes(1);

            await advanceAsync(MAINTENANCE_POLL_INTERVAL_MS);
            expect(getSettings).toHaveBeenCalledTimes(2);
            expect(screen.getByText('games enabled')).toBeTruthy();
        });
    });

    it('are fetched again by a refresh, however recent the last answer, as after an admin changes them', async () => {
        renderPage(<><Reader /><Actor /></>);
        await advanceAsync(0);

        await act(() => actions.refreshServerSettings());

        expect(getSettings).toHaveBeenCalledTimes(2);
    });
});
