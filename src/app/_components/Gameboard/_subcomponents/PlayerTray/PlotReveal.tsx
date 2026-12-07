import React from 'react';
import { Box, Popover } from '@mui/material';
import { keyframes } from '@mui/system';
import { ICardData } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import RichText from '@/app/_components/_sharedcomponents/RichText/RichText';
import { s3CardImageURL } from '@/app/_utils/s3Utils';
import { useCardImageLocale } from '@/app/_contexts/CardImageLocale.context';
import { PlotRevealStatus } from '@/app/_constants/constants';

/** The colour keyword names are printed in, used for everything that marks a card as revealed for Plot */
const PLOT_COLOR = '#e4951e';
const plotColor = (alpha: number) => `rgba(228, 149, 30, ${alpha})`;

/** How strongly a card that was passed on is drawn, next to one that can still be played */
const PASSED_OPACITY = 0.45;

/**
 * The resources a player has revealed to play using Plot, for as long as they stay revealed: the server marks each
 * `revealedForPlot`, and sends it face up to everyone. The ones passed on stay until the leader's deploy is done.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const cardsRevealedForPlot = (gameState: any, playerId: string): ICardData[] =>
    (gameState?.players?.[playerId]?.cardPiles?.resources ?? []).filter((card: ICardData) => card.revealedForPlot);

/** Whether a card revealed for Plot was passed on, so can no longer be played off this deploy */
export const isPassedPlotCard = (card: ICardData): boolean => card.revealedForPlot === PlotRevealStatus.Passed;

const appear = keyframes`
    0% { scale: 0; }
    60% { scale: 1.15; }
    100% { scale: 1; }
`;

const pulse = keyframes`
    0%, 100% { box-shadow: 0 0 6px 1px ${plotColor(0.45)}; }
    50% { box-shadow: 0 0 12px 3px ${plotColor(0.8)}; }
`;

/**
 * What the resource count looks like while any of its cards is revealed for Plot. It glows while one of them can
 * still be played, and is only outlined once the rest have been passed on.
 */
export const plotRevealTileSx = (anyPending: boolean) => ({
    border: `2px solid ${anyPending ? PLOT_COLOR : plotColor(PASSED_OPACITY)}`,
    background: anyPending ? plotColor(0.12) : 'transparent',
    animation: anyPending ? `${pulse} 2.4s ease-in-out infinite` : 'none',
    '@media (prefers-reduced-motion: reduce)': {
        animation: 'none',
        boxShadow: anyPending ? `0 0 8px 2px ${plotColor(0.6)}` : 'none',
    },
});

const plotLabel = <RichText text="{keyword:plot}" />;

/**
 * On the top edge of the resource count: how many of its cards revealed for Plot can still be played. It sits on the
 * border, not beside the count, because a full hand reaches all the way to the count.
 */
export const PlotRevealBadge: React.FC<{ cards: ICardData[] }> = ({ cards }) => {
    const pendingCount = cards.filter((card) => !isPassedPlotCard(card)).length;
    const passedCount = cards.length - pendingCount;

    return (
        <Box
            sx={{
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
                border: `1.5px solid ${pendingCount > 0 ? PLOT_COLOR : plotColor(PASSED_OPACITY)}`,
                backgroundColor: 'rgb(15, 12, 6)',
                color: 'white',
                fontWeight: 700,
                fontSize: '0.8rem',
                lineHeight: 1.4,
                whiteSpace: 'nowrap',
                userSelect: 'none',
                animation: `${appear} 0.4s ease-out`,
                '@media (prefers-reduced-motion: reduce)': {
                    animation: 'none',
                },
                // the border alone carries the dimming: text at this size has to stay readable
                '& > *': { opacity: pendingCount > 0 ? 1 : 0.7 },
            }}
            role="status"
            aria-label={
                `${pendingCount} ${pendingCount === 1 ? 'card' : 'cards'} revealed to play using Plot` +
                (passedCount > 0 ? `, ${passedCount} passed on` : '')
            }
            data-testid="plot-reveal-badge"
        >
            {plotLabel}
            <span>{pendingCount}</span>
        </Box>
    );
};

/**
 * Shown while the pointer rests on a resource count with cards revealed for Plot: those cards, large enough to read,
 * without opening the resources. It takes no clicks, so the count under it still opens the resources.
 */
export const PlotRevealPreview: React.FC<{ cards: ICardData[]; anchorEl: HTMLElement | null; placement: 'above' | 'below' }> = ({
    cards,
    anchorEl,
    placement,
}) => {
    const locale = useCardImageLocale();
    // the ones that can still be played come first, each group in the order of the resources
    const orderedCards = [...cards].sort((a, b) => Number(isPassedPlotCard(a)) - Number(isPassedPlotCard(b)));

    return (
        <Popover
            sx={{ pointerEvents: 'none' }}
            open={anchorEl != null && cards.length > 0}
            anchorEl={anchorEl}
            anchorOrigin={{ vertical: placement === 'below' ? 'bottom' : 'top', horizontal: 'left' }}
            transformOrigin={{ vertical: placement === 'below' ? -10 : 'bottom', horizontal: 'left' }}
            disableRestoreFocus
            slotProps={{
                paper: {
                    sx: {
                        mt: placement === 'above' ? '-10px' : 0,
                        padding: '0.6rem 0.9rem 0.9rem',
                        borderRadius: '12px',
                        border: `2px solid ${PLOT_COLOR}`,
                        background: 'linear-gradient(#0F1F27, #030C13)',
                        boxShadow: `0 0 14px 3px ${plotColor(0.45)}`,
                        color: 'white',
                        maxWidth: '70vw',
                    },
                },
            }}
            data-testid="plot-reveal-preview"
        >
            <Box sx={{ fontSize: '1rem', fontWeight: 600, textAlign: 'center', marginBottom: '0.5rem' }}>
                <RichText text="Revealed to play using {keyword:plot}" />
            </Box>
            <Box sx={{ display: 'flex', gap: '0.6rem', justifyContent: 'center' }}>
                {orderedCards.map((card) => (
                    <Box
                        key={card.uuid}
                        sx={{ position: 'relative', flex: '0 1 14rem', minWidth: 0, width: '14rem' }}
                        data-plot-reveal={card.revealedForPlot}
                    >
                        <Box
                            component="img"
                            src={s3CardImageURL(card, locale)}
                            alt={card.name ?? ''}
                            sx={{
                                display: 'block',
                                width: '100%',
                                aspectRatio: '1 / 1.4',
                                borderRadius: '0.6rem',
                                opacity: isPassedPlotCard(card) ? PASSED_OPACITY : 1,
                            }}
                        />
                        {isPassedPlotCard(card) && <PassedLabel />}
                    </Box>
                ))}
            </Box>
        </Popover>
    );
};

/** Across the middle of a card in the hover preview that was passed on */
const PassedLabel: React.FC = () => (
    <Box
        sx={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            translate: '-50% -50%',
            padding: '0.15rem 0.9rem',
            borderRadius: '20px',
            border: '1.5px solid rgba(255, 255, 255, 0.7)',
            backgroundColor: 'rgba(3, 12, 19, 0.85)',
            color: 'white',
            fontSize: '1.1rem',
            fontWeight: 700,
            whiteSpace: 'nowrap',
        }}
    >
        Passed
    </Box>
);

/** Around a card in the resources popup that is revealed for Plot: lit while it can still be played, outlined once passed on */
export const plotRevealedCardSx = (card: ICardData) => ({
    position: 'relative',
    borderRadius: '0.5rem',
    boxShadow: isPassedPlotCard(card)
        ? `0 0 0 2px ${plotColor(PASSED_OPACITY)}`
        : `0 0 0 2px ${PLOT_COLOR}, 0 0 10px 4px ${plotColor(0.65)}`,
    // the tag stays at full strength so it can be read; only the card under it is dimmed
    '& > :not([data-plot-tag])': { opacity: isPassedPlotCard(card) ? PASSED_OPACITY : 1 },
});

/** The tag on a card in the resources popup that is revealed for Plot */
export const PlotRevealedTag: React.FC<{ card: ICardData }> = ({ card }) => (
    <Box
        data-plot-tag
        sx={{
            position: 'absolute',
            top: 0,
            left: '50%',
            translate: '-50% -55%',
            zIndex: 2,
            padding: '0 0.5rem',
            borderRadius: '10px',
            backgroundColor: 'rgb(15, 12, 6)',
            border: `1.5px solid ${isPassedPlotCard(card) ? plotColor(PASSED_OPACITY) : PLOT_COLOR}`,
            color: 'rgba(255, 255, 255, 0.8)',
            fontSize: '0.8rem',
            fontWeight: 700,
            lineHeight: 1.45,
            whiteSpace: 'nowrap',
            userSelect: 'none',
            pointerEvents: 'none',
        }}
    >
        {isPassedPlotCard(card) ? 'Passed' : plotLabel}
    </Box>
);
