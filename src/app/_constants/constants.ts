import { supportedDeckHosts } from '../_utils/deckProviders/core/registry';

export enum MatchmakingType {
    PublicLobby= 'publicLobby',
    PrivateLobby = 'privateLobby',
    Quick = 'quick',
}

export enum SwuGameFormat {
    Premier = 'premier',
    Eternal = 'eternal',
    Limited = 'limited',
    Open = 'open',
    FauxSuns = 'fauxSuns',
}

export enum CardPool {
    Current = 'current',
    NextSet = 'nextSet',
    Unlimited = 'unlimited',
}

/**
 * Cache-bust version appended to S3 card/token image URLs as `?v=N`.
 * Bump this any time we need browsers to re-fetch cached images.
 * See images-scripts/process_cards.py for the server-side upload story.
 */
export const CARD_IMAGE_CACHE_VERSION = 4;

/** Invite link to the Karabast Discord. */
export const DiscordInviteUrl = 'https://discord.gg/hKRaqHND4v';

/** The player ticketing channel on the Karabast Discord. */
export const PlayerTicketingChannelUrl = 'https://discord.com/channels/1220057752961814568/1417680409151410226/1418301240525193348';

/** Discord's help article on verifying the email address of a Discord account. */
export const DiscordVerifyEmailHelpUrl = 'https://support.discord.com/hc/en-us/articles/213219267-Resending-Verification-Email';

/** Declared in the order the mod page lists roles. */
export enum ServerRole {
    Admin = 'admin',
    Developer = 'developer',
    Moderator = 'moderator',
    Contributor = 'contributor',
}

/** The server's feature flags. Admins assign them from the mod page; `user.featureFlags` has the ones sent to the client. */
export enum FeatureFlag {}

export enum GamesToWinMode {
    BestOfOne = 'bestOfOne',
    BestOfThree = 'bestOfThree',
}

export enum MatchmakingCompetitivenessPreference {
    Competitive = 'competitiveTesting',
    NoPreference = 'noPreference',
    Casual = 'casualBrewing',
}

export const MatchmakingPreferenceLabels: Record<MatchmakingCompetitivenessPreference, string> = {
    [MatchmakingCompetitivenessPreference.Competitive]: 'Competitive',
    [MatchmakingCompetitivenessPreference.NoPreference]: 'No Preference',
    [MatchmakingCompetitivenessPreference.Casual]: 'Casual',
};

export enum MatchmakingCompetitivenessPreferenceSearchStage {
    SamePreferenceOnly = 'samePreferenceOnly',
    IncludesNoPreference = 'includesNoPreference',
    AnyPreference = 'anyPreference',
}

export interface IMatchmakingCompetitivenessStatus {
    preference: MatchmakingCompetitivenessPreference;
    stage: MatchmakingCompetitivenessPreferenceSearchStage;
    allowedOpponentPreferences: MatchmakingCompetitivenessPreference[];
    nextExpansionAt: number | null;
}

export interface IQueueMatchmakingStatus {
    searchStartedAt: number;
    serverTime: number;
    competitiveness: IMatchmakingCompetitivenessStatus;
}

export enum RematchMode {
    Regular = 'regular',
    Reset = 'reset',
    Bo1ConvertToBo3 = 'bo1ConvertToBo3',
    NewBo3 = 'newBo3'
}

export interface IMatchConfiguration {
    format: SwuGameFormat;
    cardPool: CardPool;
    gamesToWinMode: GamesToWinMode;
}

export const DefaultFormat: IMatchConfiguration = {
    format: SwuGameFormat.Premier,
    cardPool: CardPool.Current,
    gamesToWinMode: GamesToWinMode.BestOfOne,
}

// Per-format config describing what card pools and match types are allowed
export interface IFormatModeConfig {
    format: SwuGameFormat;
    cardPools: CardPool[];
    gamesToWinModes: GamesToWinMode[];
}

export const LobbyFormatConfigs: IFormatModeConfig[] = [
    { format: SwuGameFormat.Premier, cardPools: [CardPool.Current], gamesToWinModes: [GamesToWinMode.BestOfOne, GamesToWinMode.BestOfThree] },
    { format: SwuGameFormat.Eternal, cardPools: [CardPool.Current], gamesToWinModes: [GamesToWinMode.BestOfOne, GamesToWinMode.BestOfThree] },
    { format: SwuGameFormat.Open, cardPools: [CardPool.Unlimited], gamesToWinModes: [GamesToWinMode.BestOfOne, GamesToWinMode.BestOfThree] },
    { format: SwuGameFormat.Limited, cardPools: [CardPool.Current, CardPool.Unlimited], gamesToWinModes: [GamesToWinMode.BestOfOne, GamesToWinMode.BestOfThree] },
    { format: SwuGameFormat.FauxSuns, cardPools: [CardPool.Unlimited], gamesToWinModes: [GamesToWinMode.BestOfOne] },
];

/** Lobby formats only some users may create, with the feature flag that lets them. The server refuses them to everyone else. */
const LobbyFormatFeatureFlags: Partial<Record<SwuGameFormat, FeatureFlag>> = {};

/**
 * The lobby formats this user may create: every one in `LobbyFormatConfigs` that needs no feature flag, or whose flag
 * is on for them. In development every flag counts as on, as it does on a local server with no database.
 */
export function getLobbyFormatConfigs(featureFlags?: Partial<Record<FeatureFlag, boolean>>): IFormatModeConfig[] {
    return LobbyFormatConfigs.filter((config) => {
        const flag = LobbyFormatFeatureFlags[config.format];
        return !flag || process.env.NODE_ENV === 'development' || featureFlags?.[flag] === true;
    });
}

export const QueueFormatConfigs: IFormatModeConfig[] = [
    { format: SwuGameFormat.Premier, cardPools: [CardPool.Current], gamesToWinModes: [GamesToWinMode.BestOfOne, GamesToWinMode.BestOfThree] },
    { format: SwuGameFormat.Eternal, cardPools: [CardPool.Current], gamesToWinModes: [GamesToWinMode.BestOfOne, GamesToWinMode.BestOfThree] },
    { format: SwuGameFormat.Limited, cardPools: [CardPool.Current], gamesToWinModes: [GamesToWinMode.BestOfOne] },
];

// Helper to get the list of formats from a config array
export const getFormatsFromConfig = (configs: IFormatModeConfig[]): SwuGameFormat[] =>
    configs.map((c) => c.format);

// Helper to look up config for a specific format
export const getFormatConfig = (configs: IFormatModeConfig[], format: SwuGameFormat): IFormatModeConfig | undefined =>
    configs.find((c) => c.format === format);

/** Whether a lobby of this format may play a best-of-three set. The server refuses to convert a game of any other to one. */
export const isBestOfThreeFormat = (format: SwuGameFormat): boolean =>
    getFormatConfig(LobbyFormatConfigs, format)?.gamesToWinModes.includes(GamesToWinMode.BestOfThree) ?? false;

export const GamesToWinModeLabels: Record<GamesToWinMode, string> = {
    [GamesToWinMode.BestOfOne]: 'Best-of-One',
    [GamesToWinMode.BestOfThree]: 'Best-of-Three',
}

export const CardPoolLabels: Record<CardPool, string> = {
    [CardPool.Current]: 'Current',
    [CardPool.NextSet]: 'Next Set',
    [CardPool.Unlimited]: 'Unlimited',
}

export const FormatLabels: Record<SwuGameFormat, string> = {
    [SwuGameFormat.Premier]: 'Premier',
    [SwuGameFormat.Open]: 'Open',
    [SwuGameFormat.Eternal]: 'Eternal',
    [SwuGameFormat.Limited]: 'Limited',
    [SwuGameFormat.FauxSuns]: '1v1 Twin Suns',
};

export const FormatTagLabels: Record<SwuGameFormat, string> = {
    [SwuGameFormat.Premier]: 'Premier',
    [SwuGameFormat.Open]: 'Open',
    [SwuGameFormat.Eternal]: 'Eternal',
    [SwuGameFormat.Limited]: 'Limited',
    [SwuGameFormat.FauxSuns]: '1v1 Twin Suns',
};

export const SupportedDeckSources: readonly string[] = supportedDeckHosts;

export enum ZoneName {
    Base = 'base',
    Capture = 'capture',
    Deck = 'deck',
    Discard = 'discard',
    GroundArena = 'groundArena',
    Hand = 'hand',
    OutsideTheGame = 'outsideTheGame',
    Resource = 'resource',
    SpaceArena = 'spaceArena',
}

/**
 * Where a resource revealed to be played using Plot stands. The server sends it as the card's `revealedForPlot`, and
 * sends the card face up to everyone, from the reveal until the triggers of the leader's deploy are all done.
 */
export enum PlotRevealStatus {

    /** Its controller has yet to play it or pass on it */
    Pending = 'pending',

    /** Its controller passed on it, or could not play it */
    Passed = 'passed',
}

/**
 * In the regroup phase's resource step, what the opponent who has the initiative has chosen. The server sends it in the
 * prompt state of the player without the initiative only, as `opponentResourceChoice`.
 */
export enum OpponentResourceChoice {
    NotChosen = 'notChosen',
    Resourced = 'resourced',
    Passed = 'passed',
}

/**
 * In the setup phase's mulligan, what the opponent who has the initiative has chosen. The server sends it in the prompt
 * state of the player without the initiative only, as `opponentMulliganChoice`.
 */
export enum OpponentMulliganChoice {
    NotChosen = 'notChosen',
    Mulligan = 'mulligan',
    Keep = 'keep',
}

/**
 * What an undo would do now, as the server reports it for each player: the quick undo in
 * `availableSnapshots.quickSnapshotAvailable`, and an undo to the start of the latest action or regroup phase in
 * `availableSnapshots.phaseSnapshotsAvailable`. The server takes an undo that is free or a request; it refuses any other.
 */
export enum QuickUndoAvailableState {
    NoSnapshotAvailable = 'noSnapshotAvailable',
    UndoRequestsBlocked = 'undoRequestsBlocked',
    FreeUndoAvailable = 'freeUndoAvailable',
    RequestUndoAvailable = 'requestUndoAvailable',
    WaitingForConfirmation = 'waitingForConfirmation',
}

// Bo3 Set End Result types
export enum Bo3SetEndedReason {
    Concede = 'concede',
    OnePlayerLobbyTimeout = 'onePlayerLobbyTimeout',
    BothPlayersLobbyTimeout = 'bothPlayersLobbyTimeout',
    WonTwoGames = 'wonTwoGames',
}

export interface IBo3ConcedeResult {
    endedReason: Bo3SetEndedReason.Concede;
    concedingPlayerId: string;
}

export interface IBo3OnePlayerTimeoutResult {
    endedReason: Bo3SetEndedReason.OnePlayerLobbyTimeout;
    timeoutPlayerId: string;
}

export interface IBo3BothPlayersTimeoutResult {
    endedReason: Bo3SetEndedReason.BothPlayersLobbyTimeout;
}

export interface IBo3WonGamesResult {
    endedReason: Bo3SetEndedReason.WonTwoGames;
}

export type IBo3SetEndResult = IBo3ConcedeResult | IBo3OnePlayerTimeoutResult | IBo3BothPlayersTimeoutResult | IBo3WonGamesResult;
