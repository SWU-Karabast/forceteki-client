'use client';
import React, { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import type { Seat } from '@swupgn/format';
import { SEAT_TO_ID, useReplay } from '@/app/_contexts/Replay.context';
import { displayText } from '@/app/_utils/displayText';
import { keyMoments, recordedChoices, resourceChoices } from '@/app/_utils/replayInsights';
import SeekRow from './SeekRow';

/**
 * The decisions worth a second look (replayInsights).
 *
 *  - Resource choices: each card a seat put into its resource row, with the hand it was chosen
 *    from. Read off the boards, so a file with no story has them, for the hands it shows.
 *  - Recorded choices: mulligans, searches and choices, from blocks: who chose and what was
 *    chosen. What a mode choice was between is in no file. A file with no blocks records
 *    none, and this tab says so rather than showing an empty list as "no choices".
 *  - Key moments: big hits, units leaving play, deploys, the initiative, the result.
 */
const seatColor = (seat: Seat | undefined) => (seat === 1 ? 'var(--initiative-blue)' : seat === 2 ? '#ff9f43' : 'rgba(255,255,255,0.4)');

const DecisionReview: React.FC = () => {
    const { file, timeline, seekTo, nameOfEntity, currentIndex } = useReplay();
    const seatName = (seat: Seat) => SEAT_TO_ID[seat];
    const resources = useMemo(() => resourceChoices(timeline), [timeline]);
    const choices = useMemo(() => recordedChoices(file, timeline, seatName), [file, timeline]);
    const moments = useMemo(() => keyMoments(file, timeline, seatName), [file, timeline]);

    return (
        <Box sx={styles.container}>
            <Typography variant="caption" sx={styles.heading}>Resource choices</Typography>
            {resources.length === 0 && (
                <Typography variant="caption" sx={styles.none}>
                    None this file shows: a card put into the resource row from a hand the file does not hold arrives face down.
                </Typography>
            )}
            {resources.map((r) => (
                <SeekRow key={`${r.index}-${r.key}`} onClick={() => seekTo(r.index)} label={`Go to step ${timeline.steps[r.index].seq}`} sx={styles.row(r.index === currentIndex)}>
                    <Box component="span" sx={styles.seat(seatColor(r.seat))}>{r.seat}</Box>
                    <Box sx={styles.body}>
                        <Typography variant="body2" sx={styles.main}>
                            {r.round !== undefined ? `R${r.round} · ` : ''}{displayText(nameOfEntity(r.key, r.index))}
                        </Typography>
                        <Typography variant="caption" sx={styles.sub}>
                            from a hand of {r.handBefore.length}: {r.handBefore.map((k) => displayText(nameOfEntity(k, r.index - 1))).join(', ')}
                        </Typography>
                    </Box>
                </SeekRow>
            ))}

            <Typography variant="caption" sx={styles.heading}>Recorded choices</Typography>
            {choices === null && (
                <Typography variant="caption" sx={styles.notRecorded}>
                    Not recorded: this file holds the board at each step and no story, and a board does not say that a choice was made or what it was between.
                </Typography>
            )}
            {choices?.length === 0 && <Typography variant="caption" sx={styles.none}>The file records none.</Typography>}
            {!!choices?.length && (
                <Typography variant="caption" sx={styles.none}>
                    Each says what was chosen. The options that were not chosen, and how the question was put, are not recorded.
                </Typography>
            )}
            {choices?.map((c, i) => (
                <SeekRow key={`${c.index}-${i}`} onClick={() => seekTo(c.index)} label={`Go to step ${timeline.steps[c.index].seq}`} sx={styles.row(c.index === currentIndex)}>
                    <Box component="span" sx={styles.seat(seatColor(c.seat))}>{c.seat ?? '·'}</Box>
                    <Typography variant="body2" sx={styles.main}>{displayText(c.text)}</Typography>
                </SeekRow>
            ))}

            <Typography variant="caption" sx={styles.heading}>Key moments</Typography>
            {moments.length === 0 && <Typography variant="caption" sx={styles.none}>None.</Typography>}
            {moments.map((m, i) => (
                <SeekRow key={`${m.index}-${i}`} onClick={() => seekTo(m.index)} label={`Go to step ${timeline.steps[m.index].seq}`} sx={styles.row(m.index === currentIndex)}>
                    <Box component="span" sx={styles.seat('rgba(255,255,255,0.4)')}>{m.round !== undefined ? `R${m.round}` : '·'}</Box>
                    <Typography variant="body2" sx={styles.main}>{displayText(m.text)}</Typography>
                </SeekRow>
            ))}
        </Box>
    );
};

export default DecisionReview;

// ----------------Styles----------------//
const styles = {
    container: { py: 1 },
    heading: { display: 'block', color: 'rgba(255,255,255,0.6)', fontWeight: 700, letterSpacing: '0.04em', px: 1.5, mt: 1, mb: 0.5, textTransform: 'uppercase' },
    row: (isCurrent: boolean) => ({
        display: 'flex', alignItems: 'flex-start', gap: 1, px: 1.5, py: 0.5,
        borderLeft: isCurrent ? '3px solid var(--initiative-blue)' : '3px solid transparent',
        backgroundColor: isCurrent ? 'rgba(0,186,255,0.12)' : 'transparent',
        '&:hover': { backgroundColor: isCurrent ? 'rgba(0,186,255,0.16)' : 'rgba(255,255,255,0.06)' },
    }),
    seat: (color: string) => ({ color, fontWeight: 700, minWidth: 24, fontSize: { xs: 'max(11px, 0.7rem)', md: '0.7rem' }, lineHeight: 1.9 }),
    body: { flex: 1, minWidth: 0 },
    main: { flex: 1, color: 'rgba(255,255,255,0.85)', fontSize: { xs: 'max(12px, 0.82rem)', md: '0.82rem' } },
    sub: { display: 'block', color: 'rgba(255,255,255,0.5)' },
    none: { display: 'block', color: 'rgba(255,255,255,0.45)', px: 1.5 },
    notRecorded: { display: 'block', color: 'rgba(255,200,87,0.9)', px: 1.5 },
};
