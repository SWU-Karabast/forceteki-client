import React from 'react';
import { Box } from '@mui/material';
import { StoredDeck } from '@/app/_components/_sharedcomponents/Cards/CardTypes';

interface ISelectedDeckLabelProps {
    decks: StoredDeck[];
    deckID: string;
}

/** A leader card's outline: a landscape card with rounded corners, at (x, y) in the icon's 24 x 16 box. */
const LeaderOutline = ({ x, y }: { x: number; y: number }) => (
    <rect x={x} y={y} width="15" height="10.5" rx="2" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.5" />
);

/**
 * The selected deck as a closed deck picker shows it: a small grey icon for its leaders, one card or two, then its name.
 * The open list goes without the icon, as it only offers decks that fit the format, so every deck would have the same one.
 */
const SelectedDeckLabel: React.FC<ISelectedDeckLabelProps> = ({ decks, deckID }) => {
    const deck = decks.find((savedDeck) => savedDeck.deckID === deckID);
    if (!deck) {
        return null;
    }

    const hasTwoLeaders = !!deck.secondLeader;

    return (
        <Box component="span" sx={styles.label}>
            <Box component="svg" viewBox="0 0 24 16" sx={styles.icon} role="img" aria-label={hasTwoLeaders ? 'Two leaders' : 'One leader'}>
                {hasTwoLeaders ? (
                    <>
                        <LeaderOutline x={1} y={1} />
                        <LeaderOutline x={8} y={4.5} />
                    </>
                ) : (
                    <LeaderOutline x={4.5} y={2.75} />
                )}
            </Box>
            <Box component="span" sx={styles.name}>
                {deck.favourite ? '★ ' : ''}{deck.name}
            </Box>
        </Box>
    );
};

// ----------------Styles----------------//

const styles = {
    label: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.5em',
        minWidth: 0,
        maxWidth: '100%', // so a long name ends in "…" instead of running under the closed picker's arrow
    },
    icon: {
        flexShrink: 0,
        width: '1.5em',
        height: '1em',
        color: 'rgba(255, 255, 255, 0.5)',
    },
    name: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
};

export default SelectedDeckLabel;
