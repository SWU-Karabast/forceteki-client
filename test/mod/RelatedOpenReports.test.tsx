import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
    IPlayerReport,
    IRelatedOpenReports,
    PlayerReportListSort,
    PlayerReportStatus,
} from '@/app/_components/_sharedcomponents/Preferences/Preferences.types';
import RelatedOpenReports from '@/app/mod/subpages/reports/RelatedOpenReports';
import ReportList from '@/app/mod/subpages/reports/ReportList';

const report = (overrides: Partial<IPlayerReport> = {}): IPlayerReport => ({
    id: 'report-1',
    createdAt: new Date().toISOString(),
    status: PlayerReportStatus.Open,
    reporterId: 'reporter-id',
    reporterUsername: 'Reporter',
    reportedPlayerId: 'rude-id',
    reportedPlayerUsername: 'RudePlayer',
    offense: 'ChatHarrasment',
    description: 'insulted me',
    lobbyId: 'lobby-1',
    gameFormat: 'premier',
    matchType: 'quick',
    reportedPlayerPriorReportCount: 0,
    reporterRecentFalseReportCount: 0,
    ...overrides,
});

describe('RelatedOpenReports', () => {
    const related: IRelatedOpenReports = {
        total: 3,
        reports: [
            {
                id: 'back', createdAt: new Date().toISOString(), offense: 'ChatHarrasment',
                reporterUsername: 'RudePlayer', reportedPlayerId: 'reporter-id', reportedPlayerUsername: 'Reporter', sameLobby: true,
            },
            {
                id: 'other', createdAt: new Date().toISOString(), offense: 'ChatHarrasment',
                reporterUsername: 'Someone', reportedPlayerId: 'rude-id', reportedPlayerUsername: 'RudePlayer', sameLobby: false,
            },
        ],
    };

    it('starts collapsed to its title, then lists the related tickets, says how many are not listed and opens one on click', () => {
        const onOpenReport = vi.fn();
        render(<RelatedOpenReports related={related} onOpenReport={onOpenReport} />);

        const toggle = screen.getByRole('button', { name: /3 other open reports against this player or from this lobby/ });
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByText(/same lobby/)).toBeNull();

        fireEvent.click(toggle);
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        expect(screen.getByText(/same lobby/)).toBeTruthy();
        expect(screen.getByText('and 1 more')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Open the report by Someone against RudePlayer' }));
        expect(onOpenReport).toHaveBeenCalledWith('other');
    });

    it('shows nothing when there are no related tickets', () => {
        const { container } = render(<RelatedOpenReports related={{ total: 0, reports: [] }} onOpenReport={vi.fn()} />);

        expect(container.textContent).toBe('');
    });
});

describe('ReportList', () => {
    it('shows how many open tickets are against the reported player when there is more than one', () => {
        const tickets = [
            report({ id: 'a' }),
            report({ id: 'b', reportedPlayerId: 'quiet-id', reportedPlayerUsername: 'QuietPlayer' }),
        ];
        render(
            <ReportList
                reports={tickets}
                total={2}
                openReportCountByReportedPlayer={{ 'rude-id': 3, 'quiet-id': 1 }}
                loading={false}
                error={null}
                hasMore={false}
                filters={{ openOnly: true, search: '', offense: 'all', sort: PlayerReportListSort.OldestFirst }}
                onFiltersChange={vi.fn()}
                onOpenReport={vi.fn()}
                onQuickClose={vi.fn()}
                onLoadMore={vi.fn()}
                onRefresh={vi.fn()}
            />
        );

        expect(screen.getAllByText(/open$/).map((badge) => badge.textContent)).toEqual(['3 open']);
    });
});
