import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { loadControlChain, renderGameState } from '../../helpers/gameState';
import { clickDisplayedCard, promptButtonTexts, PromptPopup } from '../../helpers/promptPopups';

// The chain: player1, deploying a leader with two cards with Plot in their resources, chooses one of them, reveals it,
// and waits while player2 looks at it.
describe('Plot reveal', () => {
    const [choosing, chosen, waiting] = loadControlChain('plot-reveal');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const promptStateOf = (state: any) => state.players[Object.keys(state.players)[0]].promptState;

    it('sends the card the player chooses to reveal, then Reveal, which reads Reveal None until a card is chosen', () => {
        const { sent, receive } = renderGameState(<PromptPopup />, choosing.state, choosing.participant);

        expect(promptButtonTexts(), 'with nothing chosen').toEqual(['Reveal None', 'Reveal All']);

        // the card is the one player1 chose
        const [, chosenCard] = choosing.send[0] as [string, string];
        clickDisplayedCard(promptStateOf(choosing.state), chosenCard);
        expect(sent.mock.calls.map(([message]) => message)).toEqual(choosing.send);

        sent.mockClear();
        receive(chosen.state);
        expect(promptButtonTexts(), 'with a card chosen').toEqual(['Reveal', 'Reveal All']);

        fireEvent.click(screen.getByRole('button', { name: 'Reveal' }));
        expect(sent.mock.calls.map(([message]) => message)).toEqual(chosen.send);

        receive(waiting.state);
        expect(promptButtonTexts(), 'once the card is revealed').toEqual([]);
    });
});
