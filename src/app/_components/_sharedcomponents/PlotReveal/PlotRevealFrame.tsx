import React from 'react';
import { Box } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import RichText from '@/app/_components/_sharedcomponents/RichText/RichText';
import { IPlotRevealFrameProps } from './PlotReveal.types';
import { isPassedPlotCard, PLOT_PASSED_OPACITY } from './plotRevealUtils';

/**
 * A card in a list of resources, marked while it is revealed for Plot: lit while it can still be played, outlined
 * and dimmed once it is passed on, and tagged either way.
 */
const PlotRevealFrame: React.FC<IPlotRevealFrameProps> = ({ card, children }) => {
    const keywordColor = useTheme().palette.keyword.main;
    const passed = isPassedPlotCard(card);

    // ----------------Styles----------------//
    const styles = {
        revealedCard: {
            position: 'relative',
            borderRadius: '0.5rem',
            boxShadow: passed
                ? `0 0 0 2px ${alpha(keywordColor, PLOT_PASSED_OPACITY)}`
                : `0 0 0 2px ${keywordColor}, 0 0 10px 4px ${alpha(keywordColor, 0.65)}`,
            // the tag stays at full strength so it can be read; only the card under it is dimmed
            '& > :not([data-plot-tag])': { opacity: passed ? PLOT_PASSED_OPACITY : 1 },
        },
        tag: {
            typography: 'body2',
            fontWeight: 700,
            position: 'absolute',
            top: 0,
            left: '50%',
            translate: '-50% -55%',
            zIndex: 2,
            padding: '0 0.5rem',
            borderRadius: '10px',
            backgroundColor: 'rgb(15, 12, 6)',
            border: `1.5px solid ${passed ? alpha(keywordColor, PLOT_PASSED_OPACITY) : keywordColor}`,
            color: 'rgba(255, 255, 255, 0.8)',
            whiteSpace: 'nowrap',
            userSelect: 'none',
            pointerEvents: 'none',
        },
    };

    if (!card.revealedForPlot) {
        return <Box>{children}</Box>;
    }

    return (
        <Box sx={styles.revealedCard} data-plot-reveal={card.revealedForPlot}>
            <Box sx={styles.tag} data-plot-tag>
                {passed ? 'Passed' : <RichText text="{keyword:plot}" />}
            </Box>
            {children}
        </Box>
    );
};

export default PlotRevealFrame;
