import React, { useRef, useState } from 'react';
import { Card, CardContent, Box, Typography } from '@mui/material';
import Image from 'next/image';
import { s3TokenImageURL } from '@/app/_utils/s3Utils';
import { debugBorder } from '@/app/_utils/debug';
import { IResourcesProps } from '@/app/_components/Gameboard/GameboardTypes';
import { useGame } from '@/app/_contexts/Game.context';
import { usePopup } from '@/app/_contexts/Popup.context';
import { PopupSource } from '@/app/_components/_sharedcomponents/Popup/Popup.types';
import useScreenOrientation from '@/app/_utils/useScreenOrientation';
import { keyframes } from '@mui/system';
import { OpponentResourceChoice } from '@/app/_constants/constants';
import { isPassedPlotCard } from '@/app/_components/_sharedcomponents/PlotReveal/plotRevealUtils';
import { cardsRevealedForPlot, PlotRevealBadge, PlotRevealHighlight, PlotRevealPreview } from './PlotReveal';

const badgeAppear = keyframes`
    0% {
        scale: 0;
    }
    60% {
        scale: 1.25;
    }
    100% {
        scale: 1;
    }
`;

const Resources: React.FC<IResourcesProps> = ({
    trayPlayer
}) => {
    const { gameState, connectedPlayer } = useGame();
    const { togglePopup, popups } = usePopup();
    const containerRef = useRef<HTMLDivElement>(null);
    const { isPortrait } = useScreenOrientation();

    const availableResources = gameState.players[trayPlayer].availableResources;
    const totalResources = gameState.players[trayPlayer].cardPiles.resources.length;
    const selectableResource = gameState.players[trayPlayer].cardPiles.resources.some((item: { selectable: boolean }) => item.selectable === true);
    // In the regroup phase's resource step the opponent's card stays in their hand until both players have chosen, so
    // their count has not gone up yet. The player waiting on them is shown that it is about to.
    const opponentResourcePending = trayPlayer !== connectedPlayer &&
        gameState.players[connectedPlayer]?.promptState?.opponentResourceChoice === OpponentResourceChoice.Resourced;
    // While a player has cards revealed to play using Plot, their resource count is marked for everyone watching
    const plotCards = cardsRevealedForPlot(gameState, trayPlayer);
    const anyPlotCardPending = plotCards.some((card) => !isPassedPlotCard(card));
    // resting the pointer on the count previews the revealed cards (after a moment, so passing over it shows nothing).
    // The pointer is tracked whether or not any card is revealed yet, so cards revealed while it rests there show too.
    const [plotPreviewAnchor, setPlotPreviewAnchor] = useState<HTMLElement | null>(null);
    const plotPreviewTimeout = useRef<number | undefined>(undefined);
    const openPlotPreview = () => {
        plotPreviewTimeout.current = window.setTimeout(() => setPlotPreviewAnchor(containerRef.current), 200);
    };
    const closePlotPreview = () => {
        window.clearTimeout(plotPreviewTimeout.current);
        setPlotPreviewAnchor(null);
    };

    const handleResourceToggle = () => {
        const playerName = connectedPlayer != trayPlayer ? 'Your Opponent\'s' : 'Your';
        const existingPopup = popups.find(popup => popup.uuid === `${trayPlayer}-resources`);

        if (existingPopup && existingPopup.source === PopupSource.PromptState) {
            // TODO: allow game propt to be toggled
            // const { type, ...restData } = existingPopup
            // togglePopup(type, {
            //     ...restData
            // });
        } else {
            togglePopup('pile', {
                uuid: `${trayPlayer}-resources`,
                title: `${playerName} Resources`,
                cards: gameState?.players[trayPlayer]?.cardPiles['resources'],
                source: PopupSource.User,
                buttons: null
            })
        }
    }

    // ------------------------STYLES------------------------//
    const styles = {
        cardStyle: {
            width: '100%', // Fill parent container width
            height: 'auto', // Auto height instead of maxHeight
            minHeight: 'fit-content',
            background: selectableResource ? 'rgba(114, 249, 121, 0.08)' : 'transparent',
            display: 'flex',
            position: 'relative',
            borderRadius: '5px',
            justifyContent: 'center',
            alignItems: 'center',
            transition: 'background-color 0.3s ease',
            padding: '0.5rem 0.4rem', // Further reduced padding
            overflow: 'visible',
            cursor: 'pointer',
            border: selectableResource ? '2px solid var(--selection-green)' : 'none',
            ...(!selectableResource && debugBorder('purple')),
            '&:hover': {
                background:
                    trayPlayer === connectedPlayer
                        ? 'rgba(255, 255, 255, 0.1)'
                        : 'rgba(0, 0, 0, 0.4)',
            },
        },
        
        imageStyle: {
            width: 'clamp(1.0em, 0.55rem + 0.6vw, 1.4em)',
            height: 'auto',
            aspectRatio: '1 / 1.4',
            margin: '0 0.5rem 0 0',
            alignSelf: isPortrait ? 'auto' : 'center',
        },
        boxStyle: {
            ...debugBorder('green'),
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            flexDirection: 'row',
            position: 'relative', 
            zIndex: 1, 
        },
        availableResourcesText: {
            fontWeight: '600',
            fontSize: isPortrait ? 'clamp(1.1rem, 0.65rem + 1.0vw, 1.8rem)' :
                'clamp(1.1rem, 0.50rem + 1.0vw, 1.8rem)',
            color: 'white',
        },
        totalResourcesText: {
            fontWeight: '600',
            fontSize: isPortrait ? 'clamp(1.1rem, 0.65rem + 1.0vw, 1.8rem)' :
                'clamp(1.1rem, 0.50rem + 1.0vw, 1.8rem)',
            color: 'white',
        },
        // beside the count rather than over it, so the count stays readable at every screen size
        pendingResourceBadge: {
            position: 'absolute',
            left: 'calc(100% + 0.25rem)',
            top: '50%',
            translate: '0 -50%',
            zIndex: 3,
            minWidth: '1.7rem',
            padding: '0 0.4rem',
            borderRadius: '20px',
            border: '2px solid var(--initiative-red)',
            backgroundColor: 'var(--initiative-red)',
            color: 'black',
            fontWeight: 700,
            fontSize: '0.85rem',
            lineHeight: 1.5,
            textAlign: 'center',
            userSelect: 'none',
            animation: `${badgeAppear} 0.4s ease-out`,
            '@media (prefers-reduced-motion: reduce)': {
                animation: 'none',
            },
        },
        resourceBorderLeft: {
            background: `
            url('border-res-lb.svg') no-repeat left bottom`,
            backgroundSize: 'auto 100%',
            mixBlendMode: 'soft-light',
            opacity: 0.3,
            width: '100%',
            height: '100%',
            position: 'absolute',
            pointerEvents: 'none', 
            zIndex: 2,
        },
        resourceBorderRight: {
            background: `
            url('border-res-rb.svg') no-repeat right bottom`,
            backgroundSize: 'auto 100%',
            mixBlendMode: 'soft-light',
            opacity: 0.3,
            width: '100%',
            height: '100%',
            position: 'absolute',
            pointerEvents: 'none',
            zIndex: 2,
        },
    };



    return (
        <Card
            ref={containerRef}
            sx={styles.cardStyle}
            onClick={() => {
                closePlotPreview();
                handleResourceToggle();
            }}
            onMouseEnter={openPlotPreview}
            onMouseLeave={closePlotPreview}
            elevation={0}
        >
            {/* the green outline of a resource that can be selected takes the place of this one */}
            {!selectableResource && plotCards.length > 0 && <PlotRevealHighlight anyPending={anyPlotCardPending} />}
            <Box sx={styles.resourceBorderRight} />
            <Box sx={styles.resourceBorderLeft} />
            {opponentResourcePending && (
                <Box
                    sx={styles.pendingResourceBadge}
                    role="status"
                    aria-label="Initiative player is about to gain a resource"
                    data-testid="opponent-pending-resource"
                >
                    +1
                </Box>
            )}
            {plotCards.length > 0 && <PlotRevealBadge cards={plotCards} />}
            <PlotRevealPreview
                cards={plotCards}
                anchorEl={plotPreviewAnchor}
                placement={trayPlayer === connectedPlayer ? 'above' : 'below'}
            />

            <CardContent sx={{ display: 'flex' }}>
                <Box sx={styles.boxStyle}>
                    <Image
                        src={s3TokenImageURL('resource-icon')}
                        alt="Resource Icon"
                        style={styles.imageStyle}
                        height={72}
                        width={54}
                    />
                    <Typography sx={styles.availableResourcesText}>
                        {availableResources}/
                        <Typography component={'span'} sx={styles.totalResourcesText}>{totalResources}</Typography>
                    </Typography>
                </Box>
            </CardContent>
        </Card>
    );
};

export default Resources;
