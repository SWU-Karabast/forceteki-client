/* eslint-disable @typescript-eslint/no-explicit-any */
// The popups the client opens for a prompt. GameProvider opens them from each state the socket delivers
// (`handleGameStatePopups` in Game.context.tsx), and the tests render through GameStateProvider, which has no socket, so
// <PromptPopup /> builds the popup for the participant's prompt the same way and draws it.
import React from 'react';
import { fireEvent } from '@testing-library/react';
import { useGame } from '@/app/_contexts/Game.context';
import { ActionTriggerPopup, PopupSource, SelectCardsPopup } from '@/app/_components/_sharedcomponents/Popup/Popup.types';
import { SelectCardsPopupModal } from '@/app/_components/_sharedcomponents/Popup/PopupVariant/SelectCardsPopup';
import ActionTriggerPopupModal from '@/app/_components/_sharedcomponents/Popup/PopupVariant/ActionTriggerPopup';

/** The popup for a `displayCards` prompt: cards to choose from, or only to look at */
const displayCardsPopup = (promptState: any): SelectCardsPopup => ({
    type: 'select',
    uuid: promptState.promptUuid,
    title: promptState.promptTitle,
    description: promptState.menuTitle,
    cards: promptState.displayCards.map((card: any) => ({ ...card, uuid: card.cardUuid })),
    perCardButtons: promptState.perCardButtons,
    buttons: promptState.buttons,
    source: PopupSource.PromptState,
});

/** The popup for a `triggerWindow` prompt, where a player chooses which of their triggers resolves first */
const triggerWindowPopup = (promptState: any): ActionTriggerPopup => ({
    type: 'actionTrigger',
    uuid: promptState.promptUuid,
    title: promptState.menuTitle,
    buttons: promptState.buttons,
    source: PopupSource.PromptState,
});

/** The popup the participant's current prompt opens, if it is one of the kinds above */
export const PromptPopup = () => {
    const { gameState, connectedPlayer } = useGame();
    const promptState = gameState?.players?.[connectedPlayer]?.promptState;

    switch (promptState?.promptType) {
        case 'displayCards':
            return <SelectCardsPopupModal data={displayCardsPopup(promptState)} />;
        case 'triggerWindow':
            return <ActionTriggerPopupModal data={triggerWindowPopup(promptState)} />;
        default:
            return null;
    }
};

/**
 * Clicks a card in the popup of a `displayCards` prompt. The popup draws the cards that can be chosen in the order
 * the prompt lists them, and draws nothing else as an image.
 */
export const clickDisplayedCard = (promptState: any, cardUuid: string) => {
    const index = promptState.displayCards
        .filter((card: any) => card.selectionState !== 'invalid')
        .findIndex((card: any) => card.cardUuid === cardUuid);
    const image = document.querySelectorAll('img')[index];
    if (index < 0 || !image) {
        throw new Error(`no card ${cardUuid} in the popup to click`);
    }
    fireEvent.click(image);
};

/**
 * The buttons along the bottom of a prompt popup, by their text, in order (leaving out the one that minimizes it), with
 * '|' where a divider sets one apart
 */
export const promptButtonTexts = (root: ParentNode = document) => Array.from(root.querySelectorAll('button, [role="separator"]'))
    .filter((element) => element.getAttribute('aria-label') !== 'minimize')
    .map((element) => (element.getAttribute('role') === 'separator' ? '|' : element.textContent));
