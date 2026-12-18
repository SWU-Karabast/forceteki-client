import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { loadControlChain, renderGameState } from '../../helpers/gameState';
import { promptButtonTexts, PromptPopup } from '../../helpers/promptPopups';

// The chain: player1, deploying a leader with two cards with Plot in their resources, has chosen one of them, and
// reveals none after all; nothing is revealed, and player2 takes their action.
describe('Plot reveal, revealing none after choosing a card', () => {
    const [chosen, revealedNone] = loadControlChain('plot-reveal-none');

    it('sends Reveal None, which reveals nothing whatever is chosen', () => {
        const { sent, receive } = renderGameState(<PromptPopup />, chosen.state, chosen.participant);

        expect(promptButtonTexts()).toEqual(['Reveal None', 'Reveal All', '|', 'Reveal']);

        fireEvent.click(screen.getByRole('button', { name: 'Reveal None' }));
        expect(sent.mock.calls.map(([message]) => message)).toEqual(chosen.send);

        receive(revealedNone.state);
        expect(promptButtonTexts(), 'once the choice is made').toEqual([]);
    });
});
