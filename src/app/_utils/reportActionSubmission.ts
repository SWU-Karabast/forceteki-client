import {
    PlayerReportOutcome,
    PlayerReportStatus,
} from '@/app/_components/_sharedcomponents/Preferences/Preferences.types';
import { ServerApiService } from '@/app/_services/ServerApiService';
import { IModActionResult } from '@/app/_utils/modActionSubmission';
import { getOutcomeOption } from '@/app/_utils/playerReportUtils';

/** Mirrors the server's limit for closing notes; the action note is reused for it */
const MAX_CLOSING_NOTE_LENGTH = 2000;

export interface IReportActionOutcome {

    /** The mod action is in place (the ticket may still be open if closing it failed) */
    actionApplied: boolean;
    ticketClosed: boolean;

    /** Something went wrong, even if the action itself was applied */
    isWarning: boolean;
    message: string;
}

/**
 * Outcomes a ticket can be closed with together with a mod action. Action Taken is the default; False Report is
 * for an action against the reporter whose report was the problem, so it counts towards their recent false reports.
 */
export const ACTION_CLOSE_OUTCOMES: PlayerReportOutcome[] = [PlayerReportOutcome.ActionTaken, PlayerReportOutcome.FalseReport];

/**
 * After a mod action was submitted from a report: closes the ticket with the given outcome if asked to, and
 * describes the result in one message. `otherReportIds` are further open tickets against the same player that the
 * action settles too; they are closed with the same outcome and note once the ticket itself is closed.
 */
export const finishReportActionAsync = async (
    reportId: string,
    result: IModActionResult,
    note: string,
    closeTicket: boolean,
    outcome: PlayerReportOutcome = PlayerReportOutcome.ActionTaken,
    otherReportIds: string[] = [],
): Promise<IReportActionOutcome> => {
    if (!result.mainActionApplied) {
        return { actionApplied: false, ticketClosed: false, isWarning: true, message: result.message };
    }
    if (!closeTicket) {
        return { actionApplied: true, ticketClosed: false, isWarning: !result.success, message: result.message };
    }

    const close = { status: PlayerReportStatus.Closed as const, outcome, closingNote: note.slice(0, MAX_CLOSING_NOTE_LENGTH) || undefined };
    try {
        await ServerApiService.updatePlayerReportStatusAsync(reportId, close);
    } catch (error) {
        const failure = error instanceof Error ? error.message : 'unknown error';
        return { actionApplied: true, ticketClosed: false, isWarning: true, message: `${result.message} The ticket could not be closed: ${failure}` };
    }

    const closed = `${result.message} Ticket closed as ${getOutcomeOption(outcome)?.label ?? outcome}.`;
    if (otherReportIds.length === 0) {
        return { actionApplied: true, ticketClosed: true, isWarning: !result.success, message: closed };
    }

    const results = await Promise.allSettled(otherReportIds.map((id) => ServerApiService.updatePlayerReportStatusAsync(id, close)));
    const failed = results.filter((settled) => settled.status === 'rejected').length;
    const closedOthers = otherReportIds.length - failed;
    const others = failed === 0
        ? ` Also closed ${closedOthers === 1 ? '1 other ticket' : `${closedOthers} other tickets`}.`
        : ` Closed ${closedOthers} of ${otherReportIds.length} other tickets; the rest could not be closed (another moderator may have closed them already).`;
    return { actionApplied: true, ticketClosed: true, isWarning: !result.success || failed > 0, message: closed + others };
};
