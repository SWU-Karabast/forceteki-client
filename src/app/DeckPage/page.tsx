'use client';
import { Box, MenuItem, Typography, useMediaQuery, useTheme } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import React, { ChangeEvent, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation'
import Grid from '@mui/material/Grid';
import StyledTextField from '@/app/_components/_sharedcomponents/_styledcomponents/StyledTextField';
import PreferenceButton from '@/app/_components/_sharedcomponents/Preferences/_subComponents/PreferenceButton';
import { determineDeckSource, IDeckData } from '@/app/_utils/fetchDeckData';
import { deckSourceTagStyles } from '@/app/_utils/deckProviders/core/registry';
import { cardImageLabel, s3CardImageURL } from '@/app/_utils/s3Utils';
import { useCardImageLocale } from '@/app/_contexts/CardImageLocale.context';
import { useImageLoadStatus } from '@/app/_hooks/useImageLoadStatus';
import { CardImageMissingOverlay, cardImageFillContainSx } from '@/app/_components/_sharedcomponents/Cards/CardImageMissingOverlay';
import AddDeckDialog from '@/app/_components/_sharedcomponents/DeckPage/AddDeckDialog';
import ConfirmationDialog from '@/app/_components/_sharedcomponents/DeckPage/ConfirmationDialog';
import TwinSunsDeckTag from '@/app/_components/_sharedcomponents/DeckPage/TwinSunsDeckTag';
import { CardStyle, DisplayDeck } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import {
    deleteDecks,
    removeDeckFromLocalStorage,
    retrieveDecksForUser,
    toggleFavouriteDeck,
    updateDeckFavoriteInLocalStorage,
} from '@/app/_utils/ServerAndLocalStorageUtils';
import { useUser } from '@/app/_contexts/User.context';
import { useErrorScreen } from '@/app/_contexts/ErrorScreen.context';
import { useSession } from 'next-auth/react';

interface IDeckSummaryCardTileProps {
    cardId: string;
    cardStyle?: CardStyle;
    boxGeneralStyling: object;
}

const DeckSummaryCardTile: React.FC<IDeckSummaryCardTileProps> = ({ cardId, cardStyle, boxGeneralStyling }) => {
    const cardArg = { id: cardId, count: 0 };
    const locale = useCardImageLocale();
    const url = cardStyle !== undefined ? s3CardImageURL(cardArg, locale, cardStyle) : s3CardImageURL(cardArg, locale);
    const { status, imgProps } = useImageLoadStatus(url);
    return (
        <Box sx={{ ...boxGeneralStyling, position: 'relative' }}>
            <Box
                component="img"
                src={url}
                alt=""
                draggable={false}
                {...imgProps}
                sx={cardImageFillContainSx}
            />
            {status === 'error' && <CardImageMissingOverlay label={cardImageLabel(cardArg, locale)} />}
        </Box>
    );
};


// the deck source tag and the deck format tag share these, so they are the same height
const deckTagFontSize = { xs: '1rem', md: '0.75rem' };
const deckTagLineHeight = 1.3;

const sortByOptions: string[] = [
    'Favourites',
    'Deck Builder',
    'Name',
    'Most Played'
];

const DeckPage: React.FC = () => {
    const [sortBy, setSortBy] = useState<string>('Favourites');
    const [decks, setDecks] = useState<DisplayDeck[]>([]);
    const [addDeckDialogOpen, setAddDeckDialogOpen] = useState<boolean>(false);
    const [selectedDecks, setSelectedDecks] = useState<string[]>([]); // Track selected decks
    const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
    const [ConfirmationDialogMessage, setConfirmationDialogMessage] = useState<string>('');
    const router = useRouter();
    const { data: session } = useSession(); // Get session from next-auth
    const { user } = useUser();
    const { showErrorScreen } = useErrorScreen();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('md'));
    // Load decks from localStorage on component mount
    useEffect(() => {
        fetchDecks();
    }, [user]);

    // Function to load decks from localStorage and server
    const fetchDecks = async () => {
        try {
            // Call the loadDecks function and await the result
            await retrieveDecksForUser(session?.user, user,{ format:'display', setDecks: setDecks });
        } catch (error) {
            showErrorScreen({
                title: 'Couldn\'t load your decks',
                message: 'The server didn\'t respond when we asked for your saved decks.',
                actions: (dismiss) => [
                    { label: 'Try again', variant: 'concede', onClick: () => {
                        dismiss();
                        fetchDecks();
                    } },
                    { label: 'Dismiss', onClick: dismiss },
                ],
            });
            console.error('Error fetching decks:', error);
        }
    };

    const getDeckGamesPlayed = (deck: DisplayDeck) => {
        const stats = deck.stats;
        return stats ? stats.wins + stats.losses + stats.draws : 0;
    };

    const sortDeckList = (decksToSort: DisplayDeck[], sort:string) => {
        const sortedDecks = [...decksToSort]; // Create a new array to avoid modifying state directly

        switch (sort) {
            case 'Favourites':
                sortedDecks.sort((a, b) => {
                    // Favourite decks first
                    if (a.favourite && !b.favourite) return -1;
                    if (!a.favourite && b.favourite) return 1;
                    // Then sort by name
                    return a.metadata.name.localeCompare(b.metadata.name);
                });
                break;

            case 'Most Played':
                sortedDecks.sort((a, b) => {
                    const gamesPlayedCompare = getDeckGamesPlayed(b) - getDeckGamesPlayed(a);
                    if (gamesPlayedCompare !== 0) return gamesPlayedCompare;
                    return a.metadata.name.localeCompare(b.metadata.name);
                });
                break;

            case 'Deck Builder':
                sortedDecks.sort((a, b) => {
                    // First by builder
                    const sourceCompare = a.source.localeCompare(b.source);
                    // If sources are different, sort by source
                    if (sourceCompare !== 0) return sourceCompare;
                    // Finally by name within each group
                    return a.metadata.name.localeCompare(b.metadata.name);
                });
                break;

            case 'Name':
                sortedDecks.sort((a, b) => {
                    // Alphabetically by name
                    return a.metadata.name.localeCompare(b.metadata.name);
                });
                break;

            default:
                // Default to favourites first if sort option is unrecognized
                sortedDecks.sort((a, b) => {
                    if (a.favourite && !b.favourite) return -1;
                    if (!a.favourite && b.favourite) return 1;
                    return 0;
                });
        }
        return sortedDecks;
    };

    // sort function
    const sortDecks = (sort:string) => {
        const sortedDecks = sortDeckList(decks, sort);
        setDecks(sortedDecks);
    };

    // Handle successful deck addition
    const handleAddDeckSuccess = (deckData: IDeckData, deckLink: string) => {
        const newDeck: DisplayDeck = {
            deckID: deckData.deckID,
            leader: { id: deckData.leader.id, types:['leader'] },
            ...(deckData.secondleader ? { secondLeader: { id: deckData.secondleader.id, types:['leader'] } } : {}),
            base: { id: deckData.base.id, types:['base'] },
            metadata: { name: deckData.metadata?.name || 'Untitled Deck' },
            favourite: false,
            source: determineDeckSource(deckLink),
            deckLink: deckLink,
        };

        // Add the new deck and re-sort to maintain favorites first
        setDecks(prevDecks => {
            if(prevDecks.some(deck => deck.deckID === newDeck.deckID)) return prevDecks;

            const updatedDecks = [...prevDecks, newDeck];
            return sortDeckList(updatedDecks, sortBy);
        });
    };

    // Handler to navigate to the deck subpage using the deck's id
    const handleViewDeck = (deckId: string) => {
        router.push(`/DeckPage/${deckId}`);
    };

    const handleRedirect = (deckLink: string, e:React.MouseEvent) => {
        e.stopPropagation();
        if (deckLink) {
            window.open(deckLink, '_blank');
        }
    }

    // Handle deck selection
    const toggleDeckSelection = (deckId: string) => {
        setSelectedDecks(prevSelected => {
            // Check if the deck is already selected
            if (prevSelected.includes(deckId)) {
                // Remove from selection
                return prevSelected.filter(id => id !== deckId);
            } else {
                // Add to selection
                return [...prevSelected, deckId];
            }
        });
    };

    // Toggle favorite status for a deck
    const toggleFavorite = async (deckId: string, e:React.MouseEvent) => {
        e.stopPropagation();
        // we call the response
        const deckFav = !decks.find((deck) => deck.deckID === deckId)?.favourite;
        try {
            if (user) {
                await toggleFavouriteDeck(deckId, deckFav, user)
            }else{
                updateDeckFavoriteInLocalStorage(deckId)
            }
            // Update in state and resort
            const updatedDecks = decks.map(deck =>
                deck.deckID === deckId
                    ? { ...deck, favourite: deckFav }
                    : deck
            );

            // Re-sort to preserve the selected sort order
            const sortedDecks = sortDeckList(updatedDecks, sortBy);

            setDecks(sortedDecks);
        }catch(error){
            showErrorScreen({
                title: 'Couldn\'t update favorite',
                message: 'We couldn\'t change the favorite status of that deck. Your decks are unchanged.',
            });
            console.log(error)
        }
    };

    // Open delete confirmation dialog
    const openDeleteDialog = () => {
        if (selectedDecks.length > 0) {
            setConfirmationDialogMessage(`Are you sure you want to delete ${selectedDecks.length} deck${selectedDecks.length > 1 ? 's' : ''}? This action cannot be undone.`)
            setDeleteDialogOpen(true);
        }
    };

    // Delete selected decks
    const handleDeleteSelectedDecks = async () => {
        // Delete each selected deck from localStorage
        try{
            if(user) {
                const deckLinks = await deleteDecks(selectedDecks, user);
                deckLinks.forEach(removeDeckFromLocalStorage);
            }else{
                selectedDecks.forEach(removeDeckFromLocalStorage);
            }
            // Update deck list in state
            setDecks(prevDecks => prevDecks.filter(deck => !selectedDecks.includes(deck.deckID)));
            // Reset selection
            setSelectedDecks([]);
        } catch (error){
            console.log(error);
            setConfirmationDialogMessage('There was an error when deleting decks. Please try again later. '+error);
        }
        // Close dialog
        setDeleteDialogOpen(false);
    };

    // Handle sort option change
    const handleSortChange = (e: ChangeEvent<HTMLInputElement>) => {
        setSortBy(e.target.value);
        sortDecks(e.target.value);
    };

    const getDeckSourceStyle = (deckSource: string) =>
        deckSourceTagStyles[deckSource] ?? styles.unknownTag;
    // ----------------------Styles-----------------------------//
    const styles = {
        header:{
            width: '100%',
            flexDirection: 'row',
            display:'flex',
            justifyContent: 'space-between',
        },
        sortBy:{
            minWidth:'100px',
            display: { xs: 'none', md: 'block' },
        },
        sortByContainer:{
            display:'flex',
            flexDirection: 'row',
            alignItems:'center',
            justifyContent:'space-between',
            flexWrap: 'nowrap',
            gap: { xs: '10px', md: '0' },
        },
        dropdown:{
            maxWidth: '10rem',
        },
        deckContainer: (isSelected: boolean) => ({
            background: isSelected ? '#2F7DB680' : '#20344280',
            width: { xs: '30rem', md: '33rem' },
            // height: { xs: 'auto', md: '13rem' },
            height: '13rem',
            minHeight: '13rem',
            borderRadius: '5px',
            padding:'5px',
            display:'flex',
            flexDirection: 'row',
            border: '2px solid transparent',
            paddingRight:'1.3rem',
            '&:hover': {
                backgroundColor: '#2F7DB680',
            },
            cursor: 'pointer',
            position: 'relative',
        }),
        gridContainer:{
            mt: '30px',
            overflowY: 'auto',
            maxHeight: '84%',
            pb:'0',
        },
        CardSetContainerStyle:{
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
            width: '15.2rem',
            height: '12.1rem',
        },
        leaderStyling: {
            position: 'absolute',
            left: '-15px',
            top: '26px',
            // a hovered leader comes to the front, so the one behind can be seen in full
            '&:hover': {
                zIndex: 1,
            },
        },
        // Two leaders: both shrink and fan out down-right, as a 1v1 Twin Suns lobby shows its host's leaders,
        // staying inside the single leader's footprint so every deck tile keeps its size.
        firstOfTwoLeaders: {
            top: { xs: '20px', md: '22px' },
        },
        secondOfTwoLeaders: {
            left: { xs: 'calc(4.4rem - 15px)', md: 'calc(5.1rem - 15px)' },
            top: { xs: '3.7rem', md: '4.2rem' },
        },
        boxStylingOfTwoLeaders: {
            backgroundColor: 'transparent',
            width: { xs: '9rem', md: '10.5rem' },
            height: { xs: '6.14rem', md: '7.64rem' },
            textAlign: 'center' as const,
            display: 'flex',
            cursor: 'pointer',
            position: 'relative' as const,
            ml: { xs: '8px', md: '15px' },
        },
        boxGeneralStyling: {
            backgroundColor: 'transparent',
            backgroundSize: 'contain',
            backgroundPosition: 'center',
            width: { xs: '12rem', md:'14rem' },
            height: { xs: '8.18rem', md:'10.18rem' },
            backgroundImage: 'url(/leaders/boba.webp)',
            backgroundRepeat: 'no-repeat',
            textAlign: 'center' as const,
            color: 'white',
            display: 'flex',
            cursor: 'pointer',
            position: 'relative' as const,
            ml: { xs: '8px', md: '15px' },
        },
        leaderBaseHolder:{
            display:'flex',
            alignItems:'center',
            height:'100%',
            width: 'calc(55% - 5px)',
        },
        deckMetaContainer:{
            display:'flex',
            flexDirection:'column',
            width: 'calc(45% - 5px)',
            height:'100%',
            justifyContent: 'space-between',
        },
        deckTitle:{
            mt: { xs: '8%', md: '14%' },
            fontSize: { xs: '1rem', md: '1rem' },
        },
        viewDeckButton:{
            display:'flex',
            marginBottom: '7%',
            gap: '0.5rem',
            width:'fit-content',
        },
        favoriteIcon: {
            position: 'absolute',
            top: { xs: '5px', md: '10px' },
            right: { xs: '5px', md: '10px' },
            fontSize: { xs: '20px', md: '24px' },
            color: 'gold',
            cursor: 'pointer',
            zIndex: 10,
        },
        deleteIcon: {
            position: 'absolute',
            top: '10px',
            right: '40px',
            fontSize: '20px',
            color: '#FF5555',
            cursor: 'pointer',
            zIndex: 10,
        },
        noDecksMessage: {
            color: 'white',
            width: '100%',
            textAlign: 'center',
            marginTop: '2rem',
            fontSize: { xs: '1rem', md: 'inherit' },
        },
        addNewDeck:{
            width: { xs: 'auto', md: '350px' },
            ml: { xs: '0px', md: '40px' },
        },
        selectionInfo: {
            color: 'white',
            margin: '0 20px',
        },
        // New style for the selection checkmark
        selectionCheckmark: {
            position: 'absolute',
            bottom: { xs: '10px', md: '34px' },
            right: '10px',
            width: '24px',
            height: '24px',
            borderRadius: '50%',
            backgroundColor: '#66E5FF',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 10,
        },
        checkmarkSymbol: {
            color: '#1E2D32',
            fontWeight: 'bold',
            fontSize: '16px',
        },
        tagRow: {
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: '8px',
            rowGap: '4px',
            // on a narrow tile the 1v1 Twin Suns tag wraps below the source tag, so the row takes less space around it
            marginTop: { xs: '4px', md: '8px' },
            marginBottom: { xs: '4px', md: '12px' },
        },
        sourceTag: {
            padding: '4px 10px',
            borderRadius: '15px',
            fontSize: deckTagFontSize,
            lineHeight: deckTagLineHeight,
            fontWeight: '500',
            display: 'inline-block',
            margin: 0, // the tag row spaces the tags; Typography's own bottom margin would push this tag off the row's line
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            border: '1px solid',
            boxShadow: '0 0 5px',
            width:'fit-content',
        },
        // the format tag is sized like the source tag, so the two line up side by side
        formatTag: {
            fontSize: deckTagFontSize,
            lineHeight: deckTagLineHeight,
        },
        unknownTag: {
            color: 'white',
            '&:hover': {
                backgroundColor: 'white',
                color: '#000000',
            },
            boxShadow: '0 0 5px #4CB5FF',
        },
        titleContainer:{
            width: '6rem',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            height: '7%',
            minHeight:'3rem',
        },
    };

    return (
        <>
            <Box sx={styles.header}>
                <Box sx={styles.sortByContainer}>
                    <Typography variant={'h3'} sx={styles.sortBy}>Sort by</Typography>
                    <StyledTextField
                        select
                        sx={styles.dropdown}
                        value={sortBy}
                        placeholder="Sort by"
                        onChange={handleSortChange}
                    >
                        {sortByOptions.map((sortOption) => (
                            <MenuItem key={sortOption} value={sortOption}>
                                {sortOption}
                            </MenuItem>
                        ))}
                    </StyledTextField>
                    <Box sx={styles.addNewDeck}>
                        <PreferenceButton variant={'standard'} sx={isMobile ? { fontSize: '14px', pt: '6px', pb: '6px', minWidth: '36px' } : {}} text={isMobile ? '+' : 'Add New Deck'} buttonFnc={() => setAddDeckDialogOpen(true)}/>
                    </Box>
                </Box>
                <Box>
                    <PreferenceButton
                        variant={'concede'}
                        sx={isMobile ? { fontSize: '14px', pt: '6px', pb: '6px', minWidth: '36px' } : {}}
                        text={isMobile ? <DeleteOutlineIcon fontSize="small"/> : 'Delete deck(s)'}
                        buttonFnc={openDeleteDialog}
                        disabled={selectedDecks.length === 0}
                    />
                </Box>
            </Box>
            <Grid container alignItems="center" spacing={1} sx={styles.gridContainer}>
                {decks.length > 0 ? (
                    decks.map((deck) => {
                        const isSelected = selectedDecks.includes(deck.deckID);
                        return (
                            <Box
                                key={deck.deckID}
                                sx={styles.deckContainer(isSelected)}
                                onClick={() => toggleDeckSelection(deck.deckID)}
                            >
                                {/* Favorite Icon */}
                                <Box
                                    component="span"
                                    sx={styles.favoriteIcon}
                                    onClick={(e) => toggleFavorite(deck.deckID, e)}
                                >
                                    {deck.favourite ? '★' : '☆'}
                                </Box>
                                {isSelected && (
                                    <Box sx={styles.selectionCheckmark}>
                                        <Typography sx={styles.checkmarkSymbol}>✓</Typography>
                                    </Box>
                                )}
                                <Box sx={styles.leaderBaseHolder}>
                                    <Box sx={styles.CardSetContainerStyle}>
                                        <Box>
                                            <DeckSummaryCardTile
                                                cardId={deck.base.id}
                                                boxGeneralStyling={styles.boxGeneralStyling}
                                            />
                                        </Box>
                                        <Box sx={[styles.leaderStyling, !!deck.secondLeader && styles.firstOfTwoLeaders]}>
                                            <DeckSummaryCardTile
                                                cardId={deck.leader.id}
                                                cardStyle={CardStyle.PlainLeader}
                                                boxGeneralStyling={deck.secondLeader ? styles.boxStylingOfTwoLeaders : styles.boxGeneralStyling}
                                            />
                                        </Box>
                                        {deck.secondLeader && (
                                            <Box sx={[styles.leaderStyling, styles.secondOfTwoLeaders]}>
                                                <DeckSummaryCardTile
                                                    cardId={deck.secondLeader.id}
                                                    cardStyle={CardStyle.PlainLeader}
                                                    boxGeneralStyling={styles.boxStylingOfTwoLeaders}
                                                />
                                            </Box>
                                        )}
                                    </Box>
                                </Box>
                                <Box sx={styles.deckMetaContainer}>
                                    <Typography sx={styles.deckTitle} variant="h3">
                                        {deck.metadata.name}
                                    </Typography>
                                    <Box sx={styles.tagRow}>
                                        {deck.source && (
                                            <Typography
                                                sx={{
                                                    ...styles.sourceTag,
                                                    ...getDeckSourceStyle(deck.source)
                                                }}
                                                onClick={(e) => handleRedirect(deck.deckLink, e)}
                                            >
                                                {deck.source.toUpperCase()}
                                            </Typography>
                                        )}
                                        {deck.secondLeader && <TwinSunsDeckTag sx={styles.formatTag} />}
                                    </Box>
                                    <Box sx={styles.viewDeckButton} onClick={(e) => e.stopPropagation()}>
                                        <PreferenceButton
                                            variant="standard"
                                            text="View Deck"
                                            sx={{ fontSize: '1rem', padding:'0.5rem' }}
                                            buttonFnc={() => handleViewDeck(deck.deckID)}
                                        />
                                    </Box>
                                </Box>
                            </Box>
                        );
                    })
                ) : (
                    <Typography variant="h3" sx={styles.noDecksMessage}>
                        No decks found. Add a deck to get started!
                    </Typography>
                )}
            </Grid>

            {/* Dialogs */}
            <AddDeckDialog
                open={addDeckDialogOpen}
                onClose={() => setAddDeckDialogOpen(false)}
                onSuccess={handleAddDeckSuccess}
            />

            <ConfirmationDialog
                open={deleteDialogOpen}
                title="Delete Decks"
                message={ConfirmationDialogMessage}
                onCancel={() => setDeleteDialogOpen(false)}
                onConfirm={handleDeleteSelectedDecks}
                confirmButtonText="Delete"
                cancelButtonText="Cancel"
            />
        </>
    );
};

export default DeckPage;
