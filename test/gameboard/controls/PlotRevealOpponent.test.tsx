import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Resources from '@/app/_components/Gameboard/_subcomponents/PlayerTray/Resources';
import PopupShell from '@/app/_components/_sharedcomponents/Popup/Popup';
import { PlotRevealStatus } from '@/app/_constants/constants';
import { loadControlChain, renderGameState } from '../../helpers/gameState';
import { promptButtonTexts, PromptPopup } from '../../helpers/promptPopups';
import {
    deployingPlayer,
    markedResourceCount,
    passTime,
    plotBadge,
    plotPreview,
    resourcesPopup,
    revealedCards,
} from '../../helpers/plotReveal';

// The chain: player2 waits while player1, deploying a leader with two cards with Plot in their resources, chooses what
// to reveal; player1 reveals both; player2 looks at them and closes the popup; player2 waits while player1 decides
// whether to play them; player1 passes on Tala Durith, which leaves Sneaking Suspicion's trigger.
describe('Plot reveal, the opponent', () => {
    const [nothingRevealed, choosing, shown, bothToPlay, choosingTrigger, onePassed] = loadControlChain('plot-reveal-opponent');

    const sentMessages = (sent: ReturnType<typeof renderGameState>['sent']) => sent.mock.calls.map(([message]) => message);

    it('sends Reveal All for the player revealing every card', () => {
        const { sent } = renderGameState(<PromptPopup />, choosing.state, choosing.participant);

        fireEvent.click(screen.getByRole('button', { name: 'Reveal All' }));
        expect(sentMessages(sent)).toEqual(choosing.send);
    });

    it('shows the opponent the revealed cards, and sends Done when they close them', () => {
        const { sent, receive } = renderGameState(<PromptPopup />, shown.state, shown.participant);

        expect(screen.getByText('Cards Revealed for Plot')).not.toBeNull();
        expect(promptButtonTexts()).toEqual(['Done']);

        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(sentMessages(sent)).toEqual(shown.send);

        receive(bothToPlay.state);
        expect(screen.queryByText('Cards Revealed for Plot'), 'while they wait on the player').toBeNull();
    });

    it('sends the pass on the trigger to play a revealed card that the player passes on', () => {
        const { sent } = renderGameState(<PromptPopup />, choosingTrigger.state, choosingTrigger.participant);

        // each trigger has its own Pass under it, so the Passes come in the order of the triggers
        const triggers = screen.getAllByText(/using Plot$/).map((element) => element.textContent);
        expect(triggers).toEqual(['Play Sneaking Suspicion using Plot', 'Play Tala Durith using Plot']);
        const passes = screen.getAllByRole('button', { name: 'Pass' });
        expect(passes.length).toBe(triggers.length);

        fireEvent.click(passes[triggers.indexOf('Play Tala Durith using Plot')]);
        expect(sentMessages(sent)).toEqual(choosingTrigger.send);
    });

    it('marks the deploying player\'s resource count for their opponent with how many of them can still be played', () => {
        const [deployingId, opponentId] = Object.keys(nothingRevealed.state.players);
        const { receive } = renderGameState(
            <>
                <Resources trayPlayer={deployingId} />
                <Resources trayPlayer={opponentId} />
            </>,
            nothingRevealed.state,
            nothingRevealed.participant
        );

        expect(plotBadge(), 'while the deploying player chooses what to reveal').toBeNull();

        receive(bothToPlay.state);
        expect(screen.getAllByTestId('plot-reveal-badge').length, 'on the deploying player\'s resources only').toBe(1);
        expect(screen.getByRole('status', { name: '2 cards revealed to play using Plot' })).toBe(plotBadge());

        // a state with nothing revealed, as the one after the deploy is
        receive(nothingRevealed.state);
        expect(plotBadge(), 'once nothing is revealed').toBeNull();
    });

    describe('with the pointer resting on the count', () => {
        beforeEach(() => {
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('previews nothing while nothing is revealed, then the cards revealed while the pointer rests there', () => {
            const { receive } = renderGameState(
                <Resources trayPlayer={deployingPlayer(nothingRevealed.state)} />,
                nothingRevealed.state,
                nothingRevealed.participant
            );

            fireEvent.mouseEnter(screen.getByAltText('Resource Icon'));
            passTime(1000);
            expect(plotPreview(), 'with nothing revealed').toBeNull();

            receive(bothToPlay.state);
            expect(revealedCards(plotPreview()!).map(([, status]) => status)).toEqual([PlotRevealStatus.Pending, PlotRevealStatus.Pending]);

            receive(nothingRevealed.state);
            passTime(1000);
            expect(plotPreview(), 'once nothing is revealed').toBeNull();
        });
    });

    it('marks the revealed cards in the player\'s own resources, which follow the game while they are open', () => {
        const { receive } = renderGameState(
            <>
                <Resources trayPlayer={deployingPlayer(choosingTrigger.state)} />
                <PopupShell />
            </>,
            choosingTrigger.state,
            choosingTrigger.participant
        );

        fireEvent.click(markedResourceCount());
        const popup = resourcesPopup('Your Resources');
        const marked = () => revealedCards(popup).map(([, status]) => status);
        const passedHint = () => within(popup).queryByText(/dimmed ones were passed on/);

        expect(marked()).toEqual([PlotRevealStatus.Pending, PlotRevealStatus.Pending]);
        expect(within(popup).getByText(/highlighted cards are revealed to be played using/)).not.toBeNull();
        expect(passedHint(), 'while none is passed on').toBeNull();

        // the popup was opened on the earlier state, and shows the next one
        receive(onePassed.state);
        expect(marked()).toEqual([PlotRevealStatus.Passed, PlotRevealStatus.Pending]);
        expect(within(popup).getAllByText('Passed').length).toBe(1);
        expect(passedHint()).not.toBeNull();

        // a state with nothing revealed, as the one after the deploy is
        receive(choosing.state);
        expect(marked(), 'once nothing is revealed').toEqual([]);
        expect(within(popup).queryByText(/highlighted cards/), 'once nothing is revealed').toBeNull();
    });
});
