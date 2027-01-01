import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DropdownPopupModal } from '@/app/_components/_sharedcomponents/Popup/PopupVariant/DropdownPopup';
import { PopupSource } from '@/app/_components/_sharedcomponents/Popup/Popup.types';
import { loadRenderCapture, renderGameState } from '../../helpers/gameState';

/** The popup of a "name a card" prompt, for a player whose cards are in French. */
const renderNameACard = () => renderGameState(
    <DropdownPopupModal
        data={{
            type: 'dropdown',
            uuid: 'prompt-1',
            title: 'Regional Governor',
            description: 'Choose an option from the list',
            options: ['Épée & Bouclier', 'Triompher', 'Wampa'],
            source: PopupSource.PromptState,
        }}
    />,
    loadRenderCapture('board', 'player1'),
    'player1'
);

const input = () => screen.getByRole<HTMLInputElement>('combobox');
const done = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Done' });
const listed = () => screen.queryAllByRole('option').map((option) => option.textContent);

describe('The popup for choosing a name from a list', () => {
    it('sends the name clicked in the list, exactly as the server listed it', () => {
        const { sent } = renderNameACard();
        expect(done().disabled).toBe(true);

        fireEvent.mouseDown(input());
        expect(listed()).toEqual(['Épée & Bouclier', 'Triompher', 'Wampa']);
        fireEvent.click(screen.getByRole('option', { name: 'Épée & Bouclier' }));
        fireEvent.click(done());

        expect(sent.mock.calls).toEqual([[['menuButton', 'Épée & Bouclier', 'prompt-1']]]);
    });

    it('sends the name chosen with the keyboard', () => {
        const { sent } = renderNameACard();

        // typed without its accents, as on a keyboard that has none
        fireEvent.focus(input());
        fireEvent.change(input(), { target: { value: 'epee' } });
        expect(listed()).toEqual(['Épée & Bouclier']);
        fireEvent.keyDown(input(), { key: 'ArrowDown' });
        fireEvent.keyDown(input(), { key: 'Enter' });
        fireEvent.click(done());

        expect(sent.mock.calls).toEqual([[['menuButton', 'Épée & Bouclier', 'prompt-1']]]);
    });

    it('has nothing to send once the choice is cleared', () => {
        renderNameACard();

        fireEvent.mouseDown(input());
        fireEvent.click(screen.getByRole('option', { name: 'Triompher' }));
        expect(done().disabled).toBe(false);

        fireEvent.click(screen.getByLabelText('Clear'));
        expect(input().value).toBe('');
        expect(done().disabled).toBe(true);
    });

    it('still shows the choice after being minimized', () => {
        renderNameACard();

        fireEvent.mouseDown(input());
        fireEvent.click(screen.getByRole('option', { name: 'Triompher' }));
        fireEvent.click(screen.getByLabelText('minimize'));
        fireEvent.click(screen.getByLabelText('minimize'));

        expect(input().value).toBe('Triompher');
        expect(done().disabled).toBe(false);
    });
});
