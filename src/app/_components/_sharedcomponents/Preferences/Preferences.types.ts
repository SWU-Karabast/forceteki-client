import { SxProps } from '@mui/material';
import { Theme } from '@mui/material/styles';
import { ReactNode } from 'react';
import { FeatureFlag, ServerRole } from '@/app/_constants/constants';

export type IButtonType = {
    variant: 'concede' | 'standard' | 'warning',
    text?: string | ReactNode,
    buttonFnc?: () => void,
    disabled?: boolean,
    sx?: SxProps<Theme>,
    onMouseEnter?: () => void;
    onMouseLeave?: () => void;
}

export type ICosmeticItem = {
    id: string,
    path: string,
    title: string,
    selected: boolean,
    onClick: (id: string) => void,
    isNoneOption?: boolean,
}

export type IPreferenceOptions = {
    option: string,
    optionDescription: string,
}

export interface IVerticalTabsProps {
    tabs: string[]
    variant?: 'gameBoard' | 'homePage',
    attemptingClose?: boolean,
    closeHandler?: () => void,
    cancelCloseHandler?: () => void,
    initialTab?: string,
}

export type IBlockedUser = {
    username: string,
}

export interface IPreferenceProps {
    isPreferenceOpen: boolean,
    sidebarOpen: boolean,
    tabs: string[],
    preferenceToggle?: () => void,
    variant?: 'gameBoard' | 'homePage'
    title?: string,
    subtitle?: string,
    initialTab?: string,
}

export interface IStatsNotification {
    id: string;
    success: boolean;
    type: StatsSaveStatus;
    source: StatsSource;
    message: string;
}

// Registered cosmetic types
export enum RegisteredCosmeticType {
    Cardback = 'cardback',
    Background = 'background',
    // Playmat = 'playmat',
}

export interface ICosmeticEntity {
    id: string;
    title: string;
    type: RegisteredCosmeticType;
    path: string;
}

export interface IActiveCosmetics {
    cardback: ICosmeticEntity;
    background: ICosmeticEntity;
}

export interface IRegisteredCosmetics {
    cardbacks: ICosmeticEntity[];
    backgrounds: ICosmeticEntity[];
    // playmats: ICosmeticEntity[];
}

// constants
export enum StatsSaveStatus {
    Warning = 'Warning',
    Error = 'Error',
    Success = 'Success'
}

export enum StatsSource {
    Karabast = 'Karabast',
    SwuStats = 'SWUStats',
    SwuBase = 'SWUBase'
}

export enum PlayerReportType {
    OffensiveUsername = 'offensiveUsername',
    ChatHarrasment = 'chatHarrasment',
    AbusingMechanics = 'abusingMechanics',
    Other = 'other',
}

export interface IReportTypeConfig {
    type: PlayerReportType;
    label: string;
    description: string;
}

export interface IPlayerReportDialogProps {
    open: boolean;
    onClose: () => void;
}

export enum ModActionType {
    Mute = 'Mute',
    Warning = 'Warning',
    Rename = 'Rename',
    ReportingDisabled = 'ReportingDisabled',
    UsernameChangesBlocked = 'UsernameChangesBlocked',
    ChangeUsername = 'ChangeUsername',
}

/** Reset names are this prefix plus a random four-digit number, e.g. KaraUser0427. */
export const RESET_USERNAME_PREFIX = 'KaraUser';

/**
 * Validation properties mirror ModActionDefinitions on the server.
 * supportsUsernameReset enables a client-only shortcut that submits a separate ChangeUsername action.
 */
export interface IModActionDefinition {
    label: string;
    requiresNote: boolean;
    requiresDuration: boolean;
    cancellable: boolean;
    requiresNewUsername: boolean;
    supportsUsernameReset: boolean;
}

export const modActionDefinitions: Record<ModActionType, IModActionDefinition> = {
    [ModActionType.Mute]: {
        label: 'Mute',
        requiresNote: true,
        requiresDuration: true,
        cancellable: true,
        requiresNewUsername: false,
        supportsUsernameReset: false,
    },
    [ModActionType.Warning]: {
        label: 'Warning',
        requiresNote: true,
        requiresDuration: false,
        cancellable: false,
        requiresNewUsername: false,
        supportsUsernameReset: false,
    },
    [ModActionType.Rename]: {
        label: 'Force User to Rename',
        requiresNote: false,
        requiresDuration: false,
        cancellable: false,
        requiresNewUsername: false,
        supportsUsernameReset: false,
    },
    [ModActionType.ReportingDisabled]: {
        label: 'Disable Reporting',
        requiresNote: true,
        requiresDuration: false,
        cancellable: true,
        requiresNewUsername: false,
        supportsUsernameReset: false,
    },
    [ModActionType.UsernameChangesBlocked]: {
        label: 'Block Username Changes',
        requiresNote: true,
        requiresDuration: false,
        cancellable: true,
        requiresNewUsername: false,
        supportsUsernameReset: true,
    },
    [ModActionType.ChangeUsername]: {
        label: 'Change Username',
        requiresNote: true,
        requiresDuration: false,
        cancellable: false,
        requiresNewUsername: true,
        supportsUsernameReset: false,
    },
};

export interface IModActionResponse {
    id: string;
    playerId: string;
    actionType: ModActionType;
    durationDays?: number;
    note?: string;
    moderatorId: string;
    moderatorUsername: string;
    createdAt: string;
    startedAt?: string;
    expiresAt?: string;
    cancelledAt?: string;
    cancelledById?: string;
    cancelledByUsername?: string;
    relatedReportId?: string;
}

export interface IPlayerSearchResult {
    id: string;
    username: string;
    createdAt: string;
    lastLogin: string;
    isMuted: boolean;
    activeRename?: IActiveModActionCacheEntry;
    activeReportingDisabledId?: string | null;
    activeUsernameChangesBlockedId?: string | null;
}

export interface IActiveModActionCacheEntry {
    id: string;
    actionType: ModActionType;
    durationDays?: number;
    startedAt?: string;
    expiresAt?: string;
    modActionId: string;
}

export enum UsernameChangeSource {
    AccountCreation = 'AccountCreation',
    Migration = 'Migration',
    UserInitiated = 'UserInitiated',
    ForcedRename = 'ForcedRename',
    UsernameChangedByModerator = 'UsernameChangedByModerator',
}

export interface IUsernameChangeResponse {
    id: string;
    playerId: string;
    previousUsername: string | null;
    newUsername: string;
    source: UsernameChangeSource;
    relatedModActionId?: string;
    createdAt: string;
}

// ==================== Player reports (mod tools) ====================

export enum PlayerReportStatus {
    Open = 'Open',
    Closed = 'Closed',
}

export enum PlayerReportOutcome {
    ActionTaken = 'ActionTaken',
    NoAction = 'NoAction',
    FalseReport = 'FalseReport',
    TimerAbuse = 'TimerAbuse',
}

export enum PlayerReportRole {
    ReportSubmitter = 'ReportSubmitter',
    ReportedPlayer = 'ReportedPlayer',
}

export interface IPlayerReport {
    id: string;
    createdAt: string;
    status: PlayerReportStatus;
    reporterId: string;
    reporterUsername: string;
    reportedPlayerId: string;
    reportedPlayerUsername: string;
    offense: PlayerReportType | string;
    description: string;
    lobbyId: string;
    gameId?: string;
    gameFormat: string;
    matchType: string;
    gameStepsSinceLastUndo?: number;
    reportedPlayerPriorReportCount: number;

    /** False reports the reporter filed in the 30 days before this one */
    reporterRecentFalseReportCount: number;
    closedAt?: string;
    closedById?: string;
    closedByUsername?: string;
    outcome?: PlayerReportOutcome;
    closingNote?: string;
    reopenedAt?: string;
    reopenedByUsername?: string;
    logsDeletedAt?: string;
}

/** Another open report against the same player or from the same lobby as the ticket being viewed */
export interface IRelatedOpenReport {
    id: string;
    createdAt: string;
    offense: PlayerReportType | string;
    reporterUsername: string;
    reportedPlayerId: string;
    reportedPlayerUsername: string;
    sameLobby: boolean;
}

export interface IRelatedOpenReports {

    /** Oldest first; the server lists at most a few */
    reports: IRelatedOpenReport[];

    /** All related open reports, also those left out of `reports` */
    total: number;
}

export interface IPlayerReportLogLine {
    at: string;
    playerIds: string[];
    text: string;
}

export interface IPlayerReportLog {
    reportId: string;
    kind: 'Chat' | 'Game';
    lines: IPlayerReportLogLine[];
    truncated: boolean;
}

export interface IPlayerReportIndexEntry {
    reportId: string;
    playerId: string;
    role: PlayerReportRole;
    createdAt: string;
    offense: string;
    status: PlayerReportStatus;
    outcome?: PlayerReportOutcome;
}

/** Mirrors the server's ModerationStanding: an active, past or no mute or forced rename */
export enum ModerationStanding {
    Active = 'active',
    History = 'history',
    Clean = 'clean',
}

/** Another account with the same username as a report participant */
export interface ISameUsernameAccount {
    playerId: string;
    username: string;
    createdAt: string;
    lastLogin: string;
    standing: ModerationStanding;
}

export interface ISameUsernameSummary {

    /** Every other account with the name, ignoring case */
    total: number;

    /** The accounts the server checked (at most 10), most severe standing first */
    accounts: ISameUsernameAccount[];
}

export interface IPlayerReportPlayerContext {
    playerId: string;
    username: string;

    /** Both missing for players without a profile (playing without an account) */
    createdAt?: string;
    lastLogin?: string;
    isMuted: boolean;

    /** Whether the player has an active or past mute or forced rename */
    standing: ModerationStanding;

    /** Other accounts with the same current username; null if the server could not look them up */
    sameUsername: ISameUsernameSummary | null;
    activeRename: IActiveModActionCacheEntry | null;
    activeReportingDisabledId: string | null;
    activeUsernameChangesBlockedId: string | null;
    modActions: IModActionResponse[];

    /** Newest first */
    usernameChanges: IUsernameChangeResponse[];
    reportsAgainst: IPlayerReportIndexEntry[];
    reportsFiled: IPlayerReportIndexEntry[];
}

export interface IPlayerReportDetailResponse {
    success: boolean;
    report: IPlayerReport;
    chatLog: IPlayerReportLog | null;
    gameLog: IPlayerReportLog | null;
    reporter: IPlayerReportPlayerContext;
    reportedPlayer: IPlayerReportPlayerContext;
    ticketActions: IModActionResponse[];

    /** Missing from a server without this feature */
    relatedOpenReports?: IRelatedOpenReports;
}

/** Order of the report list by received date; mirrors the server's PlayerReportListSort */
export enum PlayerReportListSort {
    NewestFirst = 'newest',
    OldestFirst = 'oldest',
}

export interface IPlayerReportListQuery {

    /** Omitted for open and closed reports together */
    status?: PlayerReportStatus;

    /** Part of the reporter's, the reported player's or the closing moderator's username */
    search?: string;
    offense?: string;
    limit: number;

    /** Omitted: the server lists open reports oldest first and everything else newest first */
    sort?: PlayerReportListSort;

    /** `nextCursor` of the previous page, which must have used the same sort */
    cursor?: string;
}

export interface IPlayerReportListResponse {
    success: boolean;

    /** In the requested sort order */
    reports: IPlayerReport[];

    /** Pass as `cursor` to load the next page; null on the last page */
    nextCursor: string | null;

    /** Number of reports matching the filters, over all pages */
    total: number;

    /** Open reports against each reported player on this page, regardless of the filters */
    openReportCountByReportedPlayer?: Record<string, number>;
}

/** The state a moderator puts a report into */
export type PlayerReportStatusUpdate =
    | { status: PlayerReportStatus.Closed; outcome: PlayerReportOutcome; closingNote?: string }
    | { status: PlayerReportStatus.Open };

export interface IPlayerReportUpdateResponse {
    success: boolean;
    report?: IPlayerReport;
    message?: string;
}

export interface IFindUserResponse {
    success: boolean;
    players: IPlayerSearchResult[];
    modActions: IModActionResponse[];
    usernameChanges: IUsernameChangeResponse[];
}

/**
 * Global server settings, owned by the backend and toggleable by moderators at runtime.
 */
export interface IServerSettings {
    gamesEnabled: boolean;
    maintenanceMessage?: string;
    updatedBy?: string;
    updatedAt?: string;
}

export interface IServerRoleHolder {
    id: string;
    username: string | null;
    note: string | null;
}

export interface IServerRolesResponse {
    success: boolean;
    roles: Record<ServerRole, IServerRoleHolder[]>;
    updatedAt: string | null;
    updatedBy: string | null;
}

export interface IFeatureFlagUser {
    id: string;

    /** Null when the id has no account behind it. */
    username: string | null;
}

/** A server feature flag as the admin routes return it: its definition merged with who it is on for. */
export interface IFeatureFlagState {
    flag: FeatureFlag;
    description: string;
    defaultEnabled: boolean;

    /** Whether the server tells the client this flag's value. False for flags only the server reads. */
    exposeToClient: boolean;

    /** On for everyone. While false, the flag is on only for `roles` and `userIds`. */
    enabled: boolean;
    roles: ServerRole[];
    userIds: string[];

    /** The players in `userIds` with their usernames. */
    users: IFeatureFlagUser[];
    updatedBy?: string;
    updatedAt?: string;
}

/** Changes to one flag. Fields left out keep their value, and the lists are replaced whole. */
export type FeatureFlagUpdate = Partial<Pick<IFeatureFlagState, 'enabled' | 'roles' | 'userIds'>>;

export enum DurationUnit {
    Days = 'Days',
    Weeks = 'Weeks',
}