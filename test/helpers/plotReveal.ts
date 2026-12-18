/* eslint-disable @typescript-eslint/no-explicit-any */
// Finding what marks the cards a player has revealed to play using Plot: the badge on their resource count, the preview
// shown while the pointer rests on it, and the marks on the cards in their resources popup.
import { act, screen } from '@testing-library/react';
import { vi } from 'vitest';

export const plotBadge = () => screen.queryByTestId('plot-reveal-badge');
export const plotPreview = () => screen.queryByTestId('plot-reveal-preview');

/** The resource count the badge is on */
export const markedResourceCount = () => plotBadge()!.parentElement!;

/** The player deploying the leader is the first player, under whatever id the participant is sent */
export const deployingPlayer = (state: any) => Object.keys(state.players)[0];

/**
 * Where each card marked as revealed for Plot under `root` stands, with the card's name where its image is named (the
 * preview names them; the resources popup draws them as it draws any card, unnamed)
 */
export const revealedCards = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>('[data-plot-reveal]'))
    .map((element) => [element.querySelector('img')?.alt, element.dataset.plotReveal]);

/** The resources popup with this title, once it is open */
export const resourcesPopup = (title: string) => screen.getByText(title).parentElement!.parentElement!;

/** How long the pointer has to rest on the count before the preview opens */
export const PREVIEW_REST_MS = 200;

/** Lets `ms` pass on the fake timers */
export const passTime = (ms: number) => act(() => {
    vi.advanceTimersByTime(ms);
});
