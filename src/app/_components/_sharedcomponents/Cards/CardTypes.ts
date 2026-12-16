import { DeckSource } from '@/app/_utils/fetchDeckData';
import type { PlotRevealStatus } from '@/app/_constants/constants';

export interface IOngoingEffectSourceSummary {
    setId: ICardSetId;
    type?: string;
    controllerId: string;
    sourceZone?: string;
    sourceTitle: string;
    sourceSubtitle?: string;
    effectDescription?: string;
}

export interface IOngoingEffectSummary {
    sourceCardUuid: string;
    source: IOngoingEffectSourceSummary;
    targets: string[];
    // Only sent for effects the opponent can't see (e.g. sourced from the player's hand); used to reassure
    // the controller that no hidden information has been leaked to their opponent.
    hiddenFromOpponent?: boolean;
}

export enum CardType {
    Base = 'base',

    /** non-leader, non-token unit */
    BasicUnit = 'basicUnit',

    /** non-token upgrade */
    BasicUpgrade = 'basicUpgrade',
    Event = 'event',
    Leader = 'leader',
    LeaderUnit = 'leaderUnit',
    LeaderUpgrade = 'leaderUpgrade',
    TokenUnit = 'tokenUnit',
    TokenUpgrade = 'tokenUpgrade',
    TokenCard = 'tokenCard',
    NonLeaderUnitUpgrade = 'nonLeaderUnitUpgrade',
}

export type GameCardData = ICardData | IServerCardData | IOpponentHiddenCardData | IPromptDisplayCardData;

export interface IPreviewCard {
    id: string;
    setId: ICardSetId;
    types: string;
    titleAndSubtitle: string;
}

export interface ICardData {
    uuid: string;
    count?: number;
    parentCardId?: string,
    id?: string;
    name?: string;
    unimplemented?: boolean;
    selected?: boolean;
    selectable: boolean;
    disabled?: boolean;
    unitType?: 'ground' | 'space';
    handleSelect?: () => void;
    path?: string;
    deckSize?: number;
    power?: number;
    hp?: number;
    cost?: number;
    exhausted?: boolean;
    damage?: number;
    setId: ICardSetId;
    type: string;
    subcards?: ICardData[];
    capturedCards?: ICardData[];
    upgrades?: ICardData[];
    aspects?: IAspect[];
    printedType?: string;
    sentinel?: boolean;
    types?: string[];
    ownerId: string;
    controllerId: string;
    selectionState?: 'viewOnly' | 'selectable' | 'unselectable' | 'selected' | 'invalid';
    zone?: string;
    epicActionSpent?: boolean;
    onStartingSide?: boolean;
    epicDeployActionSpent?: boolean;
    cannotBeAttacked?: boolean;
    isBlanked?: boolean;
    isAttacker?: boolean;
    isDefender?: boolean;
    displayText?: string;
    clonedCardId?: ICardSetId;
    clonedCardName?: string;
    blockedFromPlayReason?: string;

    /** Set on a resource its controller has revealed to play using Plot, for as long as it stays revealed; everyone is sent it face up */
    revealedForPlot?: PlotRevealStatus;
}

export interface IServerCardData {
    count: number;
    id: string;
}
export type ISetCode = {
    setId: {
        set: string;
        number: number;
    }
    type: string;
    types?: string[];
    id: string;
}

export interface IOpponentHiddenCardData {
    controller: ICardPlayer
    owner: ICardPlayer
    zone: string;

}

interface ICardSetId {
    set: string;
    number: number;
}

type IAspect = 'aggression' | 'command' | 'cunning' | 'heroism' | 'vigilance' | 'villainy';


export interface IPromptDisplayCardData {
    cardUuid: string;
    internalName: string;
    selectionOrder: number;
    selectionState: 'viewOnly' | 'selectable' | 'unselectable' | 'selected' | 'invalid';
    setId: ICardSetId;
}
export interface IGameCardProps {
    card: ICardData;
    onClick?: () => void;
    disabled?: boolean;
    subcards?: ICardData[];
    cardStyle?: CardStyle;
    capturedCards?: ICardData[];
    overlapEnabled?: boolean;
    cardback?: string;
}

export interface ILeaderBaseCardProps {
    selected?: boolean;
    handleSelect?: () => void;
    title?: string;
    card: ICardData | null;
    capturedCards?: ICardData[];
    upgrades?: ICardData[];
    disabled?: boolean;
    cardStyle?: LeaderBaseCardStyle;
    isLeader?: boolean;
    // show only the leader's art (the left part of its front), at half a leader card's width: two leaders then fit
    // side by side in the space of one card. The hover preview still shows the whole card.
    artOnly?: boolean;
}

// Used to handle the how the display of the card should be in the different scenarios
// InPlay - when the card is on the gameboard
// Lobby - When the card is displayed before a game starts
// Prompt - When you need to select a card to choose from an prompt in the game
// Plain - Default display style
export enum CardStyle {
    InPlay = 'inplay',
    Lobby = 'lobby',
    Prompt = 'prompt',
    Plain = 'plain',
    PlainLeader = 'plainLeader'
}

export enum LeaderBaseCardStyle {
    Leader = 'leader',
    Base = 'base',
    Plain = 'plain',
    PlainLeader = 'plainLeader', 
}

interface ICardPlayer {
    id: string;
    name: string;
    label: string;
    uuid: string;
}

export interface IMatchTableStats {
    leaderId: string,
    leaderMelee?: string,
    baseId: string,
    baseMelee?: string,
    wins: number,
    losses: number,
    winPercentage: number,
    animationComplete?: boolean,
}

// Interface for opponent stats
export interface IMatchupStatEntity {
    leaderId: string;
    leaderMelee?: string,
    baseId: string;
    baseMelee?: string,
    wins: number;
    losses: number;
    draws: number;
}

// deckpage stats
export interface IDeckPageStats {
    totalGames: number;
    wins: number;
    losses: number;
    draws: number;
    winPercentage: number;
}

// stats interface
export interface IDeckStats {
    wins: number;
    losses: number;
    draws: number;
    statsByMatchup?: IMatchupStatEntity[];
}

// DeckDetailedData
export interface IDeckDetailedData {
    id: string;
    userId: string;
    deck: {
        leader: { id: string };
        secondLeader?: { id: string };
        base: { id: string };
        name: string;
        favourite: boolean;
        deckLink: string;
        deckLinkID: string;
        source?: string;
    };
    stats?: IDeckStats;
}

// Define interfaces for deck data
export interface StoredDeck {
    leader: { id: string };

    /** Only a Twin Suns deck has one. Decks saved before the second leader was kept lack it. */
    secondLeader?: { id: string };
    base: { id: string };
    name: string;
    favourite: boolean;
    deckLink: string;
    deckID:string;
    deckLinkID: string;
    source: DeckSource;
    stats?: IDeckStats;
}

export interface DisplayDeck {
    deckID: string;
    leader: { id: string, types:string[] };
    secondLeader?: { id: string, types:string[] };
    base: { id: string, types:string[] };
    metadata: { name: string };
    favourite: boolean;
    deckLink: string;
    source: DeckSource;
    stats?: IDeckStats;
}
