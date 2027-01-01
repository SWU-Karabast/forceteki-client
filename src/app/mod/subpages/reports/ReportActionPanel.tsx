import React, { useState } from 'react';
import { Box, Checkbox, FormControlLabel, Radio, RadioGroup, Typography } from '@mui/material';
import ModActionForm from '@/app/_components/_sharedcomponents/ModActions/ModActionForm';
import { PlayerReportOutcome } from '@/app/_components/_sharedcomponents/Preferences/Preferences.types';
import { IModActionRequest, IModActionResult, modActionTargetFromReportContext } from '@/app/_utils/modActionSubmission';
import { ACTION_CLOSE_OUTCOMES, finishReportActionAsync } from '@/app/_utils/reportActionSubmission';
import { getOutcomeOption } from '@/app/_utils/playerReportUtils';
import { IReportActionPanelProps } from './reportTypes';
import OutcomeLabel from './OutcomeLabel';

/** Above the report detail dialog */
const CONFIRMATION_Z_INDEX = 1500;

/**
 * Mod actions against the selected player of a report, with the same form as the player view. Most tickets are
 * resolved by a single action, so the ticket is closed with it unless the moderator keeps it open, e.g. to also
 * act against the other player. It closes as Action Taken unless the moderator picks False Report.
 */
const ReportActionPanel: React.FC<IReportActionPanelProps> = ({ reportId, target, otherOpenReportIds, onActionApplied, onTicketClosed, onError }) => {
    const [closeTicket, setCloseTicket] = useState(true);
    const [closeOutcome, setCloseOutcome] = useState<PlayerReportOutcome>(PlayerReportOutcome.ActionTaken);
    const [closeOthers, setCloseOthers] = useState(false);
    const closeOutcomeLabel = getOutcomeOption(closeOutcome)?.label ?? closeOutcome;

    // Only an action against the player settles the other reports against them, so only Action Taken offers it
    const canCloseOthers = closeTicket && closeOutcome === PlayerReportOutcome.ActionTaken && otherOpenReportIds.length > 0;
    const othersToClose = canCloseOthers && closeOthers ? otherOpenReportIds : [];
    const otherTicketsLabel = otherOpenReportIds.length === 1 ? 'the other open ticket' : `the ${otherOpenReportIds.length} other open tickets`;

    let confirmationSuffix = 'The ticket stays open.';
    if (closeTicket) {
        confirmationSuffix = othersToClose.length > 0
            ? `The ticket and ${otherTicketsLabel} against ${target.username} will be closed as ${closeOutcomeLabel}.`
            : `The ticket will be closed as ${closeOutcomeLabel}.`;
    }

    const handleSubmitted = async (result: IModActionResult, request: IModActionRequest) => {
        const outcome = await finishReportActionAsync(reportId, result, request.note, closeTicket, closeOutcome, othersToClose);
        if (!outcome.actionApplied) {
            onError(outcome.message);
        } else if (outcome.ticketClosed) {
            onTicketClosed(outcome.message, outcome.isWarning);
        } else {
            await onActionApplied(outcome.message, outcome.isWarning);
        }
    };

    // ----------------Styles----------------//
    const styles = {
        title: {
            color: 'white',
            fontSize: '0.9rem',
            fontWeight: 600,
            mb: '0.5rem',
        },
        closeOptions: {
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: '0.75rem',
        },
        checkboxLabel: {
            color: 'white',
            mr: 0,
            '& .MuiFormControlLabel-label': { fontSize: '0.875rem' },
        },
        checkbox: {
            color: '#B0B0B0',
            '&.Mui-checked': { color: '#2F7DB6' },
        },
        radio: {
            color: '#fff',
            p: '0.25rem',
            '&.Mui-checked': { color: '#fff' },
        },
        radioLabel: {
            mr: '0.75rem',
        },
    };

    return (
        <Box>
            <Typography sx={styles.title}>Take Action Against {target.username}</Typography>
            <ModActionForm
                target={modActionTargetFromReportContext(target)}
                reportId={reportId}
                confirmationZIndex={CONFIRMATION_Z_INDEX}
                confirmationSuffix={confirmationSuffix}
                extraOptions={(
                    <Box sx={styles.closeOptions}>
                        <FormControlLabel
                            sx={styles.checkboxLabel}
                            control={<Checkbox checked={closeTicket} onChange={(e) => setCloseTicket(e.target.checked)} size="small" sx={styles.checkbox} />}
                            label={closeTicket ? 'Close the ticket as' : 'Close the ticket afterwards'}
                        />
                        {closeTicket && (
                            <RadioGroup row value={closeOutcome} onChange={(e) => setCloseOutcome(e.target.value as PlayerReportOutcome)}>
                                {ACTION_CLOSE_OUTCOMES.map((value) => {
                                    const option = getOutcomeOption(value);
                                    return option && (
                                        <FormControlLabel
                                            key={value}
                                            value={value}
                                            sx={styles.radioLabel}
                                            control={<Radio size="small" sx={styles.radio} />}
                                            label={<OutcomeLabel option={option} />}
                                        />
                                    );
                                })}
                            </RadioGroup>
                        )}
                        {canCloseOthers && (
                            <FormControlLabel
                                sx={styles.checkboxLabel}
                                control={<Checkbox checked={closeOthers} onChange={(e) => setCloseOthers(e.target.checked)} size="small" sx={styles.checkbox} />}
                                label={`Also close ${otherTicketsLabel} against ${target.username}`}
                            />
                        )}
                    </Box>
                )}
                onSubmitted={handleSubmitted}
                onError={onError}
            />
        </Box>
    );
};

export default ReportActionPanel;
