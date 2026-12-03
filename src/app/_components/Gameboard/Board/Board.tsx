import React from 'react';
import { Typography, Box, useMediaQuery } from '@mui/material';
import { debugBorder } from '@/app/_utils/debug';
import UnitsBoard from '../_subcomponents/UnitsBoard';
import { IBoardProps } from '@/app/_components/Gameboard/GameboardTypes';
import { useGame } from '@/app/_contexts/Game.context';
import LeaderBaseCard from '@/app/_components/_sharedcomponents/Cards/LeaderBaseCard';
import { ICardData, LeaderBaseCardStyle } from '../../_sharedcomponents/Cards/CardTypes';
import useScreenOrientation from '@/app/_utils/useScreenOrientation';
import OngoingEffectsPanel from '@/app/_components/Gameboard/_subcomponents/PlayerTray/OngoingEffectsPanel';
import RichText from '@/app/_components/_sharedcomponents/RichText/RichText';
import { useTheme } from '@mui/material/styles';
import BoardLeaders from '@/app/_components/Gameboard/_subcomponents/BoardLeaders';
import ClaimCounterIndicators from '@/app/_components/Gameboard/_subcomponents/ClaimCounterIndicators';
import InitiativePlayerChoiceIndicator from '@/app/_components/Gameboard/_subcomponents/InitiativePlayerChoiceIndicator';
import { getInitiativePlayerChoice } from '@/app/_components/Gameboard/_subcomponents/InitiativePlayerChoice';
import { SwuGameFormat } from '@/app/_constants/constants';

const Board: React.FC<IBoardProps> = ({
    sidebarOpen,
}) => {
    const { gameState, connectedPlayer, isSpectator } = useGame();
    const { isPortrait } = useScreenOrientation();
    const theme = useTheme();
    const playerIds = Object.keys(gameState.players);

    const opponentId = playerIds.find((id) => id !== connectedPlayer) || '';
    const titleOpponent = gameState.players[opponentId].user.username;
    const titleCurrentPlayer = gameState.players[connectedPlayer].user.username;
    // A spectator's labels name the seat drawn there: the first player in the state is seat 1. A
    // live spectator always watches from seat 1; the replay viewer can swap to seat 2.
    const seatLabel = (id: string) => (id === playerIds[0] ? 'Player1' : 'Player2');

    const playerLeaders: ICardData[] = gameState?.players[connectedPlayer].leaders ?? [];
    let playerBase = gameState?.players[connectedPlayer].base;
    const opponentLeaders: ICardData[] = gameState?.players[opponentId].leaders ?? [];
    let opponentBase = gameState?.players[opponentId].base;
    // Two full-size leaders double the middle column's width, which comes out of the arenas, so below desktopHD (and in
    // portrait, where the column is a fixed 20%) the two leaders share the space of one card instead (see BoardLeaders).
    const isNarrowLandscape = useMediaQuery(theme.breakpoints.down('desktopHD'));
    const isCompactLeaders = isPortrait || isNarrowLandscape;
    const isWideMiddleColumn = !isCompactLeaders && (playerLeaders.length > 1 || opponentLeaders.length > 1);

    const hasInitiative = gameState.players[connectedPlayer].hasInitiative;
    const initiativeClaimed = gameState.initiativeClaimed;
    const isFauxSuns = gameState.format === SwuGameFormat.FauxSuns;

    const playerCapturedCards = gameState?.players[connectedPlayer].cardPiles['capturedZone'];
    const opponentCapturedCards = gameState?.players[opponentId].cardPiles['capturedZone'];

    const promptTitle = gameState?.players[connectedPlayer].promptState.promptTitle;
    const menuTitle = gameState?.players[connectedPlayer].promptState.menuTitle;
    // in the mulligan and the resource steps, the player without the initiative is told what the player with it has chosen
    const initiativePlayerChoice = getInitiativePlayerChoice(gameState?.players[connectedPlayer].promptState);
    // that status is shown inside the prompt, as a second row under its text
    const hasPromptStatus = !!menuTitle && !!initiativePlayerChoice;
    // While the initiative player is still choosing their resource, the player is in effect waiting on them, so the prompt
    // says that, drawn as a waiting prompt. Once they have chosen it is the player's own prompt again.
    const waitingTitle = hasPromptStatus ? initiativePlayerChoice.waitingTitle : undefined;
    const promptText = waitingTitle ?? menuTitle;
    const isOwnPrompt = !!promptTitle && !waitingTitle;

    const attachCapturedCards = (
        card: ICardData,
        capturedCards: ICardData[]
    ): ICardData => {
        // Group captured cards by their parentCardId
        const capturedMapping: Record<string, ICardData[]> = {};

        capturedCards.forEach((card) => {
            if (card.parentCardId) {
                if (!capturedMapping[card.parentCardId]) {
                    capturedMapping[card.parentCardId] = [];
                }
                capturedMapping[card.parentCardId].push(card);
            }
        });

        if (card.uuid) {
            card.capturedCards = capturedMapping[card.uuid] || [];
        }
        return card;
    };

    playerBase = attachCapturedCards(playerBase, playerCapturedCards);
    opponentBase = attachCapturedCards(opponentBase, opponentCapturedCards);

    // ----------------Styles----------------//
    const styles = {
        boardWrapper: {
            height: '100%',
            margin: isPortrait ? '0 0.5rem' : '0 2.5rem',
            display: 'flex',
            flexDirection: 'row',
        },
        borderLayer: {
            display: 'flex',
            width: '100%',
            height: '100%',
            position: 'absolute',
            pointerEvents: 'none', // make it invisible to mouse
        },
        unitsLayer: {
            position: 'relative',
            margin: isPortrait ? '0 0.2em' : '0 1rem',
            width: '100%',
            height: '100%',
        },
        containerStyle: {
            height: '100%',
            width: '100%',
            justifyContent: 'center',
            alignItems: 'center'
        },
        rowStyle: {
            flexGrow: 1,
            width: '100%'
        },
        columnStyle: {
            position: 'relative',
            display: 'flex',
            justifyContent: 'flex-start',
            alignItems: 'center',
            flex: 1
        },
        middleColumnStyle: {
            justifyContent: 'center',
            alignItems: 'center',
            position: 'relative',
            // two leaders side by side: twice the usual width, but capped by the viewport height. A pair with the name below
            // it is taller than one leader, so without the cap the leaders and bases run into the prompt between the bases
            // on short screens (from about 950px tall).
            width: isPortrait ? '20%' : isWideMiddleColumn ? 'min(calc(2 * clamp(8rem, 20vh, 14rem)), calc(30vh + 2rem))' :
                'clamp(8rem, 20vh, 14rem)',
            margin: 0,

            [theme.breakpoints.up('lg')]: {
                margin: isPortrait ? '0 .1rem' : '0 1rem',
            },
        },
        middleColumnContent: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            height: '100%',
            flexDirection: 'column',
            padding: '1rem 0',

            [theme.breakpoints.up('lg')]: {
                padding: '2rem 0' // Additional padding to bump leader cards over decorative lines
            }
        },
        leaderBaseContainer: {
            ...debugBorder('yellow'),
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: '100%',
            gap: 'clamp(1px, 1.0vh, 10px)',
            padding: isPortrait ? '0 .1rem' : '0 1rem',
        },
        baseWrapper: {
            width: isWideMiddleColumn ? '50%' : '100%',
            display: 'flex',
            justifyContent: 'center',
        },
        leftColumnBorderLeft: {
            background: `
            url('border-llt.svg') no-repeat left top,
            url('border-llb.svg') no-repeat left bottom`,
            mixBlendMode: 'soft-light',
            opacity: 0.3,
            left: '0',
            width: '250px',
            height: '100%',
            position: 'relative',
        },
        leftColumnBorderCenter: {
            flexGrow: 1,
            opacity: 0.3,
            background: `
            url('border-ct.svg') repeat-x top,
            url('border-cb.svg') repeat-x bottom`,
            mixBlendMode: 'soft-light',
            height: '100%',
            position: 'relative',
        },
        leftColumnBorderRight: {
            background: `
            url('border-lrt.svg') no-repeat right top,
            url('border-lrb.svg') no-repeat right bottom`,
            mixBlendMode: 'soft-light',
            width: '50px',
            opacity: 0.3,
            right: '0',
            height: '100%',
            position: 'relative',
        },
        rightColumnBorderRight: {
            background: `
            url('border-rrt.svg') no-repeat right top,
            url('border-rrb.svg') no-repeat right bottom`,
            mixBlendMode: 'soft-light',
            right: '0',
            opacity: 0.3,
            width: '250px',
            height: '100%',
            position: 'relative',
        },
        rightColumnBorderCenter: {
            flexGrow: 1,
            opacity: 0.3,
            background: `
            url('border-ct.svg') repeat-x top,
            url('border-cb.svg') repeat-x bottom`,
            mixBlendMode: 'soft-light',
            height: '100%',
            position: 'relative',
        },
        rightColumnBorderLeft: {
            opacity: 0.3,
            background: `
            url('border-rlt.svg') no-repeat left top,
            url('border-rlb.svg') no-repeat left bottom`,
            mixBlendMode: 'soft-light',
            left: '0',
            width: '50px',
            height: '100%',
            position: 'relative',
        },
        middleColumnBorderRight: {
            display: 'none',

            [theme.breakpoints.up('lg')]: {
                display: 'block',
                opacity: 0.3,
                background: `
                url('border-lrt.svg') no-repeat right top,
                url('border-lrb.svg') no-repeat right bottom`,
                mixBlendMode: 'soft-light',
                right: '0',
                width: '20%',
                height: '100%',
                position: 'absolute',
            }
        },
        middleColumnBorderLeft: {
            display: 'none',

            [theme.breakpoints.up('lg')]: {
                display: 'block',
                opacity: 0.3,
                background: `
                url('border-rlt.svg') no-repeat left top,
                url('border-rlb.svg') no-repeat left bottom`,
                mixBlendMode: 'soft-light',
                left: '0',
                width: '80%',
                height: '100%',
                position: 'absolute',
            },
        },
        initiativeWrapper: {
            position: 'absolute',
            right: '5px',
            top : hasInitiative ? '100%' : '5px',
            transform: hasInitiative ? 'translateY(-115%)' : '',
            transition: 'transform .7s, top .7s',
            borderRadius: '20px',
            borderWidth: '2px',
            borderStyle: 'solid',
            height: '2rem',
            width: 'auto',
            background: initiativeClaimed && hasInitiative ? 'var(--initiative-blue)' : initiativeClaimed && !hasInitiative ? 'var(--initiative-red)' : 'rgba(0, 0, 0, 0.5)',
            borderColor: hasInitiative ? 'var(--initiative-blue)' : 'var(--initiative-red)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            h4: {
                margin: '0.2rem 1rem 0',
                textAlign: 'center',
                display: 'block',
                fontSize: '1em',
                fontWeight: 600,
                userSelect: 'none',
                color: !initiativeClaimed && hasInitiative ? 'var(--initiative-blue)' : !initiativeClaimed && !hasInitiative ? 'var(--initiative-red)' : 'black',
            }
        },
        centralPromptContainer: {
            flex: '0 1 60px',
            width: '100%',
            minHeight: '16px',
            textWrap: 'nowrap',
            transition: 'left 0.3s ease-in-out',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            pointerEvents: 'none',
            zIndex: { xs: '2', md: '1' },
        },
        promptStyle: {
            textAlign: 'center',
            fontSize: '1.3em',
            // media query to detect mobile in landscape mode. be aware that most devices will have 800px wide on landscape
            // for this case we want to save as much space as possible
            '@media (orientation: landscape) and (max-width:932px)': { fontSize: '1rem' },
            textShadow: '1px 1px 6px black',
            padding: '0.5rem',
            position: 'relative',
            borderRadius: '20px',
            background: !menuTitle ? 'transparent' : isOwnPrompt
                ? 'radial-gradient(ellipse 90% 65% at center 55%, rgba(0, 123, 255, 1) 0%, rgba(0, 123, 255, 0.6) 60%, transparent 100%)'
                : 'radial-gradient(ellipse 90% 65% at center 55%, rgba(220, 53, 69, 0.8) 0%, rgba(220, 53, 69, 0.4) 60%, transparent 100%)',
            // With a status row the prompt is two rows in one bubble. Tighter line spacing and padding keep it about as
            // tall as a prompt of one row, so it takes no more room between the bases.
            ...(hasPromptStatus && {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                lineHeight: 1.15,
                padding: '0.2rem 0.75rem 0.3rem',
            }),
        },
        promptStatus: {
            display: 'flex',
            justifyContent: 'center',
            alignSelf: 'stretch',
            position: 'relative',
            fontSize: '0.66em',
            marginTop: '0.15em',
            paddingTop: '0.15em',
            // a hairline between the prompt's text and its status row, fading out towards the ends
            '&::before': {
                content: '""',
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '1px',
                background: 'linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.55) 25%, rgba(255, 255, 255, 0.55) 75%, transparent)',
            },
        },
        promptShadow: {
            position: 'absolute',
            top: '27%',
            left: 0,
            width: '100%',
            height: '60%',
            zIndex: -1,
            background: 'rgba(0, 0, 0, .9)',
            filter: 'blur(10px)',
            WebkitFilter: 'blur(10px)'
        },
    }

    return (
        // Boxes containing border styles are doubled to increase the intensity of the 'soft light' blend mode.
        <Box sx={styles.boardWrapper} data-testid="gameboard-board-wrapper">
            <OngoingEffectsPanel trayPlayer={opponentId} />
            <OngoingEffectsPanel trayPlayer={connectedPlayer} />
            <Box sx={styles.columnStyle}>
                <Box sx={styles.borderLayer}>
                    <Box sx={styles.leftColumnBorderLeft} />
                    <Box sx={styles.leftColumnBorderCenter} />
                    <Box sx={styles.leftColumnBorderRight} />
                </Box>
                <Box sx={styles.unitsLayer}>
                    <UnitsBoard sidebarOpen={sidebarOpen} arena="spaceArena" />
                </Box>
            </Box>
            <Box sx={styles.middleColumnStyle}>
                <Box sx={styles.middleColumnBorderLeft} />
                <Box sx={styles.middleColumnBorderRight} />
                <Box sx={styles.middleColumnContent}>
                    <Box sx={styles.leaderBaseContainer}>
                        <BoardLeaders
                            leaders={opponentLeaders}
                            title={isSpectator ? seatLabel(opponentId) : titleOpponent}
                            isCompact={isCompactLeaders}
                        />
                        <Box sx={styles.baseWrapper}>
                            <LeaderBaseCard
                                cardStyle={LeaderBaseCardStyle.Base}
                                card={opponentBase}
                                capturedCards={opponentBase.capturedCards || []}
                                upgrades={opponentBase.upgrades || []}
                            />
                        </Box>
                    </Box>
                    <Box sx={styles.centralPromptContainer}>
                        <Box sx={styles.promptStyle}>
                            {menuTitle && <RichText text={promptText}/>}
                            {hasPromptStatus && (
                                <Box sx={styles.promptStatus}>
                                    <InitiativePlayerChoiceIndicator choice={initiativePlayerChoice} />
                                </Box>
                            )}
                            <Box sx={styles.promptShadow}/>
                        </Box>
                    </Box>
                    <Box sx={styles.leaderBaseContainer}>
                        <Box sx={styles.baseWrapper}>
                            <LeaderBaseCard
                                cardStyle={LeaderBaseCardStyle.Base}
                                card={playerBase}
                                capturedCards={playerBase.capturedCards || []}
                                upgrades={playerBase.upgrades || []}
                            />
                        </Box>
                        <BoardLeaders
                            leaders={playerLeaders}
                            title={isSpectator ? seatLabel(connectedPlayer) : titleCurrentPlayer}
                            isCompact={isCompactLeaders}
                        />
                    </Box>
                </Box>
            </Box>
            <Box sx={styles.columnStyle}>
                <Box sx={styles.borderLayer}>
                    <Box sx={styles.rightColumnBorderLeft} />
                    <Box sx={styles.rightColumnBorderCenter} />
                    <Box sx={styles.rightColumnBorderRight} />
                    {isFauxSuns ? (
                        <ClaimCounterIndicators playerId={connectedPlayer} opponentId={opponentId} />
                    ) : (
                        <Box sx={styles.initiativeWrapper}>
                            <Typography variant={'h4'}>Initiative</Typography>
                        </Box>
                    )}
                </Box>
                <Box sx={styles.unitsLayer}>
                    <UnitsBoard
                        sidebarOpen={sidebarOpen} arena="groundArena"
                    />
                </Box>
            </Box>
        </Box>
    );
};

export default Board;
