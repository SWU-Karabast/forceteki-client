'use client';
import React, { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import type { Seat } from '@swupgn/format';
import { SEAT_TO_ID, useReplay } from '@/app/_contexts/Replay.context';
import { displayText } from '@/app/_utils/displayText';
import { howCounts, madeCounts, resourcingReport, type RoundResourcing } from '@/app/_utils/replayInsights';
import SeekRow from './SeekRow';
import type { IPlayerColumnProps } from './ReplayTypes';

/**
 * Resourcing, round by round (replayInsights.resourcingReport).
 *
 * Two kinds of column. The row, what was exhausted and what was left ready when the action
 * phase ended are read off the board, so every file has them. Played, paid, drawn, resourced
 * and discarded are counts of things done, which only blocks record: a file with no blocks
 * shows a dash there, never a zero, and the tab says why.
 *
 * Under the table: how often the blocks say something happened one way (a play with Smuggle,
 * combat or indirect damage, a random discard, a defeat by its cause), when they say so.
 */
const dash = (n: number | null): string => (n === null ? '—' : String(n));

const PlayerColumn: React.FC<IPlayerColumnProps> = ({ seat, name, rows, hasCounts, onSeek }) => (
    <Box sx={styles.column}>
        <Typography variant="subtitle2" sx={styles.seatName(seat)}>{name}</Typography>
        <Box component="table" sx={styles.table} aria-label={`${name}: resourcing by round`}>
            <Box component="thead">
                <Box component="tr">
                    <Box component="th" scope="col" sx={styles.th}>Rd</Box>
                    <Box component="th" scope="col" sx={styles.th} title="Resources in the row when the action phase ended">Row</Box>
                    <Box component="th" scope="col" sx={styles.th} title="Of those, exhausted">Used</Box>
                    <Box component="th" scope="col" sx={styles.th} title="Of those, still ready: left unspent">Left</Box>
                    {hasCounts && <Box component="th" scope="col" sx={styles.th} title="Cards played (play blocks)">Plays</Box>}
                    {hasCounts && <Box component="th" scope="col" sx={styles.th} title="Resources paid for them (play blocks)">Paid</Box>}
                    {hasCounts && <Box component="th" scope="col" sx={styles.th} title="Cards drawn (draw blocks)">Drew</Box>}
                </Box>
            </Box>
            <Box component="tbody">
                {rows.map((r: RoundResourcing) => (
                    <Box component="tr" key={r.round}>
                        <Box component="td" sx={styles.td}>
                            <SeekRow onClick={() => onSeek(r.index)} label={`Go to round ${r.round}`} sx={styles.roundLink}>{r.round}</SeekRow>
                        </Box>
                        <Box component="td" sx={styles.td}>{dash(r.pool)}</Box>
                        <Box component="td" sx={styles.td}>{dash(r.exhausted)}</Box>
                        <Box component="td" sx={styles.unspent((r.unspent ?? 0) >= 2)}>{dash(r.unspent)}</Box>
                        {hasCounts && <Box component="td" sx={styles.td}>{dash(r.played)}</Box>}
                        {hasCounts && <Box component="td" sx={styles.td}>{dash(r.paid)}</Box>}
                        {hasCounts && <Box component="td" sx={styles.td}>{dash(r.drawn)}</Box>}
                    </Box>
                ))}
            </Box>
        </Box>
    </Box>
);

const ResourcingReport: React.FC = () => {
    const { timeline, header, seekTo } = useReplay();
    const report = useMemo(() => resourcingReport(timeline), [timeline]);
    const ways = useMemo(() => howCounts(timeline), [timeline]);
    const made = useMemo(() => madeCounts(timeline), [timeline]);
    const rowsOf = (seat: Seat) => report.byRound.filter((r) => r.seat === seat).sort((a, b) => a.round - b.round);
    const nameOf = (seat: Seat) => displayText(seat === 1 ? header.P1 : header.P2) || SEAT_TO_ID[seat];

    if (report.rounds.length === 0) {
        return <Typography variant="caption" sx={styles.empty}>The game did not reach an action phase.</Typography>;
    }
    return (
        <Box sx={styles.container}>
            <Typography variant="caption" sx={styles.intro}>
                Row, Used and Left are the board when each round&apos;s action phase ended. Two or more left ready is marked.
            </Typography>
            <Box sx={styles.columns}>
                <PlayerColumn seat={1} name={nameOf(1)} rows={rowsOf(1)} hasCounts={report.hasCounts} onSeek={seekTo} />
                <PlayerColumn seat={2} name={nameOf(2)} rows={rowsOf(2)} hasCounts={report.hasCounts} onSeek={seekTo} />
            </Box>
            {made.length > 0 && (
                <Box sx={styles.ways}>
                    <Typography variant="caption" sx={styles.waysHeading}>Tokens and counters, as the file records them</Typography>
                    {made.map((m) => (
                        <Typography key={`${m.seat}-${m.kind}`} variant="caption" sx={styles.way}>
                            {nameOf(m.seat)}: {m.text} ×{m.count}
                        </Typography>
                    ))}
                </Box>
            )}
            {ways.length > 0 && (
                <Box sx={styles.ways}>
                    <Typography variant="caption" sx={styles.waysHeading}>The way it happened, as the file records it</Typography>
                    {ways.map((w) => (
                        <Typography key={`${w.seat}-${w.kind}-${w.how}`} variant="caption" sx={styles.way}>
                            {w.seat ? `${nameOf(w.seat)}: ` : ''}{w.text} ×{w.count}
                        </Typography>
                    ))}
                </Box>
            )}
            {!report.hasCounts && (
                <Typography variant="caption" sx={styles.notRecorded}>
                    Cards played, resources paid and cards drawn are not recorded: this file holds the board at each step and no story, and a board does not say what was played or what it cost.
                </Typography>
            )}
        </Box>
    );
};

export default ResourcingReport;

// ----------------Styles----------------//
const styles = {
    container: { p: 1.5 },
    intro: { display: 'block', color: 'rgba(255,255,255,0.55)', mb: 1 },
    columns: { display: 'flex', gap: 2, alignItems: 'flex-start' },
    column: { flex: 1, minWidth: 0 },
    seatName: (seat: Seat) => ({ color: seat === 1 ? 'var(--initiative-blue)' : '#ff9f43', fontWeight: 700 }),
    table: { width: '100%', borderCollapse: 'collapse', fontSize: { xs: 'max(11px, 0.72rem)', md: '0.72rem' } },
    th: { textAlign: 'right', color: 'rgba(255,255,255,0.5)', fontWeight: 600, px: 0.5, py: 0.25 },
    td: { textAlign: 'right', color: 'rgba(255,255,255,0.85)', px: 0.5, py: 0.1 },
    unspent: (marked: boolean) => ({ textAlign: 'right', px: 0.5, py: 0.1, fontWeight: marked ? 700 : 400, color: marked ? 'rgba(255,200,87,0.95)' : 'rgba(255,255,255,0.85)' }),
    roundLink: { display: 'inline-block', color: 'var(--initiative-blue)', px: 0.5, borderRadius: '3px', '&:hover': { backgroundColor: 'rgba(0,186,255,0.15)' } },
    notRecorded: { display: 'block', color: 'rgba(255,200,87,0.9)', mt: 1.5 },
    ways: { mt: 1.5 },
    waysHeading: { display: 'block', color: 'rgba(255,255,255,0.5)', fontWeight: 600, mb: 0.25 },
    way: { display: 'block', color: 'rgba(255,255,255,0.85)' },
    empty: { display: 'block', color: 'rgba(255,255,255,0.5)', p: 1.5 },
};
