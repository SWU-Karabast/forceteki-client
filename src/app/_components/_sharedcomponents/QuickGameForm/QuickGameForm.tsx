import React, { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import {
    Box,
    Button,
    Checkbox,
    CircularProgress,
    FormControl,
    FormControlLabel,
    FormLabel,
    Link,
    MenuItem,
    Tooltip,
    Typography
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
import { GamesToWinMode, SupportedDeckSources, SwuGameFormat, QueueFormatConfigs, IMatchConfiguration, DefaultFormat, CardPool, getFormatsFromConfig, getFormatConfig, MatchmakingCompetitivenessPreference, MatchmakingPreferenceLabels } from '@/app/_constants/constants';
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
import FormatInfoPopup from '../FormatSelectionForm/FormatInfoPopup';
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

interface IQuickGameFormProps {
    deckPreferences: IDeckPreferences;
    deckPreferencesHandlers: IDeckPreferencesHandlers;
    deckLink: string;
    setDeckLink: (value: string) => void;
    savedDecks: StoredDeck[];
    isLoadingSavedDecks: boolean;
    handleDeckManagement: () => void;
    handleFormSubmissionWithUndoCheck: (originalSubmissionFn: () => void) => void;
    errorState: DeckErrorState;
    setError: (summary: string | null, details?: IDeckValidationFailures | string, title?: string, modalType?: 'error' | 'warning', footerLink?: { label: string }) => void;
    clearErrors: () => void;
    setIsJsonDeck: (value: boolean) => void;
    setModalOpen: (value: boolean) => void;
    isBo3Allowed: boolean;
    // SWU Stats integration props
    swuStatsDecks: ISwuStatsDeckItem[];
    isSwuStatsLinked: boolean;
    useSwuStatsDecks: boolean;
    setSwuStatsDeckSource: (value: boolean) => void;
    isLoadingSwuStatsDecks: boolean;
    swuStatsDecksError: boolean;
}

const QuickGameForm: React.FC<IQuickGameFormProps> = ({
    deckPreferences,
    deckPreferencesHandlers,
    deckLink,
    setDeckLink,
    savedDecks: allSavedDecks,
    isLoadingSavedDecks,
    handleDeckManagement,
    handleFormSubmissionWithUndoCheck,
    errorState,
    setError,
    clearErrors,
    setIsJsonDeck,
    setModalOpen,
    isBo3Allowed,
    // SWU Stats integration
    swuStatsDecks,
    isSwuStatsLinked,
    useSwuStatsDecks,
    setSwuStatsDeckSource,
    isLoadingSwuStatsDecks,
    swuStatsDecksError
}) => {
    const router = useRouter();
    const { user, isLoading: userLoading } = useUser();
    const { showGamesDisabled } = useServerSettingsActions();
    
    const { showSavedDecks, favoriteDeck: chosenDeck, saveDeck } = deckPreferences;
    const { setShowSavedDecks, setFavoriteDeck, setFormat, setCardPool, setGamesToWinMode, setSaveDeck } = deckPreferencesHandlers;

    const formatConfigs = QueueFormatConfigs;
    const formats = getFormatsFromConfig(formatConfigs);
    const queueConfig: IMatchConfiguration = useMemo(() => {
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
        () => savedDecksForFormat(allSavedDecks, chosenDeck, queueConfig.format),
        [allSavedDecks, chosenDeck, queueConfig.format]
    );
    const favoriteDeck = useSwuStatsDecks && isSwuStatsLinked ? chosenDeck : selectedDeckId;

    // Common State
    const [queueState, setQueueState] = useState<boolean>(false)
    const [matchmakingInfoOpen, setMatchmakingInfoOpen] = useState(false);
    const [matchmakingPreference, setMatchmakingPreference] = useState<MatchmakingCompetitivenessPreference>(() => {
        const stored = localStorage.getItem('matchmakingPreference');
        return Object.values(MatchmakingCompetitivenessPreference).find((preference) => preference === stored) ?? MatchmakingCompetitivenessPreference.NoPreference;
    });
    const [deckLinkTouched, setDeckLinkTouched] = useState<boolean>(false);
    const isSavedDeckSelectionLoading = showSavedDecks && !useSwuStatsDecks && (userLoading || isLoadingSavedDecks);
    const isSwuStatsDeckSelectionLoading = showSavedDecks && useSwuStatsDecks && isSwuStatsLinked && isLoadingSwuStatsDecks;
    const isNewDeckInputEmpty = !showSavedDecks && deckLink.trim().length === 0;
    const isSwuStatsDeckSource = showSavedDecks && useSwuStatsDecks && isSwuStatsLinked;
    const hasNoSavedDecksAvailable = showSavedDecks &&
        (isSwuStatsDeckSource ? swuStatsDecks.length === 0 : savedDecks.length === 0);
    const isSavedDeckEmpty = showSavedDecks && !favoriteDeck;
    const isJoinQueueDisabled = queueState || isSavedDeckSelectionLoading || isSwuStatsDeckSelectionLoading || isNewDeckInputEmpty || isSavedDeckEmpty;
    const showDeckLinkRequiredError = deckLinkTouched && isNewDeckInputEmpty;
    // The SWU Stats dropdown renders its own empty-state message in the field, so don't duplicate it there.
    const showSavedDeckHint = isSavedDeckEmpty && !isSavedDeckSelectionLoading &&
        !isSwuStatsDeckSelectionLoading && !(hasNoSavedDecksAvailable && isSwuStatsDeckSource);
    const savedDeckHintText = hasNoSavedDecksAvailable
        ? `${noSavedDecksMessage(queueConfig.format)}. Use New Deck to add one.`
        : 'Select a deck to continue.';

    // Timer ref for clearing the inline text after 5s

    useEffect(() => {
        handleJsonDeck(deckLink);
    }, [deckLink]);

    useEffect(() => {
        localStorage.setItem('matchmakingPreference', matchmakingPreference);
    }, [matchmakingPreference]);

    const handleChangeDeckSelectionType = (value: string) => {
        if (value === 'SWU Stats Deck') {
            setShowSavedDecks(true);
            setSwuStatsDeckSource(true);
        } else if (value === 'Saved Deck') {
            setShowSavedDecks(true);
            setSwuStatsDeckSource(false);
        } else {
            setShowSavedDecks(false);
            setSwuStatsDeckSource(false);
        }
        setDeckLinkTouched(false);
        clearErrors();
    }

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

    // Handle Create Game Submission
    const handleJoinGameQueueActual = async (testDeckJson?: string) => {
        setQueueState(true);
        // Get the deck link - either a development test deck, the selected favorite, SWU Stats deck, or direct input
        let userDeck = '';
        let deckType = 'url';
        if (testDeckJson) {
            userDeck = testDeckJson;
        } else if(showSavedDecks) {
            if (useSwuStatsDecks && isSwuStatsLinked) {
                // Use SWU Stats deck
                const selectedSwuStatsDeck = swuStatsDecks.find(deck => deck.id.toString() === favoriteDeck);
                if (selectedSwuStatsDeck?.deckLink) {
                    userDeck = selectedSwuStatsDeck.deckLink;
                }
            } else {
                // Use saved deck from Karabast
                const selectedDeck = savedDecks.find(deck => deck.deckID === favoriteDeck);
                if (selectedDeck?.deckLink) {
                    userDeck = selectedDeck.deckLink;
                }
            }
        } else {
            userDeck = deckLink;
        }
        let deckData = null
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
                setQueueState(false);
                setError('Couldn\'t import. Deck is invalid or unsupported deckbuilder','Incorrect deck format or unsupported deckbuilder.','Deck Validation Error','error');
                setModalOpen(true)
                return;
            }
        }catch (error){
            setQueueState(false);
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
            // Save the deck if needed first!
            if (saveDeck && deckData && userDeck && deckType === 'url') {
                if(user) {
                    await saveDeckToServer(deckData, userDeck, user);
                    deckData.isPresentInDb = true;
                }else{
                    saveDeckToLocalStorage(deckData, userDeck);
                }
            }

            const payload = {
                user: getUserPayload(user),
                deck: deckData,
                format: queueConfig.format,
                cardPool: queueConfig.cardPool,
                gamesToWinMode: queueConfig.gamesToWinMode,
                matchmakingCompetitivenessPreference: matchmakingPreference,
            };
            const response = await fetch(`${process.env.NEXT_PUBLIC_ROOT_URL}/api/enter-queue`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(payload),
                    credentials:'include'
                }
            );
            const result = await response.json();
            if (!response.ok) {
                if (response.status === 503) {
                    // games are disabled; the refusal carries the maintenance message
                    setQueueState(false);
                    showGamesDisabled(result.message);
                    return;
                }
                const errors = result.errors || {};
                if (response.status === 403) {
                    setQueueState(false)
                    setError('You must wait at least 20s before creating a new game.',
                        'You left the previous game/lobby abruptly or are still in one. You can reconnect or wait 20s before starting a new game/lobby. Please use the game/lobby exit buttons in the UI and avoid using the back button or closing the browser to leave games.',
                        'Matchmaking not allowed',
                        'error');
                    setModalOpen(true)
                }else if(response.status === 400) {
                    // TODO: better error handling between BE and FE
                    if (result.message?.includes('Invalid game format') || result.message?.includes('Invalid matchmaking competitiveness preference') || result.message?.includes('You must be logged in')) {
                        setError(null,result.message,'Join Queue Error','error');
                    } else {
                        setError('Couldn\'t import. Deck is invalid.',errors,'Deck Validation Error','error');
                    }
                    setQueueState(false);
                    setModalOpen(true)
                } else {
                    setQueueState(false);
                    setError('Server error, please try again. If the issue persists, please let us know in the Karabast discord.',
                        errors,'Matchmaking Error','error');
                    setModalOpen(true)
                }
                return
            }
            clearErrors()
            router.push('/quickGame');
        } catch {
            setQueueState(false);
            setError('Error creating game.',undefined,'Server error','error');
            setModalOpen(true)
        }
    };

    const handleJoinGameQueue = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (isJoinQueueDisabled) {
            return;
        }
        submitJoinQueue();
    };

    /** Joins the queue with the form's deck, or with `testDeckJson` (the development-only test deck) when given. */
    const submitJoinQueue = (testDeckJson?: string) => {
        setFormat(queueConfig.format);
        setCardPool(queueConfig.cardPool);
        setGamesToWinMode(queueConfig.gamesToWinMode)
        handleFormSubmissionWithUndoCheck(() => handleJoinGameQueueActual(testDeckJson));
    };

    const styles = {
        formControlStyle: {
            mb: '1rem',
        },
        labelTextStyle: {
            mb: '.5em',
            color: 'white',
        },
        preferenceLabelRow: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            flexWrap: 'wrap',
            gap: '0.25rem 0.5rem',
        },
        learnMoreStyle: {
            color: 'lightblue',
            textDecoration: 'underline',
            textDecorationStyle: 'dotted',
            fontSize: '0.7rem',
            cursor: 'pointer',
            '&:hover': { color: '#6BA3BE' },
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
            mt: '5px',
        },
        errorMessageStyle: {
            color: 'var(--initiative-red);',
            mt: '0.5rem'
        },
        hintMessageStyle: {
            color: '#aaa',
            mt: '0.5rem'
        },
        errorMessageLinkPlain:{
            ml: '2px',
            cursor: 'pointer',
            color: 'white',
            textDecorationColor: 'white',
        },
        errorMessageLink:{
            cursor: 'pointer',
            color: 'var(--selection-red);',
            textDecorationColor: 'var(--initiative-red);',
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
            return a.name.localeCompare(b.name);
        });

        const emptyMessage = swuStatsDecksError ? 'Error retrieving SWU Stats decks' : 'No decks found on SWU Stats';

        return (
            <StyledTextField
                select
                value={favoriteDeck}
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
    const renderKarabastDecksDropdown = () => (
        <StyledTextField
            select
            value={favoriteDeck}
            onChange={(e: ChangeEvent<HTMLInputElement>) =>
                setFavoriteDeck(e.target.value as string)
            }
            disabled={userLoading || isLoadingSavedDecks}
            placeholder="Favorite Decks"
            SelectProps={{ renderValue: (deckID: string) => <SelectedDeckLabel decks={savedDecks} deckID={deckID} /> }}
        >
            {savedDecks.length === 0 ? (
                <MenuItem value="" disabled>
                    {noSavedDecksMessage(queueConfig.format)}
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

    return (
        <Box >
            <Typography variant="h2">
                Join Matchmaking Queue
            </Typography>
            <form onSubmit={handleJoinGameQueue}>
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
                )}
                {showSavedDecks && useSwuStatsDecks && isSwuStatsLinked && (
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
                                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                                    clearErrors()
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

                <FormControl component="fieldset" fullWidth aria-label="Matchmaking Preference" disabled={queueState} sx={styles.formControlStyle}>
                    <FormLabel
                        id="matchmaking-preference-label"
                        component="legend"
                        sx={{
                            ...styles.labelTextStyle,
                            width: '100%',
                            '&.Mui-focused': { color: styles.labelTextStyle.color },
                        }}
                    >
                        <Box component="span" sx={styles.preferenceLabelRow}>
                            <Box component="span">Matchmaking Preference</Box>
                            <Link
                                component="button"
                                type="button"
                                underline="hover"
                                aria-label="About Matchmaking Preference"
                                sx={styles.learnMoreStyle}
                                onClick={() => setMatchmakingInfoOpen(true)}
                            >
                                About Matchmaking Preference
                            </Link>
                        </Box>
                    </FormLabel>
                    <SegmentedControl
                        name="matchmakingPreference"
                        label="Matchmaking Preference"
                        value={matchmakingPreference}
                        onChange={setMatchmakingPreference}
                        disabled={queueState}
                        options={Object.values(MatchmakingCompetitivenessPreference).map((preference) => ({
                            value: preference,
                            label: MatchmakingPreferenceLabels[preference],
                            description: preference === MatchmakingCompetitivenessPreference.NoPreference ? '(Shortest Wait)' : undefined,
                        }))}
                    />
                    <Typography variant="body2" sx={styles.hintMessageStyle}>
                        Matching broadens over time if no opponents are found
                    </Typography>
                </FormControl>

                {/* Beta Announcement */}
                {CurrentGameAnnouncement && <GameAnnouncementBanner announcement={CurrentGameAnnouncement} form="quickMatch" />}

                <FormatSelectionForm
                    format={queueConfig.format}
                    cardPool={queueConfig.cardPool}
                    gamesToWinMode={queueConfig.gamesToWinMode}
                    setFormat={setFormat}
                    setCardPool={setCardPool}
                    setGamesToWinMode={setGamesToWinMode}
                    formatConfigs={formatConfigs}
                    isBo3Allowed={isBo3Allowed}
                    styles={styles}
                />

                {/* Submit Button */}
                <TestDeckButton
                    format={queueConfig.format}
                    cardPool={queueConfig.cardPool}
                    label="Queue With Test Deck"
                    tooltip="Development only. Joins the queue straight away with a legal deck the local game server builds for the format and card pool selected above, instead of the deck chosen in this form."
                    onDeck={submitJoinQueue}
                    disabled={queueState}
                >
                    <Button type="submit" disabled={isJoinQueueDisabled} variant="contained" sx={{ ...styles.submitButtonStyle,
                        '&.Mui-disabled': {
                            backgroundColor: '#404040',
                            color: '#9e9e9e',
                            opacity: 1,
                        },
                        mb: '1rem',
                    }}>
                        {queueState ? 'Queueing...' : 'Join Queue'}
                    </Button>
                </TestDeckButton>
            </form>
            <FormatInfoPopup
                open={matchmakingInfoOpen}
                onClose={() => setMatchmakingInfoOpen(false)}
                topic="matchmakingPreference"
                formatConfigs={formatConfigs}
            />
        </Box>
    );
};

export default React.memo(QuickGameForm);
