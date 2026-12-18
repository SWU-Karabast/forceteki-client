import React from 'react';
import { Box, Popover } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { keyframes } from '@mui/system';
import { ICardData } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import RichText from '@/app/_components/_sharedcomponents/RichText/RichText';
import { isPassedPlotCard, PLOT_PASSED_OPACITY } from '@/app/_components/_sharedcomponents/PlotReveal/plotRevealUtils';
import { IPlotRevealBadgeProps, IPlotRevealHighlightProps, IPlotRevealPreviewProps } from '@/app/_components/Gameboard/GameboardTypes';
import { s3CardImageURL } from '@/app/_utils/s3Utils';
import { useCardImageLocale } from '@/app/_contexts/CardImageLocale.context';

/**
 * The resources a player has revealed to play using Plot, for as long as they stay revealed: the server marks each
 * `revealedForPlot`, and sends it face up to everyone. The ones passed on stay until the leader's deploy is done.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const cardsRevealedForPlot = (gameState: any, playerId: string): ICardData[] =>
    (gameState?.players?.[playerId]?.cardPiles?.resources ?? []).filter((card: ICardData) => card.revealedForPlot);

const appear = keyframes`
    0% { scale: 0; }
    60% { scale: 1.15; }
    100% { scale: 1; }
`;

/** A glow in `color` that swells and fades */
const pulse = (color: string) => keyframes`
    0%, 100% { box-shadow: 0 0 6px 1px ${alpha(color, 0.45)}; }
    50% { box-shadow: 0 0 12px 3px ${alpha(color, 0.8)}; }
`;

/**
 * Over a resource count while any of its cards is revealed for Plot. It glows while one of them can still be played,
 * and only outlines the count once the rest have been passed on.
 */
export const PlotRevealHighlight: React.FC<IPlotRevealHighlightProps> = ({ anyPending }) => {
    const keywordColor = useTheme().palette.keyword.main;

    // ----------------Styles----------------//
    const styles = {
        highlight: {
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            pointerEvents: 'none',
            border: `2px solid ${anyPending ? keywordColor : alpha(keywordColor, PLOT_PASSED_OPACITY)}`,
            background: anyPending ? alpha(keywordColor, 0.12) : 'transparent',
            animation: anyPending ? `${pulse(keywordColor)} 2.4s ease-in-out infinite` : 'none',
            '@media (prefers-reduced-motion: reduce)': {
                animation: 'none',
                boxShadow: anyPending ? `0 0 8px 2px ${alpha(keywordColor, 0.6)}` : 'none',
            },
        },
    };

    return <Box sx={styles.highlight} />;
};

/**
 * On the top edge of the resource count: how many of its cards revealed for Plot can still be played. It sits on the
 * border, not beside the count, because a full hand reaches all the way to the count.
 */
export const PlotRevealBadge: React.FC<IPlotRevealBadgeProps> = ({ cards }) => {
    const keywordColor = useTheme().palette.keyword.main;
    const pendingCount = cards.filter((card) => !isPassedPlotCard(card)).length;
    const passedCount = cards.length - pendingCount;

    // ----------------Styles----------------//
    const styles = {
        badge: {
            typography: 'body2',
            fontWeight: 700,
            position: 'absolute',
            left: '50%',
            top: 0,
            translate: '-50% -60%',
            zIndex: 3,
            display: 'flex',
            alignItems: 'baseline',
            gap: '0.25rem',
            padding: '0 0.45rem',
            borderRadius: '20px',
            border: `1.5px solid ${pendingCount > 0 ? keywordColor : alpha(keywordColor, PLOT_PASSED_OPACITY)}`,
            backgroundColor: 'rgb(15, 12, 6)',
            color: 'white',
            whiteSpace: 'nowrap',
            userSelect: 'none',
            animation: `${appear} 0.4s ease-out`,
            '@media (prefers-reduced-motion: reduce)': {
                animation: 'none',
            },
            // the border alone carries the dimming: text at this size has to stay readable
            '& > *': { opacity: pendingCount > 0 ? 1 : 0.7 },
        },
    };

    return (
        <Box
            sx={styles.badge}
            role="status"
            aria-label={
                `${pendingCount} ${pendingCount === 1 ? 'card' : 'cards'} revealed to play using Plot` +
                (passedCount > 0 ? `, ${passedCount} passed on` : '')
            }
            data-testid="plot-reveal-badge"
        >
            <RichText text="{keyword:plot}" />
            <span>{pendingCount}</span>
        </Box>
    );
};

/**
 * Shown while the pointer rests on a resource count with cards revealed for Plot: those cards, large enough to read,
 * without opening the resources. It takes no clicks, so the count under it still opens the resources.
 */
export const PlotRevealPreview: React.FC<IPlotRevealPreviewProps> = ({ cards, anchorEl, placement }) => {
    const keywordColor = useTheme().palette.keyword.main;
    const locale = useCardImageLocale();
    // the ones that can still be played come first, each group in the order of the resources
    const orderedCards = [...cards].sort((a, b) => Number(isPassedPlotCard(a)) - Number(isPassedPlotCard(b)));

    // ----------------Styles----------------//
    const styles = {
        popover: {
            pointerEvents: 'none',
        },
        paper: {
            mt: placement === 'above' ? '-10px' : 0,
            padding: '0.6rem 0.9rem 0.9rem',
            borderRadius: '12px',
            border: `2px solid ${keywordColor}`,
            background: 'linear-gradient(#0F1F27, #030C13)',
            boxShadow: `0 0 14px 3px ${alpha(keywordColor, 0.45)}`,
            color: 'white',
            maxWidth: '70vw',
        },
        title: {
            typography: 'bodyBold',
            textAlign: 'center',
            marginBottom: '0.5rem',
        },
        cardRow: {
            display: 'flex',
            gap: '0.6rem',
            justifyContent: 'center',
        },
        card: {
            position: 'relative',
            flex: '0 1 14rem',
            minWidth: 0,
            width: '14rem',
        },
        cardImage: {
            display: 'block',
            width: '100%',
            aspectRatio: '1 / 1.4',
            borderRadius: '0.6rem',
        },
        // across the middle of a card that was passed on
        passedLabel: {
            typography: 'h3',
            position: 'absolute',
            top: '50%',
            left: '50%',
            translate: '-50% -50%',
            padding: '0.15rem 0.9rem',
            borderRadius: '20px',
            border: '1.5px solid rgba(255, 255, 255, 0.7)',
            backgroundColor: 'rgba(3, 12, 19, 0.85)',
            color: 'white',
            whiteSpace: 'nowrap',
        },
    };

    return (
        <Popover
            sx={styles.popover}
            open={anchorEl != null && cards.length > 0}
            anchorEl={anchorEl}
            anchorOrigin={{ vertical: placement === 'below' ? 'bottom' : 'top', horizontal: 'left' }}
            transformOrigin={{ vertical: placement === 'below' ? -10 : 'bottom', horizontal: 'left' }}
            disableRestoreFocus
            slotProps={{ paper: { sx: styles.paper } }}
            data-testid="plot-reveal-preview"
        >
            <Box sx={styles.title}>
                <RichText text="Revealed to play using {keyword:plot}" />
            </Box>
            <Box sx={styles.cardRow}>
                {orderedCards.map((card) => (
                    <Box key={card.uuid} sx={styles.card} data-plot-reveal={card.revealedForPlot}>
                        <Box
                            component="img"
                            src={s3CardImageURL(card, locale)}
                            alt={card.name ?? ''}
                            sx={{ ...styles.cardImage, opacity: isPassedPlotCard(card) ? PLOT_PASSED_OPACITY : 1 }}
                        />
                        {isPassedPlotCard(card) && <Box sx={styles.passedLabel}>Passed</Box>}
                    </Box>
                ))}
            </Box>
        </Popover>
    );
};
