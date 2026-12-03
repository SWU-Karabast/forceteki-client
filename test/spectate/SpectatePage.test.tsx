import React, { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SpectatePage from '@/app/spectate/page';
import type { IUser } from '@/app/_contexts/UserTypes';
import { loadPreferencesFromLocalStorage } from '@/app/_utils/ServerAndLocalStorageUtils';

const page = vi.hoisted(() => ({
    lobbyId: 'lobby-1',
    userContext: { user: null as IUser | null, isLoading: true },
    router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock('next/navigation', () => ({
    useSearchParams: () => new URLSearchParams({ lobbyId: page.lobbyId }),
    useRouter: () => page.router,
}));

vi.mock('@/app/_contexts/User.context', () => ({
    useUser: () => page.userContext,
}));

const signedInUser = (): IUser => ({
    id: 'spectator-id',
    username: 'Spectator',
    showWelcomeMessage: false,
    preferences: loadPreferencesFromLocalStorage(),
    needsUsernameChange: false,
    authenticated: true,
});

/** `fetch`, answering `spectate-game` with `status` and `body`, as the server does. */
const serverAnswering = (status: number, body: object) =>
    vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

/** The body of each request the page sent. */
const requestBodies = (fetchMock: ReturnType<typeof serverAnswering>) =>
    fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

/** Renders the page as Next.js does, in strict mode, where React runs each effect twice as the page opens. */
const renderPage = () => {
    const { rerender } = render(<StrictMode><SpectatePage /></StrictMode>);
    return { rerender: () => rerender(<StrictMode><SpectatePage /></StrictMode>) };
};

describe('The spectate page', () => {
    beforeEach(() => {
        page.lobbyId = 'lobby-1';
        page.userContext = { user: signedInUser(), isLoading: false };
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('asks the server once to spectate the game, then opens it in place of this page', async () => {
        const fetchMock = serverAnswering(200, { success: true });
        vi.stubGlobal('fetch', fetchMock);

        renderPage();

        await waitFor(() => expect(page.router.replace).toHaveBeenCalledWith('/GameBoard?spectator=true'));
        expect(page.router.push, 'going back from the game must not open this page again').not.toHaveBeenCalled();
        expect(requestBodies(fetchMock)).toEqual([{ gameId: 'lobby-1', user: { id: 'spectator-id', username: 'Spectator' } }]);
    });

    it('waits until it knows who the user is, then asks once, as them, however often the user changes after', async () => {
        const fetchMock = serverAnswering(200, { success: true });
        vi.stubGlobal('fetch', fetchMock);
        page.userContext = { user: null, isLoading: true };

        const { rerender } = renderPage();
        expect(fetchMock, 'nothing is sent before the user is known').not.toHaveBeenCalled();

        page.userContext = { user: signedInUser(), isLoading: false };
        rerender();
        page.userContext = { user: signedInUser(), isLoading: false };
        rerender();

        await waitFor(() => expect(page.router.replace).toHaveBeenCalled());
        expect(requestBodies(fetchMock)).toEqual([{ gameId: 'lobby-1', user: { id: 'spectator-id', username: 'Spectator' } }]);
    });

    it('asks again for another lobby', async () => {
        const fetchMock = serverAnswering(200, { success: true });
        vi.stubGlobal('fetch', fetchMock);

        const { rerender } = renderPage();
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
        page.lobbyId = 'lobby-2';
        rerender();

        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
        expect(requestBodies(fetchMock).map((body) => body.gameId)).toEqual(['lobby-1', 'lobby-2']);
    });

    it('shows the reason the server gives for refusing', async () => {
        const message = 'You have started spectating too many games recently. You can spectate another game in 10 minutes.';
        vi.stubGlobal('fetch', serverAnswering(429, { success: false, message }));

        renderPage();

        expect(await screen.findByText(message)).toBeTruthy();
        expect(screen.getByText('Unable to Spectate')).toBeTruthy();
        expect(page.router.replace).not.toHaveBeenCalled();
        expect(page.router.push).not.toHaveBeenCalled();
    });
});
