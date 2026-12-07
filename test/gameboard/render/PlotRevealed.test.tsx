import React from 'react';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Resources from '@/app/_components/Gameboard/_subcomponents/PlayerTray/Resources';
import PopupShell from '@/app/_components/_sharedcomponents/Popup/Popup';
import { PlotRevealStatus } from '@/app/_constants/constants';
import { loadControlChain, loadRenderCapture, renderGameState, type Participant } from '../../helpers/gameState';

// The states come from two captures of player1 deploying a leader with two cards with Plot in their resources:
// - the `plot-reveal-opponent` chain: player2 waits while player1 chooses what to reveal; player1 reveals both cards;
//   player2 looks at them and closes the popup; player2 waits while player1 decides whether to play them.
// - the `plot-revealed` board, a moment later: player1 has passed on the first of the two and has yet to decide on
//   the other.
describe('Cards revealed to be played using Plot', () => {
    const nothingRevealed = () => loadControlChain('plot-reveal-opponent')[0];
    const bothToPlay = () => loadControlChain('plot-reveal-opponent')[3];
    const onePassed = (participant: Participant) => loadRenderCapture('plot-revealed', participant);

    /** The player deploying the leader is the first player, under whatever id the participant is sent */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const deployingPlayer = (state: any) => Object.keys(state.players)[0];

    const badge = () => screen.queryByTestId('plot-reveal-badge');
    const preview = () => screen.queryByTestId('plot-reveal-preview');

    /** The resource count the badge is on */
    const markedCount = () => badge()!.parentElement!;

    /** Where each card marked as revealed for Plot under `root` stands, with the card's name where its image is drawn */
    const revealedCards = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>('[data-plot-reveal]'))
        .map((element) => [element.querySelector('img')?.alt, element.dataset.plotReveal]);

    // the preview opens once the pointer has rested on the count for a moment
    const REST_MS = 200;
    const pass = (ms: number) => act(() => {
        vi.advanceTimersByTime(ms);
    });

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('marks the deploying player\'s resource count for their opponent with how many of them can still be played', () => {
        const waiting = nothingRevealed();
        const [deployingId, opponentId] = Object.keys(waiting.state.players);
        const { receive } = renderGameState(
            <>
                <Resources trayPlayer={deployingId} />
                <Resources trayPlayer={opponentId} />
            </>,
            waiting.state,
            waiting.participant
        );

        expect(badge(), 'while the deploying player chooses what to reveal').toBeNull();

        receive(bothToPlay().state);
        expect(screen.getAllByTestId('plot-reveal-badge').length, 'on the deploying player\'s resources only').toBe(1);
        expect(screen.getByRole('status', { name: '2 cards revealed to play using Plot' })).toBe(badge());

        // a card that is passed on is no longer counted, but stays revealed
        receive(onePassed('player2'));
        expect(screen.getByRole('status', { name: '1 card revealed to play using Plot, 1 passed on' })).toBe(badge());

        // a state with nothing revealed, as the one after the deploy is
        receive(waiting.state);
        expect(badge(), 'once nothing is revealed').toBeNull();
    });

    it.each<Participant>(['player1', 'spectator'])('marks it the same way for %s', (participant) => {
        const state = onePassed(participant);
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, participant);

        expect(screen.getByRole('status', { name: '1 card revealed to play using Plot, 1 passed on' })).toBe(badge());
    });

    it('previews the revealed cards while the pointer rests on the count, the ones that can still be played first', () => {
        const state = onePassed('player2');
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, 'player2');

        fireEvent.mouseEnter(markedCount());
        pass(REST_MS - 1);
        expect(preview(), 'before the pointer has rested on the count').toBeNull();

        pass(1);
        // the passed card comes first in the resources; the preview puts it last, dimmed and labelled
        expect(revealedCards(preview()!)).toEqual([
            ['Sneaking Suspicion', PlotRevealStatus.Pending],
            ['Tala Durith', PlotRevealStatus.Passed],
        ]);
        expect(within(preview()!).getAllByText('Passed').length).toBe(1);

        fireEvent.mouseLeave(markedCount());
        pass(1000);
        expect(preview(), 'once the pointer has left the count').toBeNull();
    });

    it('does not preview anything when the pointer only passes over the count', () => {
        const state = onePassed('player2');
        renderGameState(<Resources trayPlayer={deployingPlayer(state)} />, state, 'player2');

        fireEvent.mouseEnter(markedCount());
        pass(REST_MS - 1);
        fireEvent.mouseLeave(markedCount());
        pass(1000);
        expect(preview()).toBeNull();
    });

    it('previews nothing while nothing is revealed, then the cards revealed while the pointer rests on the count', () => {
        const waiting = nothingRevealed();
        const { receive } = renderGameState(<Resources trayPlayer={deployingPlayer(waiting.state)} />, waiting.state, waiting.participant);

        fireEvent.mouseEnter(screen.getByAltText('Resource Icon'));
        pass(1000);
        expect(preview(), 'with nothing revealed').toBeNull();

        receive(bothToPlay().state);
        expect(revealedCards(preview()!).map(([, status]) => status)).toEqual([PlotRevealStatus.Pending, PlotRevealStatus.Pending]);

        receive(waiting.state);
        pass(1000);
        expect(preview(), 'once nothing is revealed').toBeNull();
    });

    it('shows the revealed cards face up and marked in the deploying player\'s resources, which follow the game while they are open', () => {
        const revealed = bothToPlay();
        const { receive } = renderGameState(
            <>
                <Resources trayPlayer={deployingPlayer(revealed.state)} />
                <PopupShell />
            </>,
            revealed.state,
            revealed.participant
        );

        fireEvent.click(markedCount());
        const popup = screen.getByText('Your Opponent\'s Resources').parentElement!.parentElement!;
        const marked = () => revealedCards(popup).map(([, status]) => status);
        const passedHint = () => within(popup).queryByText(/dimmed ones were passed on/);

        expect(marked()).toEqual([PlotRevealStatus.Pending, PlotRevealStatus.Pending]);
        expect(within(popup).getByText(/highlighted cards are revealed to be played using/)).not.toBeNull();
        expect(passedHint(), 'while none is passed on').toBeNull();

        // the popup was opened on the earlier state, and shows the next one
        receive(onePassed('player2'));
        expect(marked()).toEqual([PlotRevealStatus.Passed, PlotRevealStatus.Pending]);
        expect(within(popup).getAllByText('Passed').length).toBe(1);
        expect(passedHint()).not.toBeNull();

        receive(nothingRevealed().state);
        expect(marked(), 'once nothing is revealed').toEqual([]);
        expect(within(popup).queryByText(/highlighted cards/), 'once nothing is revealed').toBeNull();
    });
});
