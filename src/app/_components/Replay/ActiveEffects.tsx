'use client';
import React, { useState } from 'react';
import { Box, Collapse, Typography } from '@mui/material';
import { AutoAwesomeOutlined, ExpandMore } from '@mui/icons-material';
import { displayText } from '@/app/_utils/displayText';
import { useReplay } from '@/app/_contexts/Replay.context';

/**
 * What is in force on the board at this step: lasting effects, spent limited abilities, and a
 * plan or blast counter a seat has taken this round (a two-seat Twin Suns game).
 *
 * Both are read off the board's own entities (SPEC §7.3, §22.1). A writer records every lasting
 * effect while it lasts ([W-31]), so a board with none has none in force, and the box says so.
 * A view of one seat holds only the effects whose source that seat knew.
 */
const ActiveEffects: React.FC = () => {
    const { activeEffects, spentAbilities, countersTaken } = useReplay();
    const [open, setOpen] = useState(true);
    const effects = activeEffects;
    const spent = spentAbilities;
    const counters = countersTaken;
    if (effects.length + spent.length + counters.length === 0) {
        return (
            <Box sx={styles.root}>
                <Typography variant="caption" sx={styles.none}>No active effects</Typography>
            </Box>
        );
    }

    return (
        <Box sx={styles.root}>
            <Box component="button" type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} sx={styles.toggle}>
                <AutoAwesomeOutlined sx={{ fontSize: 14 }} />
                <Typography variant="caption" sx={styles.title}>
                    {effects.length > 0 ? `${effects.length} active effect${effects.length === 1 ? '' : 's'}` : 'No active effects'}
                    {spent.length > 0 && ' · '}
                    {spent.length > 0 && `${spent.length} spent abilit${spent.length === 1 ? 'y' : 'ies'}`}
                    {counters.length > 0 && ` · ${counters.length} counter${counters.length === 1 ? '' : 's'} taken`}
                </Typography>
                <ExpandMore sx={styles.expandIcon(open)} />
            </Box>
            <Collapse in={open}>
                <Box component="ul" sx={styles.list}>
                    {effects.map((fx) => (
                        <Typography key={fx.key} component="li" variant="caption" sx={styles.row}>{displayText(fx.text)}</Typography>
                    ))}
                    {counters.map((c) => (
                        <Typography key={c.key} component="li" variant="caption" sx={styles.row}>{displayText(c.text)}</Typography>
                    ))}
                    {spent.map((u) => (
                        <Typography key={u.key} component="li" variant="caption" sx={styles.spentRow}>
                            {u.seat ? `Player ${u.seat} · ` : ''}{displayText(u.text)}
                        </Typography>
                    ))}
                </Box>
            </Collapse>
        </Box>
    );
};

export default ActiveEffects;

// ----------------Styles----------------//
const styles = {
    root: {
        px: 1.5,
        py: 0.5,
        borderBottom: '1px solid rgba(255,255,255,0.08)',
    },
    toggle: {
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        width: '100%',
        p: 0,
        border: 0,
        background: 'none',
        cursor: 'pointer',
        color: 'rgba(200,180,255,0.85)',
        textAlign: 'left',
        '&:hover': { filter: 'brightness(1.15)' },
        '&:focus-visible': { outline: '2px solid var(--selection-blue)', outlineOffset: 2 },
    },
    title: {
        flex: 1,
    },
    expandIcon: (open: boolean) => ({
        fontSize: 16,
        transition: 'transform 0.15s',
        transform: open ? 'rotate(180deg)' : 'none',
    }),
    list: {
        m: 0,
        mt: 0.25,
        pl: 1.5,
        maxHeight: 140,
        overflowY: 'auto',
    },
    row: {
        display: 'list-item',
        color: 'rgba(255,255,255,0.75)',
    },
    spentRow: {
        display: 'list-item',
        color: 'rgba(255,255,255,0.5)',
    },
    none: {
        display: 'block',
        color: 'rgba(255,255,255,0.45)',
    },
};
