import React, { useState, FormEvent, ChangeEvent, useEffect, useMemo } from 'react';
import {
    Box,
    Button,
    Checkbox,
    CircularProgress,
    FormControl,
    FormControlLabel,
    MenuItem,
    Typography,
    Link,
    Divider,
    Tooltip,
} from '@mui/material';
import StyledTextField from '../_styledcomponents/StyledTextField';
import SelectedDeckLabel from '@/app/_components/_sharedcomponents/SelectedDeckLabel/SelectedDeckLabel';
import TestDeckButton from '../TestDeckButton/TestDeckButton';
import { useRouter } from 'next/navigation';
import { useUser } from '@/app/_contexts/User.context';
import { useServerSettingsActions } from '@/app/_contexts/ServerSettings.context';
import { fetchDeckData, DeckFetchError } from '@/app/_utils/fetchDeckData';
import { noSavedDecksMessage, savedDecksForFormat } from '@/app/_utils/deckFormatUtils';
import {
    IDeckValidationFailures
} from '@/app/_validators/DeckValidation/DeckValidationTypes';
import { SwuGameFormat, SupportedDeckSources, GamesToWinMode, getLobbyFormatConfigs, IMatchConfiguration, DefaultFormat, CardPool, getFormatsFromConfig, getFormatConfig } from '@/app/_constants/constants';
import { getDeckFetchErrorContent } from '@/app/_utils/deckFetchErrorContent';
import { parseInputAsDeckData } from '@/app/_utils/checkJson';
import { StoredDeck } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import {
    getUserPayload,
    saveDeckToLocalStorage,
    saveDeckToServer,
    ISwuStatsDeckItem
} from '@/app/_utils/ServerAndLocalStorageUtils';
import { DeckErrorState } from '@/app/_hooks/useDeckErrors';
import FormatSelectionForm from '../FormatSelectionForm/FormatSelectionForm';
import SegmentedControl from '../SegmentedControl/SegmentedControl';
import GameAnnouncementBanner, { CurrentGameAnnouncement } from '../../GameAnnouncementBanner/GameAnnouncementBanner';
import { IDeckPreferences } from '@/app/_hooks/useDeckManagement';

interface IDeckPreferencesHandlers {
    setShowSavedDecks: (value: boolean) => void;
    setFavoriteDeck: (value: string) => void;
    setFormat: (value: SwuGameFormat) => void;
    setCardPool: (value: CardPool) => void;
    setGamesToWinMode: (value: GamesToWinMode) => void;
    setSaveDeck: (value: boolean) => void;
}

interface ICreateGameFormProps {
    deckPreferences: IDeckPreferences;
    deckPreferencesHandlers: IDeckPreferencesHandlers;
    deckLink: string;
    setDeckLink: (value: string) => void;
    savedDecks: StoredDeck[];
    isLoadingSavedDecks?: boolean;
    handleDeckManagement: () => void;
    handleFormSubmissionWithUndoCheck: (originalSubmissionFn: () => void) => void;
    errorState: DeckErrorState;
    setError: (summary: string | null, details?: IDeckValidationFailures | string, title?: string, modalType?: 'error' | 'warning', footerLink?: { label: string }) => void;
    clearErrors: () => void;
    setIsJsonDeck: (value: boolean) => void;
    setModalOpen: (value: boolean) => void;
    isBo3Allowed: boolean;
    // SWU Stats integration props
    swuStatsDecks?: ISwuStatsDeckItem[];
    isSwuStatsLinked?: boolean;
    useSwuStatsDecks?: boolean;
    setSwuStatsDeckSource?: (value: boolean) => void;
    isLoadingSwuStatsDecks?: boolean;
    swuStatsDecksError?: boolean;
}

const CreateGameForm: React.FC<ICreateGameFormProps> = ({
    deckPreferences,
    deckPreferencesHandlers,
    deckLink,
    setDeckLink,
    savedDecks: allSavedDecks,
    isLoadingSavedDecks = false,
    handleDeckManagement,
    handleFormSubmissionWithUndoCheck,
    errorState,
    setError,
    clearErrors,
    setIsJsonDeck,
    setModalOpen,
    isBo3Allowed,
    // SWU Stats integration
    swuStatsDecks = [],
    isSwuStatsLinked = false,
    useSwuStatsDecks = false,
    setSwuStatsDeckSource,
    isLoadingSwuStatsDecks = false,
    swuStatsDecksError = false
}) => {
    const router = useRouter();
    const { user, isLoading: userLoading } = useUser();
    const { showGamesDisabled } = useServerSettingsActions();
    
    const { showSavedDecks, favoriteDeck: chosenDeck, saveDeck } = deckPreferences;
    const { setShowSavedDecks, setFavoriteDeck, setFormat, setCardPool, setGamesToWinMode, setSaveDeck } = deckPreferencesHandlers;

    const formatConfigs = useMemo(() => getLobbyFormatConfigs(user?.featureFlags), [user?.featureFlags]);
    const formats = useMemo(() => getFormatsFromConfig(formatConfigs), [formatConfigs]);
    const lobbyConfig: IMatchConfiguration = useMemo(() => {
        const valueOrDefault = <TValue,>(value: TValue, values: TValue[], defaultValue: TValue) => {
            return values.includes(value) ? value : defaultValue;
        }
        const fmt = valueOrDefault(deckPreferences.matchConfig.format, formats, DefaultFormat.format);
        const config = getFormatConfig(formatConfigs, fmt);
        const cardPools = config?.cardPools ?? [CardPool.Current];
        const gamesToWinModes = config?.gamesToWinModes ?? [GamesToWinMode.BestOfOne];
        return {
            format: fmt,
            cardPool: valueOrDefault(deckPreferences.matchConfig.cardPool, cardPools, cardPools[0]),
            gamesToWinMode: valueOrDefault(deckPreferences.matchConfig.gamesToWinMode, gamesToWinModes, gamesToWinModes[0]),
        }
    }, [deckPreferences.matchConfig.format, deckPreferences.matchConfig.cardPool, deckPreferences.matchConfig.gamesToWinMode, formats, formatConfigs]);

    // only the saved decks that can be played in the chosen format are offered (a 1v1 Twin Suns deck has two leaders)
    const { decks: savedDecks, selectedDeckId } = useMemo(
        () => savedDecksForFormat(allSavedDecks, chosenDeck, lobbyConfig.format),
        [allSavedDecks, chosenDeck, lobbyConfig.format]
    );
    const favoriteDeck = useSwuStatsDecks && isSwuStatsLinked ? chosenDeck : selectedDeckId;

    // Common State
    const [privateGame, setPrivateGame] = useState<boolean>(false);

    // Additional State for Non-Creategame Path
    const [lobbyName, setLobbyName] = useState<string>('');
    const [deckLinkTouched, setDeckLinkTouched] = useState<boolean>(false);
    const isSavedDeckSelectionLoading = showSavedDecks && !useSwuStatsDecks && (userLoading || isLoadingSavedDecks);
    const isSwuStatsDeckSelectionLoading = showSavedDecks && useSwuStatsDecks && isSwuStatsLinked && isLoadingSwuStatsDecks;
    const isNewDeckInputEmpty = !showSavedDecks && deckLink.trim().length === 0;
    const isSwuStatsDeckSource = showSavedDecks && useSwuStatsDecks && isSwuStatsLinked;
    const hasNoSavedDecksAvailable = showSavedDecks &&
        (isSwuStatsDeckSource ? swuStatsDecks.length === 0 : savedDecks.length === 0);
    const isSavedDeckEmpty = showSavedDecks && !favoriteDeck;
    const isCreateGameDisabled = isSavedDeckSelectionLoading || isSwuStatsDeckSelectionLoading || isNewDeckInputEmpty || isSavedDeckEmpty;
    const showDeckLinkRequiredError = deckLinkTouched && isNewDeckInputEmpty;
    // The SWU Stats dropdown renders its own empty-state message in the field, so don't duplicate it there.
    const showSavedDeckHint = isSavedDeckEmpty && !isSavedDeckSelectionLoading &&
        !isSwuStatsDeckSelectionLoading && !(hasNoSavedDecksAvailable && isSwuStatsDeckSource);
    const savedDeckHintText = hasNoSavedDecksAvailable
        ? `${noSavedDecksMessage(lobbyConfig.format)}. Use New Deck to add one.`
        : 'Select a deck to continue.';

    useEffect(() => {
        handleJsonDeck(deckLink);
    }, [deckLink]);

    const handleJsonDeck = (deckLink: string) => {
        const parsedInput = parseInputAsDeckData(deckLink);
        if(parsedInput.type === 'json'){
            setIsJsonDeck(true)
            setSaveDeck(false);
            setError(null,'We do not support saving JSON decks at this time. Please import the deck into a deckbuilder such as SWUDB and use link import.','JSON Decks Notice','warning')
            return;
        }
        clearErrors()
        setIsJsonDeck(false);
    }

    const handleChangeDeckSelectionType = (value: string) => {
        if (value === 'SWU Stats Deck') {
            setShowSavedDecks(true);
            setSwuStatsDeckSource?.(true);
        } else if (value === 'Saved Deck') {
            setShowSavedDecks(true);
            setSwuStatsDeckSource?.(false);
        } else {
            setShowSavedDecks(false);
            setSwuStatsDeckSource?.(false);
        }
        setDeckLinkTouched(false);
        clearErrors();
    }

    // Handle Create Game Submission
    const handleCreateGameSubmitActual = async (testDeckJson?: string) => {
        let userDeck;
        let deckType = 'url';
        // a development test deck, else whether the favourite deck was selected or a decklink was used
        if (testDeckJson) {
            userDeck = testDeckJson;
        } else if(showSavedDecks) {
            if (useSwuStatsDecks && isSwuStatsLinked) {
                // Use SWU Stats deck
                const selectedSwuStatsDeck = swuStatsDecks.find(deck => deck.id.toString() === favoriteDeck);
                userDeck = selectedSwuStatsDeck?.deckLink || '';
            } else {
                // Use saved deck from Karabast
                const selectedDeck = savedDecks.find(deck => deck.deckID === favoriteDeck);
                userDeck = selectedDeck?.deckLink || '';
            }
        }else{
            userDeck = deckLink;
        }

        let deckData = null;
        try {
            const parsedInput = parseInputAsDeckData(userDeck);
            deckType = parsedInput.type;
            if(parsedInput.type === 'url') {
                deckData = userDeck ? await fetchDeckData(userDeck, false) : null;
                if(favoriteDeck && deckData && showSavedDecks) {
                    deckData.deckID = favoriteDeck;
                    deckData.deckLink = userDeck;
                    // SWU Stats decks are not stored in our DB
                    deckData.isPresentInDb = (useSwuStatsDecks && isSwuStatsLinked) ? false : !!user;
                }else if(!showSavedDecks && userDeck && deckData) {
                    deckData.deckLink = userDeck
                    deckData.isPresentInDb = false;
                }
            }else if(parsedInput.type === 'json') {
                deckData = parsedInput.data
            }else{
                setError('Couldn\'t import. Deck is invalid or unsupported deckbuilder',
                    'Incorrect deck format or unsupported deckbuilder.',
                    'Deck Validation Error','error');
                setModalOpen(true);
                // Bail out here: without this return, execution falls through to
                // the create-lobby POST below with deckData still null, so the
                // clear client-side validation error above gets clobbered by a
                // confusing server 400 ("No deck or swudbLink provided"). The
                // other deck-entry forms (DeckSelectionCard, QuickGameForm)
                // already return in this branch.
                return;
            }
        }catch (error){
            clearErrors();
            if (error instanceof DeckFetchError) {
                const content = getDeckFetchErrorContent(error);
                setError(content.summary, content.details, content.title, content.modalType, content.footerLink);
                setModalOpen(true);
            } else if(error instanceof Error){
                setError('Couldn\'t import. Deck is invalid.',undefined,'Deck Validation Error','error');
                setModalOpen(true);
            }
            return;
        }
        try {
            // save deck to storage first!
            if (saveDeck && deckData && deckLink && deckType === 'url'){
                if(user) {
                    await saveDeckToServer(deckData, deckLink, user);
                    deckData.isPresentInDb = true;
                }else{
                    saveDeckToLocalStorage(deckData, deckLink);
                }
            }
            const payload = {
                user: getUserPayload(user),
                deck: deckData,
                isPrivate: privateGame,
                format: lobbyConfig.format,
                lobbyName: lobbyName,
                cardPool: lobbyConfig.cardPool,
                gamesToWinMode: lobbyConfig.gamesToWinMode,
            };
            const response = await fetch(`${process.env.NEXT_PUBLIC_ROOT_URL}/api/create-lobby`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(payload),
                    credentials: 'include'
                }
            );
            const result = await response.json();
            if (!response.ok) {
                if (response.status === 503) {
                    // games are disabled; the refusal carries the maintenance message
                    showGamesDisabled(result.message);
                    return;
                }
                const errors = result.errors || {};
                if(response.status === 403){
                    setError('You must wait at least 20s before creating a new game.',
                        'You left the previous game/lobby abruptly, you can reconnect or wait 20s before starting a new game/lobby. Please use the game/lobby exit buts in the UI and avoid using the back button or closing the browser to leave games.',
                        'Creation not allowed',
                        'error');
                    setModalOpen(true);
                } else if(response.status === 400) {
                    // TODO: better error handling between BE and FE
                    if (result.message?.includes('Invalid game format') || result.message?.includes('You must be logged in')) {
                        setError(null,result.message,'Create Game Error','error');
                    } else if (result.message?.includes('Lobby name contains inappropriate words')) {
                        setError(null,result.message,'Cannot Create Lobby','error');
                    }
                    else {
                        setError('Couldn\'t import. Deck is invalid.',errors,'Deck Validation Error','error');
                    }
                    setModalOpen(true);
                } else {
                    setError('Couldn\'t import. Deck is invalid.',errors,'Deck Validation Error','error');
                    setModalOpen(true);
                }
                return;
            }
            clearErrors();
            router.push('/lobby');
        } catch {
            setError('Error creating game.',undefined,'Server error','error');
            setModalOpen(true);
        }
    };

    const handleCreateGameSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (isCreateGameDisabled) {
            return;
        }
        submitCreateGame();
    };

    /** Opens the lobby with the form's deck, or with `testDeckJson` (the development-only test deck) when given. */
    const submitCreateGame = (testDeckJson?: string) => {
        setFormat(lobbyConfig.format);
        setCardPool(lobbyConfig.cardPool);
        setGamesToWinMode(lobbyConfig.gamesToWinMode);
        handleFormSubmissionWithUndoCheck(() => handleCreateGameSubmitActual(testDeckJson));
    };

    const styles = {
        formControlStyle: {
            mb: '1rem',
        },
        labelTextStyle: {
            mb: '.5em',
            color: 'white',
        },
        labelTextStyleSecondary: {
            color: '#aaaaaa',
            display: 'inline',
        },
        checkboxStyle: {
            color: '#fff',
            '&.Mui-checked': {
                color: '#fff',
            },
            '&.Mui-disabled': {
                color: 'rgba(255, 255, 255, 0.3)',
            },
        },
        checkboxAndRadioGroupTextStyle: {
            color: '#fff',
            fontSize: '1em',
        },
        submitButtonStyle: {
            display: 'block',
            ml: 'auto',
            mr: 'auto',
        },
        errorMessageStyle: {
            color: 'var(--initiative-red);',
            mt: '0.5rem'
        },
        hintMessageStyle: {
            color: '#aaa',
            mt: '0.5rem'
        },
        errorMessageLink:{
            cursor: 'pointer',
            color: 'var(--selection-red);',
            textDecorationColor: 'var(--initiative-red);',
        },
        errorMessageLinkPlain:{
            ml: '2px',
            cursor: 'pointer',
            color: 'white',
            textDecorationColor: 'white',
        },
        manageDecks:{
            mt: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
        },
        manageDecksContainer:{
            display: 'flex',
            justifyContent: 'start',
            width: '100%',
        },
        deckSourceLabel: {
            color: '#aaa',
            fontSize: '0.85rem',
        },
        loadingContainer: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
        }
    }

    // Render SWU Stats decks dropdown
    const renderSwuStatsDecksDropdown = () => {
        if (isLoadingSwuStatsDecks) {
            return (
                <Box sx={styles.loadingContainer}>
                    <CircularProgress size={20} sx={{ color: '#fff', mr: 1 }} />
                    <Typography sx={{ color: '#aaa' }}>Loading SWU Stats decks...</Typography>
                </Box>
            );
        }

        // Sort decks with favorites first
        const sortedSwuStatsDecks = [...swuStatsDecks].sort((a, b) => {
            if (a.isFavorite && !b.isFavorite) return -1;
            if (!a.isFavorite && b.isFavorite) return 1;
            return (a.name || '').localeCompare(b.name || '');
        });

        // Validate that favoriteDeck exists in the list, if not use empty string
        const validatedValue = sortedSwuStatsDecks.some(deck => deck.id.toString() === favoriteDeck) 
            ? favoriteDeck 
            : '';

        const emptyMessage = swuStatsDecksError ? 'Error retrieving SWU Stats decks' : 'No decks found on SWU Stats';

        return (
            <StyledTextField
                select
                value={validatedValue}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    setFavoriteDeck(e.target.value as string)
                }
                disabled={userLoading || isLoadingSwuStatsDecks}
                placeholder="SWU Stats Decks"
                SelectProps={{
                    displayEmpty: true,
                    renderValue: sortedSwuStatsDecks.length === 0
                        ? () => <span style={{ color: swuStatsDecksError ? 'var(--initiative-red)' : '#aaa' }}>{emptyMessage}</span>
                        : undefined,
                }}
            >
                {sortedSwuStatsDecks.length === 0 ? (
                    <MenuItem value="" disabled>
                        {emptyMessage}
                    </MenuItem>
                ) : (
                    sortedSwuStatsDecks.map((deck) => (
                        <MenuItem key={deck.id} value={deck.id.toString()}>
                            {deck.isFavorite ? '★ ' : ''}{deck.name}
                        </MenuItem>
                    ))
                )}
            </StyledTextField>
        );
    };

    // Render Karabast saved decks dropdown
    const renderKarabastDecksDropdown = () => {
        // Validate that favoriteDeck exists in the list, if not use empty string
        const validatedValue = savedDecks.some(deck => deck.deckID === favoriteDeck)
            ? favoriteDeck
            : '';

        return (
            <StyledTextField
                select
                value={validatedValue}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    setFavoriteDeck(e.target.value as string)
                }
                disabled={userLoading || isLoadingSavedDecks}
                placeholder="Favorite Decks"
                SelectProps={{ renderValue: (deckID: string) => <SelectedDeckLabel decks={savedDecks} deckID={deckID} /> }}
            >
                {savedDecks.length === 0 ? (
                    <MenuItem value="" disabled>
                        {noSavedDecksMessage(lobbyConfig.format)}
                    </MenuItem>
                ) : (
                    savedDecks.map((deck) => (
                        <MenuItem key={deck.deckID} value={deck.deckID}>
                            {deck.favourite ? '★ ' : ''}{deck.name}
                        </MenuItem>
                    ))
                )}
            </StyledTextField>
        );
    };

    return (
        <Box >
            <Typography variant="h2">
                Create New Lobby
            </Typography>
            {/* <Typography variant="h3" sx={styles.labelTextStyle}>
                Deck Selection
            </Typography>
            <Divider sx={{ mb: '5px' }}/> */}
            <form onSubmit={handleCreateGameSubmit}>
                <FormControl component="fieldset" fullWidth sx={styles.formControlStyle}>
                    <SegmentedControl
                        name="deckSource"
                        label="Deck source"
                        value={showSavedDecks ? (useSwuStatsDecks && isSwuStatsLinked ? 'SWU Stats Deck' : 'Saved Deck') : 'New Deck'}
                        onChange={handleChangeDeckSelectionType}
                        options={[
                            ...(isSwuStatsLinked ? [{ value: 'SWU Stats Deck', label: 'SWU Stats Deck' }] : []),
                            { value: 'Saved Deck', label: 'Saved Deck' },
                            { value: 'New Deck', label: 'New Deck' },
                        ]}
                    />
                </FormControl>
                {showSavedDecks && !useSwuStatsDecks && (
                    <>
                        <FormControl fullWidth sx={styles.formControlStyle}>
                            {renderKarabastDecksDropdown()}
                            {showSavedDeckHint && (
                                <Typography variant="body1" sx={styles.hintMessageStyle}>
                                    {savedDeckHintText}
                                </Typography>
                            )}
                            <Box sx={styles.manageDecksContainer}>
                                <Button
                                    onClick={handleDeckManagement}
                                    sx={styles.manageDecks}
                                >
                                    Manage&nbsp;Decks
                                </Button>
                            </Box>
                        </FormControl>
                        {errorState.summary && (
                            <Typography variant={'body1'} sx={styles.errorMessageStyle}>
                                {errorState.summary}{' '}
                                <Link
                                    sx={styles.errorMessageLink}
                                    onClick={() => setModalOpen(true)}
                                >Details
                                </Link>
                            </Typography>
                        )}
                    </>
                )}
                {showSavedDecks && useSwuStatsDecks && isSwuStatsLinked && (
                    <>
                        <FormControl fullWidth sx={styles.formControlStyle}>
                            {renderSwuStatsDecksDropdown()}
                            {showSavedDeckHint && (
                                <Typography variant="body1" sx={styles.hintMessageStyle}>
                                    {savedDeckHintText}
                                </Typography>
                            )}
                            <Box sx={styles.manageDecksContainer}>
                                <Button
                                    href="https://swustats.net"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    sx={styles.manageDecks}
                                >
                                    Manage&nbsp;Decks&nbsp;on&nbsp;SWU&nbsp;Stats
                                </Button>
                            </Box>
                        </FormControl>
                        {errorState.summary && (
                            <Typography variant={'body1'} sx={styles.errorMessageStyle}>
                                {errorState.summary}{' '}
                                <Link
                                    sx={styles.errorMessageLink}
                                    onClick={() => setModalOpen(true)}
                                >Details
                                </Link>
                            </Typography>
                        )}
                    </>
                )}
                {!showSavedDecks && (
                    <>
                        {/* Deck Link Input */}
                        <FormControl fullWidth sx={styles.formControlStyle}>
                            <Box sx={styles.labelTextStyle}>
                                Deck link (
                                <Tooltip
                                    arrow={true}
                                    title={
                                        <Box sx={{ whiteSpace: 'pre-line' }}>
                                            {SupportedDeckSources.join('\n')}
                                        </Box>
                                    }
                                >
                                    <Link sx={{ color: 'lightblue', textDecoration: 'underline', textDecorationStyle: 'dotted' }}>
                                        supported deckbuilders
                                    </Link>
                                </Tooltip>
                                )
                                <br />
                                OR paste deck JSON directly
                            </Box>
                            <StyledTextField
                                type="text"
                                value={deckLink}
                                onBlur={() => setDeckLinkTouched(true)}
                                onChange={(e: ChangeEvent<HTMLInputElement>) =>{
                                    clearErrors();
                                    if (e.target.value.trim().length > 0) {
                                        setDeckLinkTouched(false);
                                    }
                                    setDeckLink(e.target.value);
                                    handleJsonDeck(e.target.value);
                                }}
                            />
                            {showDeckLinkRequiredError && (
                                <Typography variant="body1" sx={styles.errorMessageStyle}>
                                    Enter a deck link or paste deck JSON.
                                </Typography>
                            )}
                        </FormControl>
                        {errorState.summary && (
                            <Typography variant={'body1'} sx={styles.errorMessageStyle}>
                                {errorState.summary}{' '}
                                <Link
                                    sx={styles.errorMessageLink}
                                    onClick={() => setModalOpen(true)}
                                >Details
                                </Link>
                            </Typography>
                        )}

                        {/* Save Deck To Favourites Checkbox */}
                        <FormControlLabel
                            sx={{ mb: '1rem' }}
                            control={
                                <Checkbox
                                    sx={styles.checkboxStyle}
                                    disabled={errorState.isJsonDeck}
                                    checked={saveDeck}
                                    onChange={(
                                        e: ChangeEvent<HTMLInputElement>,
                                        checked: boolean
                                    ) => setSaveDeck(checked)}
                                />
                            }
                            label={
                                <Typography sx={styles.checkboxAndRadioGroupTextStyle}>
                                    {errorState.isJsonDeck ? (
                                        <Box>
                                            JSON format cannot be saved.
                                            <Link
                                                sx={styles.errorMessageLinkPlain}
                                                onClick={() => setModalOpen(true)}
                                            >Details
                                            </Link>
                                        </Box>
                                    ) : 'Save Deck List'}
                                </Typography>
                            }
                        />
                    </>
                )}

                <Typography variant="h3" sx={styles.labelTextStyle}>
                    Lobby Settings
                </Typography>
                <Divider sx={{ mb: '5px' }}/>
                {/* Additional Fields for Non-Creategame Path */}

                {/* Beta Announcement */}
                {CurrentGameAnnouncement && <GameAnnouncementBanner announcement={CurrentGameAnnouncement} form="createLobby" />}

                {/* Format Selection */}
                <FormatSelectionForm
                    format={lobbyConfig.format}
                    cardPool={lobbyConfig.cardPool}
                    gamesToWinMode={lobbyConfig.gamesToWinMode}
                    setFormat={setFormat}
                    setCardPool={setCardPool}
                    setGamesToWinMode={setGamesToWinMode}
                    formatConfigs={formatConfigs}
                    isBo3Allowed={isBo3Allowed}
                    styles={styles}
                />
                {/* Privacy Selection */}
                <FormControl component="fieldset" fullWidth sx={styles.formControlStyle}>
                    <SegmentedControl
                        name="lobbyVisibility"
                        label="Lobby visibility"
                        value={privateGame ? 'Private' : 'Public'}
                        onChange={(value) => setPrivateGame(value === 'Private')}
                        options={[
                            { value: 'Public', label: 'Public' },
                            { value: 'Private', label: 'Private' },
                        ]}
                    />
                </FormControl>

                {!privateGame && (
                    <>
                        <FormControl fullWidth sx={styles.formControlStyle}>
                            <Typography variant="body1" sx={styles.labelTextStyle}>
                                Game Name
                            </Typography>
                            <StyledTextField
                                type="text"
                                value={lobbyName}
                                inputProps={{ maxLength: 100 }}
                                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                                    setLobbyName(e.target.value)
                                }
                                placeholder="Game #"
                            />
                        </FormControl>
                    </>
                )}

                {/* Submit Button */}
                <TestDeckButton
                    format={lobbyConfig.format}
                    cardPool={lobbyConfig.cardPool}
                    label="Create Game With Test Deck"
                    tooltip="Development only. Opens the lobby straight away, with the settings above, using a legal deck the local game server builds for the selected format and card pool instead of the deck chosen in this form."
                    onDeck={submitCreateGame}
                >
                    <Button type="submit" disabled={isCreateGameDisabled} variant="contained" sx={{
                        ...styles.submitButtonStyle,
                        '&.Mui-disabled': {
                            backgroundColor: '#404040',
                            color: '#9e9e9e',
                            opacity: 1,
                        },
                    }}>
                        Create Game
                    </Button>
                </TestDeckButton>
            </form>
        </Box>
    );
};

export default React.memo(CreateGameForm);
