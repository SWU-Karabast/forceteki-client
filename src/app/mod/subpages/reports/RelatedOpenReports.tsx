import React, { useState } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useDateFormat } from '@/app/_hooks/useDateFormat';
import { formatDate } from '@/app/_utils/ModerationUtils';
import { formatTimeAgoPhrase, getOffenseLabel } from '@/app/_utils/playerReportUtils';
import { IRelatedOpenReportsProps } from './reportTypes';

/**
 * Other open tickets against the same player or from the same lobby, so they are handled together rather than by
 * two moderators who each see only one of them. Collapsed to its title at first, so a long list does not push the
 * ticket down; each entry opens in place of the current ticket.
 */
const RelatedOpenReports: React.FC<IRelatedOpenReportsProps> = ({ related, onOpenReport }) => {
    const dateFormat = useDateFormat();
    const [expanded, setExpanded] = useState(false);
    if (related.total === 0) {
        return null;
    }
    const hidden = related.total - related.reports.length;

    // ----------------Styles----------------//
    const styles = {
        box: {
            border: '1px solid #E0A030',
            borderRadius: '8px',
            padding: '0.5rem 0.75rem',
            backgroundColor: 'rgba(224, 160, 48, 0.08)',
        },
        toggle: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            textAlign: 'left' as const,
            borderRadius: '4px',
            color: '#F0C060',
        },
        title: {
            color: '#F0C060',
            fontSize: '0.9rem',
            fontWeight: 600,
            mb: 0,
        },
        list: {
            mt: '0.25rem',
        },
        row: {
            display: 'flex',
            alignItems: 'baseline',
            gap: '0.5rem',
            padding: '0.15rem 0.25rem',
            borderRadius: '4px',
            cursor: 'pointer',
            '&:hover, &:focus-visible': { backgroundColor: 'rgba(47, 125, 182, 0.2)', outline: 'none' },
        },
        text: {
            color: '#E0E0E0',
            fontSize: '0.85rem',
            mb: 0,
        },
        meta: {
            color: '#9e9e9e',
            fontSize: '0.8rem',
            mb: 0,
        },
    };

    return (
        <Box sx={styles.box}>
            <ButtonBase sx={styles.toggle} aria-expanded={expanded} onClick={() => setExpanded((current) => !current)}>
                <Typography sx={styles.title}>
                    {related.total === 1 ? '1 other open report' : `${related.total} other open reports`} against this player or from this lobby
                </Typography>
                {expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
            </ButtonBase>
            {expanded && (
                <Box sx={styles.list}>
                    {related.reports.map((other) => {
                        const open = () => onOpenReport(other.id);
                        return (
                            <Box
                                key={other.id}
                                role="button"
                                tabIndex={0}
                                aria-label={`Open the report by ${other.reporterUsername} against ${other.reportedPlayerUsername}`}
                                sx={styles.row}
                                onClick={open}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        open();
                                    }
                                }}
                            >
                                <Typography sx={styles.text}>
                                    {getOffenseLabel(other.offense)}: {other.reporterUsername} reported {other.reportedPlayerUsername}
                                </Typography>
                                <Typography sx={styles.meta} title={formatDate(other.createdAt, dateFormat)}>
                                    {formatTimeAgoPhrase(other.createdAt)}
                                    {other.sameLobby ? ' · same lobby' : ''}
                                </Typography>
                            </Box>
                        );
                    })}
                    {hidden > 0 && <Typography sx={styles.meta}>and {hidden} more</Typography>}
                </Box>
            )}
        </Box>
    );
};

export default RelatedOpenReports;
