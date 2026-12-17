import React from 'react';
import { Box } from '@mui/material';
import { StoredDeck } from '@/app/_components/_sharedcomponents/Cards/CardTypes';

interface ISavedDeckOptionProps {
    deck: Pick<StoredDeck, 'name' | 'favourite' | 'secondLeader'>;
}

/** A leader card's outline: a landscape card with rounded corners, at (x, y) in the icon's 24 x 16 box. */
const LeaderOutline = ({ x, y }: { x: number; y: number }) => (
    <rect x={x} y={y} width="15" height="10.5" rx="2" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.5" />
);

/**
 * A saved deck as a deck picker lists it: a small grey icon for its leaders, one card or two, then its name. The icon
 * shows why the list changes with the format, since a 1v1 Twin Suns deck has two leaders and the others have one.
 */
const SavedDeckOption: React.FC<ISavedDeckOptionProps> = ({ deck }) => {
    const hasTwoLeaders = !!deck.secondLeader;

    return (
        <Box component="span" sx={styles.option}>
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
    option: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.5em',
        minWidth: 0,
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

export default SavedDeckOption;
