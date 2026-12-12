import { usePopup } from '@/app/_contexts/Popup.context';
import { Box, Button, IconButton, Typography } from '@mui/material';
import { useState } from 'react';
import { BiMinus, BiPlus } from 'react-icons/bi';
import GameCard from '../../Cards/GameCard';
import GradientBorderButton from '../../_styledcomponents/GradientBorderButton';
import {
    buttonStyle,
    containerStyle,
    footerStyle,
    headerStyle,
    minimizeButtonStyle,
    titleStyle,
    subtitleStyle,
} from '../Popup.styles';
import { PilePopup, PopupButton } from '../Popup.types';
import { useGame } from '@/app/_contexts/Game.context';
import { CardStyle, ICardData } from '../../Cards/CardTypes';
import RichText from '../../RichText/RichText';
import PlotRevealFrame from '../../PlotReveal/PlotRevealFrame';
import { isPassedPlotCard } from '../../PlotReveal/plotRevealUtils';

interface ButtonProps {
    data: PilePopup;
}

export const gridContainerStyle = {
    maxHeight: '60vh',
    overflowY: 'auto',
    marginTop: '1rem',
    display: 'grid',
    gridTemplateColumns: {
        xs: 'repeat(auto-fit, minmax(4rem, 5rem))',
        lg: 'repeat(auto-fit, minmax(5rem, 6rem))',
        xl: 'repeat(auto-fit, minmax(5rem, 7rem))',
    },
    gap: '10px',
    width: '100%',
    justifyContent: 'center',
    // Padding prevents card selection glow (box-shadow: 0 0 7px 3px) from being clipped
    padding: '10px',
};

/**
 * A player's resources as they are now, if this is the popup for them. The popup is given its cards when it opens,
 * and a player can leave their own or their opponent's resources open while the game goes on.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const liveResourceCards = (gameState: any, popupUuid: string): ICardData[] | undefined => {
    const playerId = Object.keys(gameState?.players ?? {}).find((id) => popupUuid === `${id}-resources`);
    return playerId ? gameState.players[playerId].cardPiles.resources : undefined;
};

export const PilePopupModal = ({ data }: ButtonProps) => {
    const { closePopup } = usePopup();
    const { sendGameMessage, gameState } = useGame();

    const [isMinimized, setIsMinimized] = useState(false);

    const cards = liveResourceCards(gameState, data.uuid) ?? data.cards;
    const anyRevealedForPlot = cards.some((card) => card.revealedForPlot);
    const anyPassedForPlot = cards.some(isPassedPlotCard);

    const renderPopupContent = () => {
        if (isMinimized) return null;
        return (
            <>
                {anyRevealedForPlot &&
                    <RichText
                        text={
                            'The highlighted cards are revealed to be played using {keyword:plot}.' +
                            (anyPassedForPlot ? ' The dimmed ones were passed on.' : '')
                        }
                        sx={subtitleStyle}
                        component={Typography}
                    />
                }

                <Box
                    sx={gridContainerStyle}
                >
                    {cards.map((card, index) => (
                        // the list follows the game, so a card can leave from the middle of it, and keying on the
                        // card keeps the next one from taking its hover state. A face-down card is sent without a
                        // uuid, and has no preview to keep.
                        <PlotRevealFrame key={card.uuid ?? `facedown-${index}`} card={card}>
                            <GameCard card={card} cardStyle={CardStyle.Plain} />
                        </PlotRevealFrame>
                    ))}
                </Box>

                {cards.length === 0 && <Typography>No cards to display</Typography>}

                <Box sx={footerStyle}>
                    { data.buttons !== null ? 
                        data.buttons.map((button: PopupButton, index: number) => (
                            <GradientBorderButton
                                key={`${button.uuid}:${index}`}
                                fillColor={button.selected ? '#666' : undefined}
                                onClick={() => {
                                    sendGameMessage([button.command, button.arg, button.uuid]);
                                }}
                            >
                                {button.text}
                            </GradientBorderButton>
                        )) 
                        :
                        <Button onClick={() => closePopup(data.uuid)} sx={buttonStyle}>
                            Close
                        </Button>
                    }
                </Box>
            </>
        );
    };

    const handleMinimize = (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        setIsMinimized(!isMinimized);
    };

    return (
        <Box sx={containerStyle}>
            <Box sx={headerStyle(isMinimized)}>
                <Typography sx={titleStyle}>{data.title}</Typography>
                <IconButton
                    sx={minimizeButtonStyle}
                    aria-label="minimize"
                    onClick={handleMinimize}
                >
                    {isMinimized ? <BiPlus /> : <BiMinus />}
                </IconButton>
            </Box>

            { data.subtitle && !isMinimized &&
                <RichText text={data.subtitle} sx={subtitleStyle} component={Typography} />
            }

            {renderPopupContent()}
        </Box>
    );
};