import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import GameAnnouncementBanner from '@/app/_components/GameAnnouncementBanner/GameAnnouncementBanner';
import { CardPool, SwuGameFormat } from '@/app/_constants/constants';

describe('The banner for a new format', () => {
    const newFormat = { kind: 'newFormat', format: SwuGameFormat.FauxSuns } as const;

    it('points to Lobbies on Quick Match, for a format only lobbies have', () => {
        render(<GameAnnouncementBanner announcement={newFormat} form="quickMatch" />);

        expect(screen.getByText('1v1 Twin Suns format is now available in Lobbies!')).toBeTruthy();
    });

    it('points to the Formats list on Create Lobby', () => {
        render(<GameAnnouncementBanner announcement={newFormat} form="createLobby" />);

        expect(screen.getByText('1v1 Twin Suns is now available in the Formats list')).toBeTruthy();
    });

    it('says the same on both for a new card pool, which is not in the Formats list', () => {
        const nextSet = { kind: 'newFormat', format: SwuGameFormat.Premier, cardPool: CardPool.NextSet } as const;
        render(<GameAnnouncementBanner announcement={nextSet} form="createLobby" />);

        expect(screen.getByText('Premier format with Next Set cards is now available!')).toBeTruthy();
    });
});
