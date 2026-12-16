import React from 'react';
import { Card, Box, Typography, Divider, Popover, PopoverOrigin } from '@mui/material';
import { cardImageLabel, s3CardImageURL } from '@/app/_utils/s3Utils';
import { IDeckCard, IDeckData } from '@/app/_utils/fetchDeckData';
import { useImageLoadStatus } from '@/app/_hooks/useImageLoadStatus';
import { CardImageMissingOverlay, cardImageFillSx } from '@/app/_components/_sharedcomponents/Cards/CardImageMissingOverlay';
import { useCardImageLocale } from '@/app/_contexts/CardImageLocale.context';

interface IDeckCardTileProps {
    card: IDeckCard;
    styleCardSx: object;
    onMouseEnter: (event: React.MouseEvent<HTMLElement>) => void;
    onMouseLeave: () => void;
}

const DeckCardTile: React.FC<IDeckCardTileProps> = ({ card, styleCardSx, onMouseEnter, onMouseLeave }) => {
    const locale = useCardImageLocale();
    const url = s3CardImageURL(card, locale);
    const { status, imgProps } = useImageLoadStatus(url);
    return (
        <Box
            sx={styleCardSx}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            data-card-url={url}
        >
            <Box
                component="img"
                src={url}
                alt=""
                draggable={false}
                {...imgProps}
                sx={cardImageFillSx}
            />
            {status === 'error' && <CardImageMissingOverlay label={cardImageLabel(card, locale)} />}
        </Box>
    );
};

interface DeckComponentProps {
    mainDeck: IDeckData | undefined
}

const DeckComponent: React.FC<DeckComponentProps> = ({
    mainDeck
}) => {
    const [anchorElement, setAnchorElement] = React.useState<HTMLElement | null>(null);
    const [previewImage, setPreviewImage] = React.useState<string | null>(null);
    const hoverTimeout = React.useRef<number | undefined>(undefined);
    const open = Boolean(anchorElement);

    const handlePreviewOpen = (event: React.MouseEvent<HTMLElement>) => {
        const target = event.currentTarget;
        const imageUrl = target.getAttribute('data-card-url');

        if (!imageUrl) return;

        hoverTimeout.current = window.setTimeout(() => {
            setAnchorElement(target);
            setPreviewImage(`url(${imageUrl})`);
        }, 500);
    };

    const handlePreviewClose = () => {
        clearTimeout(hoverTimeout.current);
        setAnchorElement(null);
        setPreviewImage(null);
    };

    const popoverConfig = (): { anchorOrigin: PopoverOrigin, transformOrigin: PopoverOrigin } => {
        return {
            anchorOrigin:{
                vertical: 'center',
                horizontal: -5,
            },
            transformOrigin: {
                vertical: 'center',
                horizontal: 'right',
            } };
    }

    // ------------------------STYLES------------------------//
    const styles = {
        cardStyle: {
            borderRadius: '1.1em',
            height: '100%',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'transparent',
        },
        headerBoxStyle: {
            display: 'flex',
            height: '50px',
            width: '100%',
            justifyContent: 'space-between',
            position: 'sticky',
            top: '0',
            zIndex: 1,
        },
        titleTextStyle: {
            fontSize: '2em',
            fontWeight: 'bold',
            color: 'white',
        },
        deckSizeTextStyle: {
            fontSize: '2em',
            fontWeight: '400',
            color: 'white',
            mr: '.6em',
        },
        dividerStyle: {
            backgroundColor: '#fff',
            mt: '.5vh',
            mb: '0.5vh',
            alignSelf: 'center',
            height: '1px',
        },
        scrollableBoxStyleSideboard: {
        },
        scrollableBoxStyle: {
        },
        mainContainerStyle: {
            display: 'flex',
            flexWrap: 'wrap',
            gap: '1em',
            p: '1em',
            textWrap: 'wrap',
        },
        cardPreview: {
            borderRadius: '.38em',
            backgroundSize: 'cover',
            backgroundRepeat: 'no-repeat',
            aspectRatio: '1 / 1.4',
            width: '16rem',
        },
        styleCard: {
            borderRadius: '0.5rem',
            position: 'relative',
            backgroundSize: 'cover',
            backgroundRepeat: 'no-repeat',
            aspectRatio: '.718',
            width: '100%',
            border: '2px solid transparent',
            boxSizing: 'border-box',
        },
        cardContainer: {
            backgroundColor: 'black',
            borderRadius: '0.5rem',
            width: '8rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            position: 'relative',
        },
        counterIcon: {
            position: 'absolute',
            width: '2rem',
            aspectRatio: '1 / 1',
            display: 'flex',
            bottom: '-5px',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundSize: 'cover',
            backgroundRepeat: 'no-repeat',
            backgroundImage: 'url(/counterIcon.svg)',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
        },
        numberFont: {
            fontSize: '1.85rem',
            fontWeight: '700',
            textShadow: '0px 0px 3px black',
            lineHeight: 1,
            color: 'white',
        },
    }

    // Calculate the total counts from the decks.
    const deckCount = mainDeck?.deck?.reduce(
        (sum: number, item: { count: number }) => sum + (item.count || 0),
        0
    ) ?? 0;

    // a deck with two leaders is a 1v1 Twin Suns deck, which needs 80 cards
    const minimumDeckSize = mainDeck?.secondleader ? 80 : 50;

    const sideboardCount = mainDeck?.sideboard?.reduce(
        (sum: number, item: { count: number }) => sum + (item.count || 0),
        0
    ) ?? 0;

    return (
        <Box sx={{ width:'100%', height:'100%' }}>
            <Card sx={styles.cardStyle}>
                <Box sx={styles.headerBoxStyle}>
                    <Typography sx={styles.titleTextStyle}>Your Deck</Typography>
                    <Typography sx={styles.deckSizeTextStyle}>
                        {deckCount}/{minimumDeckSize}
                    </Typography>
                </Box>
                <Box
                    sx={styles.scrollableBoxStyle}
                >
                    <Box sx={styles.mainContainerStyle}>
                        {mainDeck?.deck.map((card) => (
                            <Box sx={styles.cardContainer} key={card.id}>
                                <DeckCardTile
                                    card={card}
                                    styleCardSx={styles.styleCard}
                                    onMouseEnter={handlePreviewOpen}
                                    onMouseLeave={handlePreviewClose}
                                />
                                <Box sx={styles.counterIcon}>
                                    <Typography sx={styles.numberFont}>
                                        {card.count}
                                    </Typography>
                                </Box>
                            </Box>
                        ))}
                    </Box>
                    <Popover
                        id="mouse-over-popover"
                        sx={{ pointerEvents: 'none' }}
                        open={open}
                        anchorEl={anchorElement}
                        onClose={handlePreviewClose}
                        disableRestoreFocus
                        slotProps={{ paper: { sx: { backgroundColor: 'transparent' } } }}
                        {...popoverConfig()}
                    >
                        <Box sx={{ ...styles.cardPreview, backgroundImage: previewImage }} />
                    </Popover>
                </Box>
                {mainDeck && mainDeck.sideboard?.length > 0 && (
                    <>
                        <Box sx={styles.headerBoxStyle}>
                            <Typography sx={styles.titleTextStyle}>Sideboard</Typography>
                            <Divider sx={styles.dividerStyle} />
                            <Typography sx={styles.deckSizeTextStyle}>
                                {sideboardCount}/10
                            </Typography>
                        </Box>
                        <Box
                            sx={styles.scrollableBoxStyleSideboard}
                        >
                            <Box sx={styles.mainContainerStyle}>
                                {mainDeck?.sideboard.map((card) => (
                                    <Box sx={styles.cardContainer} key={card.id}>
                                        <DeckCardTile
                                            card={card}
                                            styleCardSx={styles.styleCard}
                                            onMouseEnter={handlePreviewOpen}
                                            onMouseLeave={handlePreviewClose}
                                        />
                                        <Box sx={styles.counterIcon}>
                                            <Typography sx={styles.numberFont}>
                                                {card.count}
                                            </Typography>
                                        </Box>
                                    </Box>
                                ))}
                            </Box>
                            <Popover
                                id="mouse-over-popover"
                                sx={{ pointerEvents: 'none' }}
                                open={open}
                                anchorEl={anchorElement}
                                onClose={handlePreviewClose}
                                disableRestoreFocus
                                slotProps={{ paper: { sx: { backgroundColor: 'transparent' } } }}
                                {...popoverConfig()}
                            >
                                <Box sx={{ ...styles.cardPreview, backgroundImage: previewImage }} />
                            </Popover>
                        </Box>
                    </>
                )}
            </Card>
        </Box>
    );
};

export default DeckComponent;