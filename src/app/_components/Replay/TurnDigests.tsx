'use client';
import React, { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import type { Seat } from '@swupgn/format';
import { SEAT_TO_ID, useReplay } from '@/app/_contexts/Replay.context';
import { displayText } from '@/app/_utils/displayText';
import { roundDigests, type RoundResourcing } from '@/app/_utils/replayInsights';
import SeekRow from './SeekRow';

/**
 * A recap per round (replayInsights.roundDigests): each seat's resource row as the action
 * phase ended, what a file with blocks counts of plays and draws, and the round's key moments.
 * Click a round to go to its first step, or a moment to go to it.
 */
const seatLine = (seat: Seat, r: RoundResourcing | undefined): string => {
    if (!r) return '';
    const bits = [
        r.pool !== null ? `${r.exhausted} of ${r.pool} resources used` : '',
        r.played !== null ? `${r.played} played` : '',
        r.paid !== null ? `${r.paid} paid` : '',
        r.drawn !== null ? `${r.drawn} drawn` : '',
    ].filter(Boolean);
    return `${SEAT_TO_ID[seat]}: ${bits.join(' · ') || 'nothing recorded'}`;
};

const TurnDigests: React.FC = () => {
    const { file, timeline, seekTo, currentIndex } = useReplay();
    const digests = useMemo(() => roundDigests(file, timeline, (seat) => SEAT_TO_ID[seat]), [file, timeline]);
    const currentRound = timeline.steps[currentIndex]?.round;

    if (digests.length === 0) {
        return <Typography variant="caption" sx={styles.empty}>The game did not reach an action phase.</Typography>;
    }
    return (
        <Box sx={styles.container}>
            {digests.map((d) => (
                <Box key={d.round} sx={styles.round(d.round === currentRound)}>
                    <SeekRow onClick={() => seekTo(d.index)} label={`Go to round ${d.round}`} sx={styles.roundRow}>
                        <Typography variant="subtitle2" sx={styles.roundTitle}>Round {d.round}</Typography>
                    </SeekRow>
                    {([1, 2] as Seat[]).map((seat) => (
                        <Typography key={seat} variant="caption" sx={styles.seatLine(seat)}>{seatLine(seat, d.perSeat[seat])}</Typography>
                    ))}
                    {d.moments.map((m, i) => (
                        <SeekRow key={`${m.index}-${i}`} onClick={() => seekTo(m.index)} label={`Go to step ${timeline.steps[m.index].seq}`} sx={styles.moment}>
                            <Typography variant="caption" sx={styles.momentText}>{displayText(m.text)}</Typography>
                        </SeekRow>
                    ))}
                </Box>
            ))}
        </Box>
    );
};

export default TurnDigests;

// ----------------Styles----------------//
const styles = {
    container: { p: 1, display: 'flex', flexDirection: 'column', gap: 0.75 },
    round: (isCurrent: boolean) => ({
        p: 1, borderRadius: '6px',
        border: isCurrent ? '1px solid rgba(0,186,255,0.45)' : '1px solid rgba(255,255,255,0.08)',
        backgroundColor: isCurrent ? 'rgba(0,186,255,0.08)' : 'rgba(255,255,255,0.03)',
    }),
    roundRow: { display: 'inline-flex', borderRadius: '4px', '&:hover': { backgroundColor: 'rgba(255,255,255,0.08)' } },
    roundTitle: { color: 'white', fontWeight: 700 },
    seatLine: (seat: Seat) => ({ display: 'block', color: seat === 1 ? 'var(--initiative-blue)' : '#ff9f43' }),
    moment: { display: 'block', borderRadius: '4px', pl: 1, '&:hover': { backgroundColor: 'rgba(255,255,255,0.08)' } },
    momentText: { color: 'rgba(255,255,255,0.75)' },
    empty: { display: 'block', color: 'rgba(255,255,255,0.5)', p: 1.5 },
};
