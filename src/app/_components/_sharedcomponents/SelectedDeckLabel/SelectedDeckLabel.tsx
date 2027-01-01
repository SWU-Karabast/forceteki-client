import React from 'react';
import { Box } from '@mui/material';
import OneLeaderIcon from '/public/deck_one_leader.svg';
import TwoLeadersIcon from '/public/deck_two_leaders.svg';
import { StoredDeck } from '@/app/_components/_sharedcomponents/Cards/CardTypes';

interface ISelectedDeckLabelProps {
    decks: StoredDeck[];
    deckID: string;
}

/**
 * The selected deck as a closed deck picker shows it: a small grey icon for its leaders, one card or two, then its name.
 * The open list goes without the icon, as it only offers decks that fit the format, so every deck would have the same one.
 */
const SelectedDeckLabel: React.FC<ISelectedDeckLabelProps> = ({ decks, deckID }) => {
    const deck = decks.find((savedDeck) => savedDeck.deckID === deckID);
    if (!deck) {
        return null;
    }

    const LeadersIcon = deck.secondLeader ? TwoLeadersIcon : OneLeaderIcon;

    return (
        <Box component="span" sx={styles.label}>
            <LeadersIcon style={styles.icon} role="img" aria-label={deck.secondLeader ? 'Two leaders' : 'One leader'} />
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
        verticalAlign: 'top', // so the icon doesn't make the field taller than the ones around it
        minWidth: 0,
        maxWidth: '100%', // so a long name ends in "…" instead of running under the closed picker's arrow
    },
    icon: {
        flexShrink: 0,
        width: '1.875em',
        height: '1.25em',
        color: 'rgba(255, 255, 255, 0.65)',
    },
    name: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
};

export default SelectedDeckLabel;
