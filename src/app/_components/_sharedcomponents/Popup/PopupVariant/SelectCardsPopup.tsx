
import { Box, Button, Divider, IconButton, Typography } from '@mui/material';
import { Fragment, MouseEvent, useState } from 'react';
import {
    containerStyle,
    headerStyle,
    minimizeButtonStyle,
    perCardButtonStyle,
    textStyle,
    titleStyle,
} from '../Popup.styles';
import { PerCardButton, SelectCardsPopup } from '../Popup.types';
import { useGame } from '@/app/_contexts/Game.context';
import { usePopup } from '@/app/_contexts/Popup.context';
import { BiMinus, BiPlus } from 'react-icons/bi';
import { CardStyle } from '../../Cards/CardTypes';
import GameCard from '../../Cards/GameCard';
import RichText from '../../RichText/RichText';
import GradientBorderButton from '../../_styledcomponents/GradientBorderButton';

interface ButtonProps {
    data: SelectCardsPopup;
}

const styles = {
    modalContainer: {
        maxHeight: 'calc(100dvh - 6rem)',
        minHeight: 0,
        overflow: 'hidden',
    },
    header: {
        flexShrink: 0,
    },
    scrollBody: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: '100%',
        flex: '1 1 auto',
        minHeight: 0,
        overflowY: 'auto',
    },
    selectableCardsContainer: {
        display: 'grid',
        gap: '10px',
        marginTop: '1rem',
        gridTemplateColumns: {
            xs: 'repeat(auto-fit, minmax(4rem, 5rem))',
            lg: 'repeat(auto-fit, minmax(5rem, 6rem))',
            xl: 'repeat(auto-fit, minmax(5rem, 7rem))',
        },
        width: '100%',
        justifyContent: 'center',
    },
    actionFooter: {
        display: 'flex',
        gap: '1rem',
        marginTop: '2rem',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        flexShrink: 0,
    },
    selectionDot: {
        height: '1rem',
        width: '100%',
        display: 'flex',
        justifyContent: 'center',
        '::before': {
            content: '""',
            width: '6px',
            height: '6px',
            borderRadius: '50%',
            backgroundColor: 'green',
        }
    },
    selectableCard: {
        alignItems: 'center', 
        display: 'flex', 
        flexDirection: 'column', 
        gap: '1rem',
    },
    invalidCard: {
        filter: 'brightness(0.5)',
    },
    confirmDivider: {
        borderColor: 'rgba(255, 255, 255, 0.35)',
        marginY: '0.25rem',
    },
}

export const SelectCardsPopupModal = ({ data }: ButtonProps) => {
    const { sendGameMessage } = useGame();
    const { closePopup } = usePopup();
    const [isMinimized, setIsMinimized] = useState(false);

    const selectingCards = data.cards.some((card) => card.selectionState === 'selectable' || card.selectionState === 'selected') && 
                           !data.cards.every((card) => card.selectionState === 'viewOnly') &&
                           !data.perCardButtons.length;

    const selectableCards = data.cards.filter((card) => card.selectionState !== 'invalid');
    const invalidCards = data.cards.filter((card) => card.selectionState === 'invalid');

    const clickDisabled = () => {
        return data.perCardButtons.length > 0;
    }

    const handleCardClick = (cardUuid: string) => {
        if (!clickDisabled()) {
            if (data.clickMode === 'cardClicked') {
                // Board card selection (e.g. selecting a unit's upgrades): toggles selection
                // on the server's SelectCardPrompt, same as clicking the card on the board.
                sendGameMessage(['cardClicked', cardUuid]);
            } else {
                sendGameMessage(['menuButton', cardUuid, data.uuid]);
            }
        }
    }

    const renderPopupContent = () => {
        if (isMinimized) return null;
        return (
            <>
                {data.description && (
                    <RichText text={data.description} sx={textStyle} component={Typography}/>
                )}
                <Box sx={styles.scrollBody}>
                    <Box sx={styles.selectableCardsContainer}>
                        {selectableCards.map((card) => {
                            return (
                                <Box key={card.uuid} sx={{ ...styles.selectableCard, filter: card.selectionState === 'unselectable' ? 'brightness(0.75)' : '' }}>
                                    <GameCard 
                                        key={card.uuid}
                                        cardStyle={CardStyle.Prompt}
                                        card={{ ...card, selectable: card.selectionState === 'selectable' || card.selectionState === 'selected', selected: card.selectionState === 'selected' }}
                                        onClick={() => handleCardClick(card.uuid)}
                                        disabled={clickDisabled()}
                                    />
                                    {card.displayText && <Typography>{card.displayText}</Typography>}
                                    {selectingCards && (
                                        <Box
                                            sx={{
                                                ...styles.selectionDot,
                                                '&::before': {
                                                    backgroundColor: card.selectionState === 'selected' ? 'var(--selection-blue)' : 'var(--selection-grey)',
                                                }
                                            }}
                                        />
                                    )}
                                    {renderButtons(card.uuid, data.perCardButtons)}
                                </Box>
                            )
                        })}
                        {invalidCards.map((card) => {
                            return (
                                <Box key={card.uuid} sx={styles.invalidCard}>
                                    <GameCard key={card.uuid} disabled={true} cardStyle={CardStyle.Prompt} card={{ ...card, selectable: false, selected: false }} />
                                </Box>
                            )
                        })}
                    </Box>
                </Box>
                {data.localCloseButton ? (
                    <Box sx={styles.actionFooter}>
                        <GradientBorderButton onClick={() => closePopup(data.uuid)}>
                            Close
                        </GradientBorderButton>
                    </Box>
                ) : (
                    <Box sx={styles.actionFooter}>
                        {data.buttons.map((button, index) =>
                            <Fragment key={`${button.arg}:${index}`}>
                                {/* the button that confirms the cards chosen stands apart from any before it, which
                                    complete the prompt on their own (Reveal None and Reveal All, before Reveal) */}
                                {index > 0 && button.arg === 'done' && (
                                    <Divider orientation="vertical" flexItem sx={styles.confirmDivider} />
                                )}
                                <Button
                                    sx={perCardButtonStyle}
                                    variant="contained"
                                    disabled={button.disabled}
                                    onClick={() => {
                                        sendGameMessage([button.command, button.arg, data.uuid]);
                                    }}
                                >
                                    {button.text}
                                </Button>
                            </Fragment>
                        )}
                    </Box>
                )}
            </>
        );
    };

    const handleMinimize = (e: MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        setIsMinimized(!isMinimized);
    };

    const renderButtons = (cardUuid: string, buttons: PerCardButton[]) => {
        if (buttons.length === 0) {
            return null;
        }
        return (
            <Box sx={{ gap: '1rem', flexDirection: 'column', display: 'flex' }}>
                {buttons.map((button, index) =>
                    <Button
                        key={`${button.arg}:${index}`}
                        sx={perCardButtonStyle}
                        variant="contained"
                        onClick={() => {
                            sendGameMessage([button.command, button.arg, cardUuid, data.uuid]);
                        }}
                    >
                        <RichText text={button.text} />
                    </Button>
                )}</Box>
        )
    }


    return (
        <Box sx={{ ...containerStyle, ...styles.modalContainer }}>
            <Box sx={{ ...headerStyle(isMinimized), ...styles.header }}>
                <RichText text={data.title} sx={titleStyle} component={Typography}/>
                <IconButton
                    sx={minimizeButtonStyle}
                    aria-label="minimize"
                    onClick={handleMinimize}
                >
                    {isMinimized ? <BiPlus /> : <BiMinus />}
                </IconButton>
            </Box>
            {renderPopupContent()}
        </Box>
    );
};
