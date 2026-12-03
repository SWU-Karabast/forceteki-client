// contexts/GameContext.tsx
/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';
import React, {
    createContext,
    useContext,
    useState,
    ReactNode,
    useEffect,
    useRef,
    useMemo,
} from 'react';
import io, { Socket } from 'socket.io-client';
import { useUser } from './User.context';
import { useSearchParams } from 'next/navigation';
import { usePopup } from './Popup.context';
import { PopupButton, PopupSource } from '@/app/_components/_sharedcomponents/Popup/Popup.types';
import { ZoneName } from '../_constants/constants';
import type { IQueueMatchmakingStatus } from '../_constants/constants';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useDistributionPrompt, IDistributionPromptData } from '@/app/_hooks/useDistributionPrompt';
import { useSoundHandler } from '@/app/_hooks/useSoundHandler';
import { IStatsNotification } from '@/app/_components/_sharedcomponents/Preferences/Preferences.types';
import { hasSelectedCards } from '../_utils/gameStateHelpers';
import { getInitiativePlayerChoice } from '@/app/_components/Gameboard/_subcomponents/InitiativePlayerChoice';
import { useGameMessages, IMessageDelta, IMessageRetransmit } from '@/app/_hooks/useGameMessages';
import { IChatEntry } from '@/app/_components/_sharedcomponents/Chat/ChatTypes';
import { ReplayContext } from '@/app/_contexts/ReplayContextCore';
import { useErrorScreen } from '@/app/_contexts/ErrorScreen.context';
import { IOngoingEffectSummary } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import { emitLobby } from '@/app/_utils/gameLogRequest';

export interface IGameContextType {
    gameState: any;
    gameMessages: IChatEntry[];
    lobbyState: any;
    bugReportState: any;
    playerReportState: any;
    statsSubmitNotification: IStatsNotification | null;
    sendMessage: (message: string, args?: any[]) => void;
    sendGameMessage: (args: any[]) => void;
    getOpponent: (player: string) => string;
    connectedPlayer: string;
    sendLobbyMessage: (args: any[], timeoutMs?: number) => void;
    resetStates: () => void;
    getConnectedPlayerPrompt: () => any;
    updateDistributionPrompt: (uuid: string, amount: number) => void;
    distributionPromptData: IDistributionPromptData | null;
    isSpectator: boolean;
    lastQueueHeartbeat: number;
    queueMatchmakingStatus: IQueueMatchmakingStatus | null;
    isAnonymousPlayer: (player: string) => boolean;
    hasChatDisabled: (player: string) => boolean;
    createNewSocket: () => Socket | undefined;
    gameIsEnded: () => boolean;
    ongoingEffects: IOngoingEffectSummary[];
    hoveredChatCard: {
        id: string | null;
        hover: (id: string) => void;
        clear: () => void;
    };
}

const GameContext = createContext<IGameContextType | undefined>(undefined);

export const GameProvider = ({ children }: { children: ReactNode }) => {
    const [gameState, setGameState] = useState<any>(null);
    const lastGameIdRef = useRef<string | null>(null);
    const [lobbyState, setLobbyState] = useState<any>(null);
    const [bugReportState, setBugReportState] = useState<any>(null);
    const [playerReportState, setPlayerReportState] = useState<any>(null);
    const [statsSubmitNotification, setStatsSubmitNotification] = useState<IStatsNotification | null>(null);
    const [socket, setSocket] = useState<Socket | undefined>(undefined);
    const [lastQueueHeartbeat, setLastQueueHeartbeat] = useState(Date.now());
    const [queueMatchmakingStatus, setQueueMatchmakingStatus] = useState<IQueueMatchmakingStatus | null>(null);
    const [connectedPlayer, setConnectedPlayer] = useState<string>('');
    const { showErrorScreen } = useErrorScreen();
    const { openPopup, clearPopups, prunePromptStatePopups } = usePopup();
    const { user, anonymousUserId } = useUser();
    const [isSpectator, setIsSpectator] = useState<boolean>(false);
    const searchParams = useSearchParams();
    const router = useRouter();
    // owned here because each prompt state starts or clears it as it arrives; GameStateProvider reads and fills it in
    const distributionPrompt = useDistributionPrompt();
    const { clearDistributionPrompt, initDistributionPrompt } = distributionPrompt;
    const { data: session, status } = useSession();
    const { messages: gameMessages, processMessageDeltas, processMessageRetransmit, resetMessages } = useGameMessages();

    // Initialize sound handler with user preferences
    const { playSound } = useSoundHandler({
        enabled: true,
        user:user
    });

    const cardSelectableZones = (gamestate: any, connectedPlayerId: string) => {
        // TODO: Clean this up to make sure cards that target opponent resources and discard bring up the correct popups
        const playerState = gamestate.players[connectedPlayerId];
        const opponentId = Object.keys(gamestate.players).find(id => id !== connectedPlayerId) || '';
        const opponent = gamestate.players[opponentId];
        const zones = [];
        if (playerState?.leaders?.some((leader: any) => leader.selectable) || playerState?.base.selectable) {
            zones.push(`player-${ZoneName.Base}`);
        }
        for (const zoneName in playerState?.cardPiles) {
            if (playerState.cardPiles[zoneName].some((card: any) => card.selectable)) {
                zones.push(`player-${zoneName}`);
            }
        }
        if (opponent?.leaders?.some((leader: any) => leader.selectable) || opponent?.base.selectable) {
            zones.push(`opponent-${ZoneName.Base}`);
        }
        for (const zoneName in opponent?.cardPiles) {
            if (opponent.cardPiles[zoneName].some((card: any) => card.selectable)) {
                zones.push(`opponent-${zoneName}`);
            }
        }
        return zones
    }

    const handleGameStatePopups = (gameState: any, connectedPlayerId: string, isSpectatorMode: boolean) => {
        if (!connectedPlayerId || isSpectatorMode) return;
        if (gameState.players?.[connectedPlayerId]?.promptState) {
            const promptState = gameState.players?.[connectedPlayerId].promptState;

            // we play sound when its the players turn
            if(promptState.playerIsNewlyActive){
                playSound('yourTurn');
            }

            const { buttons, menuTitle, promptTitle, promptDescription, promptUuid, selectCardMode, promptType, dropdownListOptions, perCardButtons, displayCards, selectNumber } = promptState;

            prunePromptStatePopups(promptUuid);
            if (promptType === 'actionWindow') {
                clearDistributionPrompt();
                return;
            }
            else if (promptType === 'distributeAmongTargets') {
                initDistributionPrompt(promptState.distributeAmongTargets);
                return;
            }
            else if (promptType === 'actionSelection' && menuTitle && promptUuid && !selectCardMode) {
                return openPopup('actionTrigger', {
                    uuid: promptUuid,
                    title: menuTitle,
                    buttons: buttons.filter((button: PopupButton) => button.sourceCard),
                    footerButtons: buttons.filter((button: PopupButton) => !button.sourceCard),
                    source: PopupSource.PromptState
                });
            }
            else if (promptType === 'modalEffectSelection' && menuTitle && promptUuid && !selectCardMode) {
                return openPopup('actionTrigger', {
                    uuid: promptUuid,
                    title: menuTitle,
                    description: promptDescription,
                    buttons: buttons.filter((button: PopupButton) => button.sourceCard),
                    footerButtons: buttons.filter((button: PopupButton) => !button.sourceCard),
                    source: PopupSource.PromptState
                });
            }
            else if (hasSelectedCards(gameState, ['groundArena','spaceArena']) && buttons.length == 2) {
                return;
            }
            else if (promptType === 'displayCards') {
                const cards = displayCards.map((card: any) => {
                    return {
                        ...card,
                        uuid: card.cardUuid,
                    };
                });
                return openPopup('select', {
                    uuid: promptUuid,
                    title: promptTitle,
                    description: menuTitle,
                    cards: cards,
                    perCardButtons: perCardButtons,
                    buttons: buttons,
                    source: PopupSource.PromptState
                });
            }
            else if (promptType === 'passDelay') {
                return openPopup('waitDelay', {
                    uuid: promptUuid,
                    title: menuTitle,
                    buttons,
                    source: PopupSource.PromptState
                });
            }
            else if (promptType === 'batchTriggerResolution' && menuTitle && promptUuid && !selectCardMode) {
                const batchData = promptState.batchTriggerResolution ?? {};
                return openPopup('batchTrigger', {
                    uuid: promptUuid,
                    title: menuTitle,
                    sourceCard: batchData.sourceCard,
                    remainingCount: batchData.remainingCount,
                    buttons,
                    source: PopupSource.PromptState
                });
            }
            else if (promptType === 'optionalTrigger' && menuTitle && promptUuid && !selectCardMode) {
                return openPopup('optionalTrigger', {
                    uuid: promptUuid,
                    title: menuTitle,
                    buttons,
                    source: PopupSource.PromptState
                });
            }
            else if (buttons.length > 0 && menuTitle && promptUuid && !selectCardMode) {
                if (promptType === 'triggerWindow') {
                    return openPopup('actionTrigger', {
                        uuid: promptUuid,
                        title: menuTitle,
                        buttons,
                        source: PopupSource.PromptState
                    });
                }
                return openPopup('default', {
                    uuid: promptUuid,
                    title: menuTitle,
                    buttons,
                    source: PopupSource.PromptState,
                    // in the mulligan, the player without the initiative is shown what the player with it has chosen
                    initiativePlayerChoice: getInitiativePlayerChoice(promptState),
                });
            }
            else if (promptType === 'number' && selectNumber && menuTitle && promptUuid && !selectCardMode) {
                return openPopup('number', {
                    uuid: promptUuid,
                    title: promptTitle,
                    description: menuTitle,
                    min: selectNumber.min,
                    max: selectNumber.max,
                    source: PopupSource.PromptState
                });
            }
            else if (dropdownListOptions?.length > 0 && menuTitle && promptUuid && !selectCardMode) {
                return openPopup('dropdown', {
                    uuid: promptUuid,
                    title: promptTitle,
                    description: menuTitle,
                    options: dropdownListOptions,
                    source: PopupSource.PromptState
                });
            }
        }
        const cardSelectionZones = cardSelectableZones(gameState, connectedPlayerId);
        if (cardSelectionZones.length === 1) {
            const opponentId = Object.keys(gameState.players).find(id => id !== connectedPlayerId) || '';
            const { menuTitle, buttons } = gameState.players[connectedPlayerId].promptState;
            switch (cardSelectionZones[0]) {
                case 'player-resources':
                    openPopup('pile', {
                        uuid: `${connectedPlayerId}-resources`,
                        title: 'Your Resources',
                        subtitle: menuTitle,
                        cards: gameState?.players[connectedPlayerId]?.cardPiles['resources'],
                        source: PopupSource.PromptState,
                        buttons: buttons,
                    });
                    break;
                case 'player-discard':
                    openPopup('pile', {
                        uuid: `${connectedPlayerId}-discard`,
                        title: 'Your Discard',
                        subtitle: menuTitle,
                        cards: gameState?.players[connectedPlayerId]?.cardPiles['discard'],
                        source: PopupSource.PromptState,
                        buttons: buttons,
                    });
                    break;
                case 'opponent-resources':
                    openPopup('pile', {
                        uuid: `${opponentId}-resources`,
                        title: 'Opponent Resources',
                        subtitle: menuTitle,
                        cards: gameState?.players[opponentId]?.cardPiles['resources'],
                        source: PopupSource.PromptState,
                        buttons: buttons,
                    });
                    break;
                case 'opponent-discard':
                    openPopup('pile', {
                        uuid: `${opponentId}-discard`,
                        title: 'Opponent Discard',
                        subtitle: menuTitle,
                        cards: gameState?.players[opponentId]?.cardPiles['discard'],
                        source: PopupSource.PromptState,
                        buttons: buttons,
                    });
                    break;
            }
        }
    };

    const createNewSocket = () => {
        // Only proceed when session is loaded (either authenticated or unauthenticated)
        if (status === 'loading') {
            return;
        }

        if (
            process.env.NODE_ENV !== 'development' &&
            (status === 'authenticated' || user?.authenticated) && !session?.jwtToken
        ){
            return;
        }

        const lobbyId = searchParams.get('lobbyId');
        const connectedPlayerId = user?.id || anonymousUserId || '';
        if (!connectedPlayerId) return;
        setConnectedPlayer(connectedPlayerId);
        setQueueMatchmakingStatus(null);
        clearPopups();
        const spectatorParam = searchParams.get('spectator');
        const isSpectatorMode = spectatorParam === 'true';
        setIsSpectator(isSpectatorMode);
        const token = session?.jwtToken;
        // a signed-in session (the local dev users included) is identified by its token alone; only anonymous users send an id
        const identityHint = token
            ? null
            : user
                ? { id: user.id, username: user.username }
                : { username: 'anonymous '+anonymousUserId?.substring(0,6), id: anonymousUserId };
        const newSocket = io(`${process.env.NEXT_PUBLIC_ROOT_URL}`, {
            path: '/ws',
            query: {
                ...(identityHint ? { user: JSON.stringify(identityHint) } : {}),
                lobby: JSON.stringify({ lobbyId:lobbyId ? lobbyId : null }),
                spectator: isSpectatorMode ? 'true' : 'false'
            },
            auth: token ? { token } : undefined,
        });

        newSocket.on('connection_error', (error: any) => {
            setQueueMatchmakingStatus(null);
            console.error('Error joining lobby:', error);
            showErrorScreen({
                title: 'Couldn\'t join the game',
                message: 'We couldn\'t connect you to this game. It may have already ended or no longer exists.',
                detail: typeof error === 'string' ? error : error?.message,
                actions: (dismiss) => [{
                    label: 'Return to main menu',
                    variant: 'concede',
                    onClick: () => {
                        dismiss();
                        router.push('/');
                    },
                }],
            });
        });

        newSocket.on('matchmakingFailed', (error: any) => {
            console.error('Matchmaking failed with error, requeueing:', error);
            resetStates();
        });

        newSocket.on('disconnect', () => {
            setQueueMatchmakingStatus(null);
        });

        newSocket.on('gamestate', (gameState: any) => {
            setQueueMatchmakingStatus(null);
            if(isSpectatorMode){
                setConnectedPlayer(Object.keys(gameState.players)[0])
            }
            if (gameState?.id && gameState.id !== lastGameIdRef.current) {
                clearPopups();
                resetMessages();
                lastGameIdRef.current = gameState.id;
            }

            // Handle message delta if present in gameState
            if (gameState.newMessages !== undefined && gameState.messageOffset !== undefined && gameState.totalMessages !== undefined) {
                const delta: IMessageDelta = {
                    newMessages: gameState.newMessages,
                    messageOffset: gameState.messageOffset,
                    totalMessages: gameState.totalMessages,
                };
                const messagesToRetransmit = processMessageDeltas(delta);
                if (messagesToRetransmit) {
                    // Request retransmit for missing messages
                    if (process.env.NODE_ENV === 'development') {
                        console.log('Requesting retransmit for messages:', messagesToRetransmit.startIndex, 'to', messagesToRetransmit.endIndex);
                    }
                    newSocket.emit('lobby', 'retransmitGameMessages', messagesToRetransmit.startIndex, messagesToRetransmit.endIndex);
                }
            }

            setGameState(gameState);
            if (process.env.NODE_ENV === 'development') {
                const byteSize = new TextEncoder().encode(JSON.stringify(gameState)).length;
                console.log(`Game state received (${byteSize} bytes):`, gameState);
            }
            handleGameStatePopups(gameState, connectedPlayerId, isSpectatorMode);
        });

        newSocket.on('retransmitResponse', (retransmit: IMessageRetransmit) => {
            processMessageRetransmit(retransmit);
            if (process.env.NODE_ENV === 'development') {
                console.log('Message retransmit received:', retransmit);
            }
        });

        newSocket.on('lobbystate', (lobbyState: any) => {
            setQueueMatchmakingStatus(null);
            setLobbyState(lobbyState);
            if (process.env.NODE_ENV === 'development') {
                console.log('Lobby state received:', lobbyState);
            }
        })
        
        newSocket.on('queueHeartbeat', (_serverTime: number, matchmakingStatus?: IQueueMatchmakingStatus) => {
            setLastQueueHeartbeat(Date.now());
            setQueueMatchmakingStatus(matchmakingStatus ?? null);
        });

        newSocket.on('bugReportResult', (result: any) => {
            setBugReportState(result);
        });

        newSocket.on('playerReportResult', (result: any) => {
            setPlayerReportState(result);
        });

        newSocket.on('statsSubmitNotification', (notification: IStatsNotification) => {
            setStatsSubmitNotification(notification);
        });

        // Server requests the player's screen resolution at game start for analytics logging.
        newSocket.on('requestScreenResolution', () => {
            if (typeof window === 'undefined' || !window.screen) return;
            newSocket.emit('lobby', 'reportScreenResolution', {
                width: window.screen.width,
                height: window.screen.height,
            });
        });

        if (socket) {
            socket.disconnect();
        }

        setSocket(newSocket);

        return newSocket;
    };

    useEffect(() => {
        const newSocket = createNewSocket();

        return () => {
            newSocket?.disconnect();
        };
    }, [user, anonymousUserId, openPopup, clearPopups, prunePromptStatePopups, status, session?.jwtToken]);

    const sendMessage = (message: string, args: any[] = []) => {
        if (message === 'manualDisconnect' || message === 'requeue') {
            setQueueMatchmakingStatus(null);
        }
        socket?.emit(message, ...args);
    };

    // GameStateProvider fills in a stateful prompt's distribution before this sends it
    const emitGameMessage = (args: any[]) => {
        const typeOfMessage = args[0];
        // We let the sound handler decide if this is a valid sound action
        try {
            playSound(typeOfMessage);
        } catch (error) {
            console.warn('Error playing sound:', error);
        }

        socket?.emit('game', ...args);
    };

    // With `timeoutMs`, the trailing ack always answers (see emitLobby).
    const sendLobbyMessage = (args: any[], timeoutMs?: number) => emitLobby(socket, args, timeoutMs);

    const resetStates = () => {
        setLobbyState(null);
        setGameState(null);
        setQueueMatchmakingStatus(null);
        resetMessages();
    }

    return (
        <GameStateProvider
            gameState={gameState}
            lobbyState={lobbyState}
            gameMessages={gameMessages}
            connectedPlayer={connectedPlayer}
            isSpectator={isSpectator}
            emitGameMessage={emitGameMessage}
            distributionPrompt={distributionPrompt}
            connection={{
                bugReportState,
                playerReportState,
                statsSubmitNotification,
                sendMessage,
                sendLobbyMessage,
                resetStates,
                lastQueueHeartbeat,
                queueMatchmakingStatus,
                createNewSocket,
            }}
        >
            {children}
        </GameStateProvider>
    );
};

/** What only a live connection to the server provides. */
type IGameConnection = Pick<IGameContextType,
    'bugReportState' | 'playerReportState' | 'statsSubmitNotification' | 'sendMessage' | 'sendLobbyMessage'
    | 'resetStates' | 'lastQueueHeartbeat' | 'queueMatchmakingStatus' | 'createNewSocket'>;

const NoConnection: IGameConnection = {
    bugReportState: null,
    playerReportState: null,
    statsSubmitNotification: null,
    sendMessage: () => {},
    sendLobbyMessage: () => {},
    resetStates: () => {},
    lastQueueHeartbeat: 0,
    queueMatchmakingStatus: null,
    createNewSocket: () => undefined,
};

interface IGameStateProviderProps {
    gameState: any;
    lobbyState?: any;
    gameMessages?: IChatEntry[];
    connectedPlayer: string;
    isSpectator?: boolean;

    /** Sends a message on the `game` socket event, as is: the distribution is already filled in. */
    emitGameMessage: (args: any[]) => void;

    /** GameProvider's, which incoming prompt states start and clear; without one, the provider keeps its own. */
    distributionPrompt?: ReturnType<typeof useDistributionPrompt>;

    /** Without a connection, its parts do nothing (see {@link NoConnection}). */
    connection?: Partial<IGameConnection>;
    children: ReactNode;
}

/**
 * Provides the game context for a given game state, with no socket: what the board reads and how
 * its clicks are sent. GameProvider renders it with the live state; tests and tools render it with
 * a state of their own.
 */
export const GameStateProvider = ({
    gameState,
    lobbyState = null,
    gameMessages = [],
    connectedPlayer,
    isSpectator = false,
    emitGameMessage,
    distributionPrompt,
    connection,
    children,
}: IGameStateProviderProps) => {
    const [hoveredChatCardId, setHoveredCardId] = useState<string | null>(null);
    const ownDistributionPrompt = useDistributionPrompt();
    const { distributionPromptData, setDistributionPrompt, clearDistributionPrompt } = distributionPrompt ?? ownDistributionPrompt;

    const ongoingEffects: IOngoingEffectSummary[] = React.useMemo(
        () => gameState?.ongoingEffects ?? [],
        [gameState?.ongoingEffects],
    );

    const sendGameMessage = (args: any[]) => {
        if (args[0] === 'statefulPromptResults') {
            args = [args[0], distributionPromptData, args[2]]
            clearDistributionPrompt();
        }
        emitGameMessage(args);
    };

    const getOpponent = (player: string) => {
        if (gameState) {
            const playerNames = Object.keys(gameState.players);
            return playerNames.find((name) => name !== player) || '';
        }
        if (lobbyState) {
            return lobbyState.users.find((p: any) => p.id !== player)?.id || '';
        }
        return '';
    };

    const isAnonymousPlayer = (player: string): boolean => {
        if (lobbyState) {
            return lobbyState.users.find((p: any) => p.id === player)?.authenticated === false;
        }
        return true; // Default to true if we can't determine
    };

    const hasChatDisabled = (player: string): boolean => {
        if (lobbyState) {
            return !!lobbyState.users.find((p: any) => p.id === player)?.chatDisabled;
        }
        return false; // Default to false if we can't determine
    }

    const getConnectedPlayerPrompt = () => {
        if (!gameState) return '';
        return gameState.players[connectedPlayer]?.promptState;
    }

    const updateDistributionPrompt = (uuid: string, amount: number) => {
        const promptData = gameState.players[connectedPlayer]?.promptState?.distributeAmongTargets;
        setDistributionPrompt(uuid, amount, promptData);
    };

    const gameIsEnded = () => !!gameState?.winners?.length

    return (
        <GameContext.Provider
            value={{
                ...NoConnection,
                ...connection,
                gameState,
                gameMessages,
                lobbyState,
                sendGameMessage,
                connectedPlayer,
                getOpponent,
                getConnectedPlayerPrompt,
                updateDistributionPrompt,
                distributionPromptData,
                isSpectator,
                isAnonymousPlayer,
                hasChatDisabled,
                gameIsEnded,
                ongoingEffects,
                hoveredChatCard: {
                    id: hoveredChatCardId,
                    hover: setHoveredCardId,
                    clear: () => setHoveredCardId(null)
                }
            }}
        >
            {children}
        </GameContext.Provider>
    );
};

const noopFn = () => {};
const noopStringFn = () => '';
const noopBoolFn = () => false;

// Inert defaults spread under the ReplayContext fields for the replay viewer's useGame value
// (useGame throws when neither provider is present). Hoisted to module scope so consumers get a stable reference and avoid
// unnecessary re-renders.
const FALLBACK_GAME_CONTEXT: IGameContextType = {
    gameState: null,
    gameMessages: [],
    lobbyState: null,
    bugReportState: null,
    playerReportState: null,
    statsSubmitNotification: null,
    sendMessage: noopFn,
    sendGameMessage: noopFn,
    connectedPlayer: '',
    getOpponent: noopStringFn,
    // No socket here: a timed ack is answered with the not-connected error, like a dropped socket.
    sendLobbyMessage: (args: any[], timeoutMs?: number) => emitLobby(null, args, timeoutMs),
    resetStates: noopFn,
    getConnectedPlayerPrompt: noopFn,
    updateDistributionPrompt: noopFn,
    distributionPromptData: null,
    isSpectator: true,
    lastQueueHeartbeat: 0,
    queueMatchmakingStatus: null,
    isAnonymousPlayer: noopBoolFn,
    hasChatDisabled: noopBoolFn,
    gameIsEnded: noopBoolFn,
    createNewSocket: noopFn,
    ongoingEffects: [],
    hoveredChatCard: { id: null, hover: noopFn, clear: noopFn },
} as IGameContextType;

export const useGame = () => {
    const context = useContext(GameContext);
    // Always call useContext for ReplayContext (Rules of Hooks — same order every render).
    // Imported from ReplayContextCore, not Replay.context, so a live-game page does not
    // bundle the replay engine; neither module imports Game.context, so there is no cycle.
    const replayContext = useContext(ReplayContext);

    // When outside a GameProvider (e.g., /Replay page), pull board state from ReplayContext
    // so the board components get the correct connectedPlayer and gameState. Memoized so
    // consumers see one object per replay frame instead of one per render. The replay is a
    // finished game watched by a non-player: spectator, ended, no lobby, no chat.
    const replayGame = useMemo<IGameContextType | null>(() => (replayContext ? {
        ...FALLBACK_GAME_CONTEXT,
        gameState: replayContext.gameState,
        connectedPlayer: replayContext.connectedPlayer,
        getOpponent: replayContext.getOpponent,
        gameMessages: [],
        isSpectator: true,
        gameIsEnded: () => true,
        lobbyState: null,
        ongoingEffects: replayContext.ongoingEffects,
    } as IGameContextType : null), [replayContext]);

    if (context) {
        return context;
    }
    if (replayGame) {
        return replayGame;
    }

    // No GameProvider AND no ReplayContext — this is genuine misuse. Fail loudly
    // rather than silently returning a no-op fallback (which would turn every
    // consumer into a dead, click-swallowing spectator view).
    throw new Error('useGame must be used within a GameProvider or GameStateProvider (or a ReplayProvider for the replay viewer)');
};

/**
 * Like {@link useGame}, but returns undefined instead of throwing when there is no
 * GameProvider (e.g. on the home page). Use this from components shared between the
 * game board and non-game pages that only need the game context when it exists.
 */
export const useGameOptional = () => useContext(GameContext);
