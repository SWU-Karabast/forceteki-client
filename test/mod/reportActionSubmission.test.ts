import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerReportOutcome, PlayerReportStatus } from '@/app/_components/_sharedcomponents/Preferences/Preferences.types';
import { ServerApiService } from '@/app/_services/ServerApiService';
import { IModActionResult } from '@/app/_utils/modActionSubmission';
import { finishReportActionAsync } from '@/app/_utils/reportActionSubmission';

const muted: IModActionResult = { success: true, mainActionApplied: true, message: 'RudePlayer was muted.' } as IModActionResult;

afterEach(() => {
    vi.restoreAllMocks();
});

describe('finishReportActionAsync', () => {
    it('closes only the ticket when no other tickets are passed', async () => {
        const update = vi.spyOn(ServerApiService, 'updatePlayerReportStatusAsync').mockResolvedValue({ success: true });

        const outcome = await finishReportActionAsync('ticket', muted, 'spam', true);

        expect(update.mock.calls.map(([id]) => id)).toEqual(['ticket']);
        expect(outcome).toEqual({ actionApplied: true, ticketClosed: true, isWarning: false, message: 'RudePlayer was muted. Ticket closed as Action Taken.' });
    });

    it('closes the other tickets with the same outcome and note after the ticket itself', async () => {
        const update = vi.spyOn(ServerApiService, 'updatePlayerReportStatusAsync').mockResolvedValue({ success: true });

        const outcome = await finishReportActionAsync('ticket', muted, 'spam', true, PlayerReportOutcome.ActionTaken, ['other-1', 'other-2']);

        expect(update.mock.calls).toEqual(['ticket', 'other-1', 'other-2'].map((id) => [
            id, { status: PlayerReportStatus.Closed, outcome: PlayerReportOutcome.ActionTaken, closingNote: 'spam' },
        ]));
        expect(outcome.message).toBe('RudePlayer was muted. Ticket closed as Action Taken. Also closed 2 other tickets.');
        expect(outcome.isWarning).toBe(false);
    });

    it('warns when some of the other tickets could not be closed', async () => {
        vi.spyOn(ServerApiService, 'updatePlayerReportStatusAsync').mockImplementation((id) =>
            (id === 'other-2' ? Promise.reject(new Error('Report is already closed')) : Promise.resolve({ success: true })));

        const outcome = await finishReportActionAsync('ticket', muted, 'spam', true, PlayerReportOutcome.ActionTaken, ['other-1', 'other-2']);

        expect(outcome.ticketClosed).toBe(true);
        expect(outcome.isWarning).toBe(true);
        expect(outcome.message).toContain('Closed 1 of 2 other tickets');
    });

    it('leaves the other tickets open when the ticket itself could not be closed', async () => {
        const update = vi.spyOn(ServerApiService, 'updatePlayerReportStatusAsync').mockRejectedValue(new Error('Report is already closed'));

        const outcome = await finishReportActionAsync('ticket', muted, 'spam', true, PlayerReportOutcome.ActionTaken, ['other-1']);

        expect(update).toHaveBeenCalledTimes(1);
        expect(outcome.ticketClosed).toBe(false);
    });
});
