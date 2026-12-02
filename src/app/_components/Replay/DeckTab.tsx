'use client';
import React, { useState } from 'react';
import { Box, Typography, Tooltip } from '@mui/material';
import { VisibilityOffOutlined, VisibilityOutlined } from '@mui/icons-material';
import { useReplay } from '@/app/_contexts/Replay.context';
import { displayText } from '@/app/_utils/displayText';
import type { DeckCount } from '@/app/_utils/swupgnDeck';
import SeekRow from './SeekRow';
import type { ISeatDeckProps } from './ReplayTypes';

/**
 * What the file says about each deck at this step (swupgnDeck).
 *
 * A complete deck list minus the seat's cards on the board is what is still in the deck:
 * exact, from this one board. A list that is not complete (the other seat's in a perspective
 * file, both in a public one) is only the cards the file has shown, and is listed as that.
 *
 * The upcoming draws are shown only where the file records them: a full record whose writer
 * wrote each deck's order at every step. Where it did not, the file may still say what was put
 * on top of a deck or at its bottom (its `deck` blocks, until a shuffle), and those cards are
 * listed as known. Both sit behind a toggle: knowing the next draw is the point when you are
 * studying a decision, and a spoiler when you are just watching.
 */
const PEEK = 5;

const WHY_NO_ORDER: Record<'not-full' | 'not-recorded', string> = {
    'not-full': 'Next draws: not in this view. Only a full record can hold the order of a deck.',
    'not-recorded': 'Next draws: not recorded. This file does not hold the order of the deck.',
};

const SeatDeck: React.FC<ISeatDeckProps> = ({ seat, name, reveal }) => {
    const { deckNow, names } = useReplay();
    const deck = deckNow[seat];
    const byName = (rows: DeckCount[]) => [...rows].sort((a, b) => names.nameOf(a.cardId).localeCompare(names.nameOf(b.cardId)));
    const left = deck.deckCount;

    return (
        <Box sx={styles.seat}>
            <Typography variant="subtitle2" sx={styles.seatName}>{name}</Typography>
            {left !== undefined && (
                <Typography variant="caption" sx={styles.cardsLeft}>
                    {left} card{left === 1 ? '' : 's'} left
                </Typography>
            )}
            {left === 0 && (
                <Typography variant="caption" sx={styles.empty}>
                    Deck empty
                </Typography>
            )}

            {deck.next && deck.next.length > 0 && (
                <Typography variant="caption" sx={styles.nextHeading}>
                    Next {Math.min(PEEK, deck.next.length)}
                </Typography>
            )}
            {/* Hidden draws leave the DOM entirely: a blurred name is still read aloud and
                still found by find-in-page, which is no spoiler protection at all. */}
            {deck.next?.slice(0, PEEK).map((cardId, i) => (
                <Typography key={`${cardId}-${i}`} variant="caption" sx={styles.nextCard(reveal)}>
                    {i + 1}. {reveal ? displayText(names.nameOf(cardId)) : '· · · · ·'}
                </Typography>
            ))}
            {!deck.next && deck.orderUnknown && left !== 0 && (
                <Typography variant="caption" sx={styles.shuffled}>
                    {WHY_NO_ORDER[deck.orderUnknown]}
                </Typography>
            )}
            {deck.knownTop && (
                <>
                    <Typography variant="caption" sx={styles.nextHeading} title="Cards the file shows being put on top of this deck since it was last shuffled">
                        Known on top
                    </Typography>
                    {deck.knownTop.slice(0, PEEK).map((cardId, i) => (
                        <Typography key={`top-${cardId}-${i}`} variant="caption" sx={styles.nextCard(reveal)}>
                            {i + 1}. {reveal ? displayText(names.nameOf(cardId)) : '· · · · ·'}
                        </Typography>
                    ))}
                </>
            )}
            {deck.knownBottom && (
                <>
                    <Typography variant="caption" sx={styles.nextHeading} title="Cards the file shows being put at the bottom of this deck since it was last shuffled. The last one listed is the bottom card.">
                        Known at the bottom
                    </Typography>
                    {deck.knownBottom.slice(-PEEK).map((cardId, i) => (
                        <Typography key={`bottom-${cardId}-${i}`} variant="caption" sx={styles.nextCard(reveal)}>
                            {reveal ? displayText(names.nameOf(cardId)) : '· · · · ·'}
                        </Typography>
                    ))}
                </>
            )}

            {deck.remaining && (
                <>
                    <Typography variant="caption" sx={styles.stillHeading}>
                        Still in deck
                    </Typography>
                    {byName(deck.remaining).map(({ cardId, count }) => (
                        <Box key={cardId} sx={styles.stillRow}>
                            <Typography variant="caption" sx={styles.stillName}>
                                {count > 1 ? `${count}× ` : ''}{displayText(names.nameOf(cardId))}
                            </Typography>
                        </Box>
                    ))}
                    {!!deck.drift && (
                        <Typography variant="caption" role="note" sx={styles.drift}>
                            {deck.drift > 0
                                ? `This list holds ${deck.drift} more ${deck.drift === 1 ? 'card' : 'cards'} than the deck does. The file names some cards by one id in its deck list and another on the board, so they could not be taken off the list.`
                                : `This list holds ${-deck.drift} fewer ${deck.drift === -1 ? 'card' : 'cards'} than the deck does: the deck list and the board do not agree.`}
                        </Typography>
                    )}
                </>
            )}
            {deck.seen && (
                <>
                    <Typography variant="caption" sx={styles.stillHeading}>
                        Shown from this deck
                    </Typography>
                    {deck.seen.length === 0 && (
                        <Typography variant="caption" sx={styles.shuffled}>Nothing yet.</Typography>
                    )}
                    {deck.seen.map((cardId) => (
                        <Box key={cardId} sx={styles.stillRow}>
                            <Typography variant="caption" sx={styles.stillName}>{displayText(names.nameOf(cardId))}</Typography>
                        </Box>
                    ))}
                </>
            )}
            {deck.sideboard && (
                <>
                    <Typography variant="caption" sx={styles.stillHeading}>
                        Sideboard
                    </Typography>
                    {byName(deck.sideboard).map(({ cardId, count }) => (
                        <Box key={cardId} sx={styles.stillRow}>
                            <Typography variant="caption" sx={styles.stillName}>
                                {count > 1 ? `${count}× ` : ''}{displayText(names.nameOf(cardId))}
                            </Typography>
                        </Box>
                    ))}
                </>
            )}
        </Box>
    );
};

const DeckTab: React.FC = () => {
    const { header, deckNow } = useReplay();
    const [reveal, setReveal] = useState(false);
    const hasOrder = !!deckNow[1].next || !!deckNow[2].next;
    const hasKnown = ([1, 2] as const).some((seat) => !!deckNow[seat].knownTop || !!deckNow[seat].knownBottom);
    const partial = !deckNow[1].complete || !deckNow[2].complete;

    return (
        <Box sx={styles.container}>
            {(hasOrder || hasKnown) && (
                <Tooltip title={hasOrder
                    ? 'The file records the order of each deck at every step, so the upcoming draws are the file\'s own'
                    : 'The file shows these cards being put on top of a deck or at its bottom. They stay known until the deck is shuffled.'}
                >
                    <SeekRow
                        onClick={() => setReveal((r) => !r)}
                        pressed={reveal}
                        label={reveal ? 'Hide upcoming draws' : 'Reveal upcoming draws'}
                        sx={styles.revealToggle(reveal)}
                    >
                        {reveal ? <VisibilityOutlined sx={{ fontSize: 16 }} /> : <VisibilityOffOutlined sx={{ fontSize: 16 }} />}
                        <Typography variant="caption">{reveal ? 'Upcoming draws shown' : 'Reveal upcoming draws'}</Typography>
                    </SeekRow>
                </Tooltip>
            )}
            <Box sx={styles.seats}>
                <SeatDeck seat={1} name={displayText(header.P1) || 'Player 1'} reveal={reveal} />
                <SeatDeck seat={2} name={displayText(header.P2) || 'Player 2'} reveal={reveal} />
            </Box>
            <Typography variant="caption" sx={styles.footnote}>
                Deck counts are the board&apos;s own. A full deck list is the list minus that seat&apos;s cards on the board.
                {partial ? ' A deck this view does not hold in full is shown as the cards the file has revealed from it, with no counts: one copy can be seen twice.' : ''}
            </Typography>
        </Box>
    );
};

export default DeckTab;

// ----------------Styles----------------//
const styles = {
    container: {
        p: 1.5,
    },
    seat: {
        flex: 1,
        minWidth: 0,
    },
    seatName: {
        color: 'white',
        fontWeight: 700,
    },
    cardsLeft: {
        color: 'var(--initiative-blue)',
        fontWeight: 700,
    },
    nextHeading: {
        color: 'rgba(255,255,255,0.6)',
        display: 'block',
        mt: 1,
        fontWeight: 600,
    },
    shuffled: {
        color: 'rgba(255,255,255,0.6)',
        display: 'block',
        mt: 1,
    },
    nextCard: (reveal: boolean) => ({
        display: 'block',
        color: reveal ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.3)',
    }),
    empty: {
        color: 'rgba(255,120,120,0.9)',
        display: 'block',
    },
    stillHeading: {
        color: 'rgba(255,255,255,0.6)',
        display: 'block',
        mt: 1.5,
        fontWeight: 600,
    },
    stillRow: {
        display: 'flex',
        justifyContent: 'space-between',
        gap: 1,
    },
    stillName: {
        color: 'rgba(255,255,255,0.7)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    drift: {
        color: 'rgba(255,200,87,0.9)',
        display: 'block',
        mt: 1,
    },
    revealToggle: (reveal: boolean) => ({
        display: 'inline-flex', alignItems: 'center', gap: 0.5, mb: 1.5,
        color: reveal ? 'var(--initiative-blue)' : 'rgba(255,255,255,0.6)',
        '&:hover': { color: 'white' },
        '&:focus-visible': { outline: '2px solid var(--selection-blue)', outlineOffset: 2 },
    }),
    seats: {
        display: 'flex',
        gap: 3,
    },
    footnote: {
        color: 'rgba(255,255,255,0.35)',
        display: 'block',
        mt: 2,
    },
};
