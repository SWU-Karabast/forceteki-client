'use client';
import React, { useState } from 'react';
import { Box, Typography, Tooltip, Collapse } from '@mui/material';
import { WarningAmberOutlined, CheckCircleOutlined, ExpandMore } from '@mui/icons-material';
import SeekRow from './SeekRow';
import { displayText } from '@/app/_utils/displayText';
import { useReplay } from '@/app/_contexts/Replay.context';

/**
 * What the viewer has to say about the file.
 *
 * The file on screen is valid: the viewer opens nothing the SDK's validator does not call
 * valid, so "does the file agree with itself" was answered before the board was drawn. What a
 * valid file can still be worth telling is here (swupgnFileNotes): the validator's warnings,
 * what the header says of the build that wrote it, and what kind of file it is, which decides
 * how much the viewer can show. A note that is only information does not turn the badge amber.
 */
const FileHealth: React.FC = () => {
    const { fileNotes } = useReplay();
    const [open, setOpen] = useState(false);
    const warnings = fileNotes.filter((n) => n.severity === 'warning');

    if (fileNotes.length === 0) {
        return (
            <Tooltip title="The validator found nothing to report, and the file names the build that wrote it">
                {/* Focusable so the tooltip opens from the keyboard. */}
                <Box tabIndex={0} sx={styles.consistentBadge}>
                    <CheckCircleOutlined sx={{ fontSize: 15 }} />
                    <Typography variant="caption">Valid file</Typography>
                </Box>
            </Tooltip>
        );
    }

    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const notes = fileNotes.length - warnings.length;
    const badge = ['Valid file', warnings.length ? plural(warnings.length, 'warning') : '', notes ? plural(notes, 'note') : ''].filter(Boolean).join(' · ');
    const color = warnings.length ? 'rgba(255,200,87,0.9)' : 'rgba(120,220,150,0.75)';
    const Icon = warnings.length ? WarningAmberOutlined : CheckCircleOutlined;

    return (
        <Box>
            <SeekRow
                onClick={() => setOpen((o) => !o)}
                expanded={open}
                label={`${badge}. Show details`}
                sx={styles.badgeRow(color)}
            >
                <Icon sx={{ fontSize: 15 }} />
                <Typography variant="caption" sx={styles.badgeText}>{badge}</Typography>
                <ExpandMore sx={styles.expandIcon(open)} />
            </SeekRow>
            <Collapse in={open}>
                {fileNotes.map((n) => (
                    <Typography key={n.text} variant="caption" sx={styles.issue(n.severity === 'warning')}>
                        {displayText(n.text)}
                    </Typography>
                ))}
            </Collapse>
        </Box>
    );
};

export default FileHealth;

// ----------------Styles----------------//
const styles = {
    consistentBadge: {
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        color: 'rgba(120,220,150,0.75)',
        '&:focus-visible': { outline: '2px solid var(--selection-blue)', outlineOffset: 2 },
    },
    badgeRow: (color: string) => ({
        display: 'flex', alignItems: 'center', gap: 0.5,
        color,
        '&:hover': { filter: 'brightness(1.15)' },
        '&:focus-visible': { outline: '2px solid var(--selection-blue)', outlineOffset: 2 },
    }),
    badgeText: {
        flex: 1,
    },
    expandIcon: (open: boolean) => ({
        fontSize: 16,
        transition: 'transform 0.15s',
        transform: open ? 'rotate(180deg)' : 'none',
    }),
    issue: (isWarning: boolean) => ({
        color: isWarning ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.45)',
        display: 'block',
        mt: 0.5,
    }),
};
