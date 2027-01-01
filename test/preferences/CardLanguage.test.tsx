import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import GameOptionsTab from '@/app/_components/_sharedcomponents/Preferences/PreferencesSubElementVariants/GameOptionsTab';
import { CardImageLocaleProvider } from '@/app/_contexts/CardImageLocale.context';
import { ErrorScreenProvider } from '@/app/_contexts/ErrorScreen.context';
import { GameProvider } from '@/app/_contexts/Game.context';
import { PopupProvider } from '@/app/_contexts/Popup.context';
import { TimerVisibilityProvider } from '@/app/_contexts/TimerVisibility.context';
import { CardImageLocale } from '@/app/_utils/s3Utils';

const { io, userContext, session } = vi.hoisted(() => ({
    io: vi.fn<(url: string, options: { query: { user?: string } }) => object>(() => ({ on: () => {}, emit: () => {}, disconnect: () => {} })),
    userContext: { user: null as object | null, anonymousUserId: 'd5e2fb02-9d1f-4c1c-8f9a-6d9f0b8f1c11' },
    session: { data: null as object | null, status: 'unauthenticated' },
}));

vi.mock('socket.io-client', () => ({ default: io }));
vi.mock('next-auth/react', () => ({ useSession: () => session }));
vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: () => {} }),
    useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/_contexts/User.context', () => ({ useUser: () => userContext }));

const saveInBrowser = (cardLanguage: CardImageLocale) =>
    localStorage.setItem('swu_preferences', JSON.stringify({ gameOptions: { cardLanguage } }));

beforeEach(() => {
    localStorage.clear();
    io.mockClear();
    Object.assign(userContext, { user: null });
    Object.assign(session, { data: null, status: 'unauthenticated' });
});

describe('The Card Language preference', () => {
    const renderGameOptions = (variant: 'gameBoard' | 'homePage') => render(
        <CardImageLocaleProvider>
            <TimerVisibilityProvider>
                <GameOptionsTab variant={variant} />
            </TimerVisibilityProvider>
        </CardImageLocaleProvider>
    );

    it('is on the Preferences page', () => {
        saveInBrowser(CardImageLocale.French);
        renderGameOptions('homePage');

        expect(screen.getByText('Card Language')).toBeTruthy();
        expect(screen.getByRole('combobox').textContent).toBe('Français');
    });

    it('is not in a game\'s own preferences, which keep the other options', () => {
        renderGameOptions('gameBoard');

        expect(screen.queryByText('Card Language')).toBeNull();
        expect(screen.getByText('Timer Visibility')).toBeTruthy();
    });
});

describe('What the client says about itself when it connects to a game', () => {
    const connect = () => {
        render(
            <ErrorScreenProvider>
                <PopupProvider>
                    <GameProvider>{null}</GameProvider>
                </PopupProvider>
            </ErrorScreenProvider>
        );
        const { user } = io.mock.lastCall![1].query;
        return user === undefined ? undefined : JSON.parse(user);
    };

    it('is an anonymous player\'s id, name and saved card language', () => {
        saveInBrowser(CardImageLocale.French);

        expect(connect()).toEqual({ id: userContext.anonymousUserId, username: 'anonymous d5e2fb', cardLanguage: 'fr' });
    });

    it('gives English for an anonymous player who has not chosen a card language', () => {
        expect(connect()).toMatchObject({ cardLanguage: 'en' });
    });

    it('is nothing for a signed-in player, whose session the server finds their account and its card language from', () => {
        saveInBrowser(CardImageLocale.French);
        Object.assign(userContext, { user: { id: 'user-1', username: 'Rey' } });
        Object.assign(session, { data: { jwtToken: 'token' }, status: 'authenticated' });

        expect(connect()).toBeUndefined();
    });
});
