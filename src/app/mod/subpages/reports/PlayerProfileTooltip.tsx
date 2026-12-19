import React, { useCallback, useEffect, useState } from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import {
    IPlayerReportPlayerContext,
    ISameUsernameSummary,
    ModerationStanding,
    PlayerReportStatus,
} from '@/app/_components/_sharedcomponents/Preferences/Preferences.types';
import { ServerApiService } from '@/app/_services/ServerApiService';
import { useDateFormat } from '@/app/_hooks/useDateFormat';
import { buildUserHistory, formatDate, getModActionEntryLabel, getUsernameChangeLabel } from '@/app/_utils/ModerationUtils';
import {
    formatAccountAge,
    formatTimeAgoPhrase,
    getOffenseLabel,
    getOutcomeOption,
    MODERATION_STANDING_STYLES,
    mostSevereStanding,
    OPEN_TICKET_COLOR,
    playerFromReportContext,
} from '@/app/_utils/playerReportUtils';

/** Newest history entries and reports listed; the full lists are in the history column and in Find User */
const MAX_HISTORY_SHOWN = 5;
const MAX_REPORTS_SHOWN = 3;

/** Where the same-name lookup is for the hovered player; it is fetched the first time the profile opens */
type SameUsernameState =
    | { status: 'notLoaded' }
    | { status: 'loading' }
    | { status: 'loaded'; summary: ISameUsernameSummary }
    | { status: 'failed' };

interface IPlayerProfileTooltipProps {
    context: IPlayerReportPlayerContext;
    children: React.ReactElement;
}

/**
 * The player's profile as Find User shows it, in short, when hovering their name on a report ticket: account
 * dates and ID, active restrictions, recent history and reports, and other accounts with the same name. The
 * same-name accounts cost the server a lookup per account, so they are only asked for once the profile opens.
 */
const PlayerProfileTooltip: React.FC<IPlayerProfileTooltipProps> = ({ context, children }) => {
    const dateFormat = useDateFormat();
    const standing = MODERATION_STANDING_STYLES[context.standing];
    const player = playerFromReportContext(context);
    const history = buildUserHistory(context.modActions, context.usernameChanges);
    const [sameUsername, setSameUsername] = useState<SameUsernameState>({ status: 'notLoaded' });

    // Players without a profile have no name of their own to compare
    const hasProfile = !!context.createdAt;

    useEffect(() => {
        setSameUsername({ status: 'notLoaded' });
    }, [context.playerId]);

    const loadSameUsername = useCallback(async () => {
        if (!hasProfile || sameUsername.status === 'loading' || sameUsername.status === 'loaded') {
            return;
        }
        setSameUsername({ status: 'loading' });
        try {
            const summary = await ServerApiService.getSameUsernameAccountsAsync(context.playerId);
            setSameUsername({ status: 'loaded', summary });
        } catch {
            setSameUsername({ status: 'failed' });
        }
    }, [context.playerId, hasProfile, sameUsername.status]);

    const activeRestrictions = [
        context.isMuted && 'Muted',
        context.activeRename && 'Pending force rename',
        context.activeReportingDisabledId && 'Reporting disabled',
        context.activeUsernameChangesBlockedId && 'Username changes blocked',
    ].filter((label): label is string => !!label);

    // ----------------Styles----------------//
    const styles = {
        tooltip: {
            maxWidth: '420px',
            backgroundColor: '#0F1F27',
            border: '1px solid #4A5568',
            padding: '0.6rem 0.75rem',
        },
        name: {
            color: standing.color,
            fontSize: '0.9rem',
            fontWeight: 700,
            mb: 0,
        },
        standing: {
            color: standing.color,
            fontSize: '0.7rem',
            mb: '0.4rem',
        },
        section: {
            color: '#9e9e9e',
            fontSize: '0.68rem',
            fontWeight: 700,
            letterSpacing: '0.05em',
            textTransform: 'uppercase' as const,
            mt: '0.5rem',
            mb: '0.1rem',
        },
        line: {
            color: '#E0E0E0',
            fontSize: '0.75rem',
            mb: 0,
            wordBreak: 'break-word' as const,
        },
        muted: {
            color: '#9e9e9e',
            fontSize: '0.75rem',
            mb: 0,
        },
        restriction: {
            color: '#ef9a9a',
            fontSize: '0.75rem',
            fontWeight: 600,
            mb: 0,
        },
    };

    const renderAccount = () => (
        <>
            <Typography sx={styles.line}>Player ID: {context.playerId}</Typography>
            {context.createdAt ? (
                <>
                    <Typography sx={styles.line}>
                        Created: {formatDate(context.createdAt, dateFormat)} ({formatAccountAge(context.createdAt)} old)
                    </Typography>
                    {context.lastLogin && (
                        <Typography sx={styles.line}>
                            Last login: {formatDate(context.lastLogin, dateFormat)} ({formatTimeAgoPhrase(context.lastLogin)})
                        </Typography>
                    )}
                </>
            ) : (
                <Typography sx={styles.muted}>Playing without an account</Typography>
            )}
        </>
    );

    const renderHistory = () => {
        if (history.length === 0) {
            return <Typography sx={styles.muted}>No history</Typography>;
        }
        return (
            <>
                {history.slice(0, MAX_HISTORY_SHOWN).map((entry) => (
                    <Typography key={entry.id} sx={styles.line}>
                        {entry.kind === 'modAction'
                            ? getModActionEntryLabel(entry, player, dateFormat)
                            : getUsernameChangeLabel(entry.usernameChange!, dateFormat)}
                        {entry.modAction?.cancelledAt && <Box component="span" sx={{ color: '#9E9E9E' }}> (cancelled)</Box>}
                    </Typography>
                ))}
                {history.length > MAX_HISTORY_SHOWN && <Typography sx={styles.muted}>+{history.length - MAX_HISTORY_SHOWN} more</Typography>}
            </>
        );
    };

    const renderReports = () => (
        <>
            <Typography sx={styles.line}>
                {context.reportsAgainst.length} against · {context.reportsFiled.length} filed
            </Typography>
            {context.reportsAgainst.slice(0, MAX_REPORTS_SHOWN).map((entry) => {
                const outcome = getOutcomeOption(entry.outcome);
                const isOpen = entry.status === PlayerReportStatus.Open;
                return (
                    <Typography key={entry.reportId} sx={styles.line}>
                        {formatDate(entry.createdAt, dateFormat)} · {getOffenseLabel(entry.offense)} ·{' '}
                        <Box component="span" sx={{ color: isOpen ? OPEN_TICKET_COLOR : outcome?.color }}>
                            {isOpen ? 'Open' : outcome?.label ?? 'Closed'}
                        </Box>
                    </Typography>
                );
            })}
        </>
    );

    const renderSameUsername = () => {
        if (sameUsername.status === 'notLoaded' || sameUsername.status === 'loading') {
            return <Typography sx={styles.muted}>Checking…</Typography>;
        }
        if (sameUsername.status === 'failed') {
            return <Typography sx={styles.muted}>Could not check for other accounts with this name.</Typography>;
        }
        const { summary } = sameUsername;
        if (summary.total === 0) {
            return <Typography sx={styles.muted}>No other account uses this name.</Typography>;
        }
        const worst = mostSevereStanding(summary.accounts.map((account) => account.standing));
        const unchecked = summary.total - summary.accounts.length;
        return (
            <>
                <Typography sx={{ ...styles.line, color: MODERATION_STANDING_STYLES[worst].color }}>
                    {summary.total} other account{summary.total === 1 ? '' : 's'}
                    {worst === ModerationStanding.Clean ? '' : ` (${MODERATION_STANDING_STYLES[worst].label.toLowerCase()})`}
                </Typography>
                {summary.accounts.map((account) => (
                    <Typography key={account.playerId} sx={styles.line}>
                        <Box component="span" sx={{ color: MODERATION_STANDING_STYLES[account.standing].color, fontWeight: 600 }}>
                            {account.username}
                        </Box>
                        {' '}· created {formatDate(account.createdAt, dateFormat)} · last login {formatTimeAgoPhrase(account.lastLogin)}
                    </Typography>
                ))}
                {unchecked > 0 && <Typography sx={styles.muted}>+{unchecked} more not checked</Typography>}
            </>
        );
    };

    return (
        <Tooltip
            placement="bottom-start"
            enterDelay={300}
            describeChild
            onOpen={() => void loadSameUsername()}
            componentsProps={{ tooltip: { sx: styles.tooltip } }}
            title={(
                <Box>
                    <Typography sx={styles.name}>{context.username}</Typography>
                    <Typography sx={styles.standing}>{standing.label}</Typography>
                    {renderAccount()}

                    <Typography sx={styles.section}>Active</Typography>
                    {activeRestrictions.length > 0
                        ? activeRestrictions.map((label) => <Typography key={label} sx={styles.restriction}>{label}</Typography>)
                        : <Typography sx={styles.muted}>No active mod actions</Typography>}

                    <Typography sx={styles.section}>History</Typography>
                    {renderHistory()}

                    <Typography sx={styles.section}>Reports</Typography>
                    {renderReports()}

                    {hasProfile && (
                        <>
                            <Typography sx={styles.section}>Same Username</Typography>
                            {renderSameUsername()}
                        </>
                    )}
                </Box>
            )}
        >
            {children}
        </Tooltip>
    );
};

export default PlayerProfileTooltip;
