'use client';
import React, { useEffect, useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { ChatBubbleOutline } from '@mui/icons-material';
import type { Seat } from '@swupgn/format';
import { useReplay } from '@/app/_contexts/Replay.context';
import { useReplayAnnotations } from '@/app/_contexts/ReplayAnnotations.context';
import { displayText } from '@/app/_utils/displayText';
import { followIntoView } from '@/app/_utils/panelFollow';
import { NO_CHANGE } from '@/app/_utils/swupgnStory';
import SeekRow from './SeekRow';
import type { IMoveRowProps } from './ReplayTypes';

const SEAT_COLORS: Record<Seat, string> = {
    1: 'var(--initiative-blue)',
    2: '#ff9f43',
};

/** One step. Memoised, and every prop is stable across playback ticks (`onSeek` is the
 *  context's `useCallback`'d `seekTo`), so a tick re-renders only the two rows whose
 *  `isCurrent` flips rather than the whole list. */
const MoveRow = React.memo(function MoveRow({ step, isCurrent, annotated, onSeek }: IMoveRowProps) {
    const label = displayText(step.label);
    return (
        <Box data-move-index={step.index}>
            <SeekRow
                onClick={() => onSeek(step.index)}
                label={`${label}${step.extra > 0 ? `, and ${step.extra} more` : ''}${annotated ? ', has notes' : ''}`}
                sx={styles.row(isCurrent)}
            >
                {/* Whose turn the step was taken in, when the file says. */}
                <Box component="span" sx={styles.player(step.turn)}>
                    {step.turn ?? '·'}
                </Box>
                {/* Below md the theme's root font drops to 10-12px, which takes 0.82rem
                    under 10px on a phone; the 12px floor applies only there. */}
                <Typography variant="body2" sx={styles.label(isCurrent)}>
                    {label}
                </Typography>
                {step.extra > 0 && <Typography component="span" sx={styles.more}>+{step.extra}</Typography>}
                {annotated && <ChatBubbleOutline sx={styles.noteIcon} />}
            </SeekRow>
        </Box>
    );
});

/** The move list, rendered inline as a panel tab body: one row per step that did something.
 *  Click a row to seek; the row the board stands on is highlighted and follows the playhead
 *  into view; annotated steps show a chat marker. The follow moves only the panel's own
 *  scroller (`followIntoView`), never the document, and snaps rather than animates while
 *  autoplay is running. */
const MovesTab: React.FC = () => {
    const { story, timeline, currentIndex, seekTo, isPlaying } = useReplay();
    const { hasNotes } = useReplayAnnotations();

    // A step that changed nothing on the board is still a stop on the scrubber, but it is not a
    // row here unless it carries a note.
    const rows = useMemo(
        () => story.filter((s) => s.label !== NO_CHANGE || hasNotes(timeline.steps[s.index].seq)),
        [story, hasNotes, timeline],
    );
    // The row the board stands on: the last one at or before the current step.
    const currentRow = useMemo(() => {
        let at = -1;
        for (const r of rows) { if (r.index <= currentIndex) at = r.index; else break; }
        return at;
    }, [rows, currentIndex]);

    useEffect(() => {
        const panel = document.getElementById('replay-tabpanel');
        followIntoView(panel?.querySelector(`[data-move-index="${currentRow}"]`), !isPlaying);
    }, [currentRow, isPlaying]);

    return (
        <Box sx={styles.list}>
            {!timeline.hasBlocks && (
                <Typography variant="caption" sx={styles.source}>
                    This file records the board at each step and no story. Each row says what changed on the board, not why.
                </Typography>
            )}
            {rows.length === 0 && (
                <Typography variant="caption" sx={styles.empty}>No moves recorded.</Typography>
            )}
            {rows.map((step) => (
                <MoveRow
                    key={step.index}
                    step={step}
                    isCurrent={step.index === currentRow}
                    annotated={hasNotes(timeline.steps[step.index].seq)}
                    onSeek={seekTo}
                />
            ))}
        </Box>
    );
};

export default MovesTab;

// ----------------Styles----------------//
const styles = {
    row: (isCurrent: boolean) => ({
        display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.6,
        borderLeft: isCurrent ? '3px solid var(--initiative-blue)' : '3px solid transparent',
        backgroundColor: isCurrent ? 'rgba(0,186,255,0.12)' : 'transparent',
        '&:hover': { backgroundColor: isCurrent ? 'rgba(0,186,255,0.16)' : 'rgba(255,255,255,0.06)' },
    }),
    player: (seat: Seat | undefined) => ({
        fontSize: { xs: 'max(11px, 0.7rem)', md: '0.7rem' },
        fontWeight: 700,
        minWidth: 12,
        color: seat ? SEAT_COLORS[seat] : 'rgba(255,255,255,0.4)',
    }),
    more: {
        color: 'var(--initiative-blue)',
        whiteSpace: 'nowrap',
        fontSize: { xs: 'max(11px, 0.7rem)', md: '0.7rem' },
    },
    source: {
        display: 'block',
        color: 'rgba(255,200,87,0.9)',
        px: 1.5,
        pb: 0.75,
    },
    label: (isCurrent: boolean) => ({
        flex: 1,
        color: isCurrent ? 'white' : 'rgba(255,255,255,0.8)',
        fontSize: { xs: 'max(12px, 0.82rem)', md: '0.82rem' },
    }),
    noteIcon: {
        fontSize: 13,
        color: 'rgba(0,186,255,0.7)',
    },
    list: {
        py: 0.5,
    },
    empty: {
        color: 'rgba(255,255,255,0.4)',
        px: 1.5,
    },
};
