import React from 'react';
import { Box, SxProps, Theme } from '@mui/material';
import FauxSunsIcon from '/public/faux_suns.svg';
import { FormatTagLabels, SwuGameFormat } from '@/app/_constants/constants';
import { extendSx } from '@/app/_utils/utils';

interface ITwinSunsDeckTagProps {
    sx?: SxProps<Theme>;
}

/**
 * Marks a deck that has two leaders, so it can only be played in 1v1 Twin Suns.
 * Drawn like the format tag a 1v1 Twin Suns lobby shows on the home page.
 */
const TwinSunsDeckTag: React.FC<ITwinSunsDeckTagProps> = ({ sx }) => {
    return (
        <Box sx={extendSx(styles.tag, sx)}>
            <FauxSunsIcon style={styles.icon} />
            {FormatTagLabels[SwuGameFormat.FauxSuns]}
        </Box>
    );
};

// ----------------Styles----------------//
const styles = {
    tag: {
        padding: '4px 10px',
        borderRadius: '15px',
        fontSize: '0.75rem',
        fontWeight: '500',
        lineHeight: 1.3,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        width: 'fit-content',
        whiteSpace: 'nowrap',
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        border: '1px solid #5c9dff',
        color: '#5c9dff',
        boxShadow: '0 0 5px #5c9dff',
    },
    icon: {
        height: '1em', // scales with the tag's font size
        width: 'auto',
    },
};

export default TwinSunsDeckTag;
