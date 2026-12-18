import { ICardData } from '@/app/_components/_sharedcomponents/Cards/CardTypes';

export type IParticipantType = 'player' | 'opponent';

export interface IParticipant {
    id: string;
    name: string;
    type: IParticipantType;
    initiative: boolean | null;
    deckSize: number;
    cards: ICardData[];
    fullDeck: ICardData[];
}

/** Who is watching the game, merged into every gamestate by the server's Lobby (absent from older servers). */
export interface ISpectatorSummary {
    count: number;
}

export interface IChatDrawerProps {
    sidebarOpen: boolean;
    toggleSidebar: () => void;
    preferenceToggle: () => void;
}

export interface IPlayerCardTrayProps {
    trayPlayer: string;
}

export interface IOpponentCardTrayProps {
    trayPlayer: string;
}

export interface IBoardProps {
    sidebarOpen: boolean;
}

export interface IDeckDiscardProps {
    trayPlayer: string;
    cardback?: string;
}

export interface IResourcesProps {
    trayPlayer: string;
}

export interface IPlotRevealBadgeProps {

    /** The tray player's resources revealed for Plot, including the ones passed on */
    cards: ICardData[];
}

export interface IPlotRevealHighlightProps {

    /** Whether any of the cards revealed for Plot can still be played, rather than all of them being passed on */
    anyPending: boolean;
}

export interface IPlotRevealPreviewProps {

    /** The tray player's resources revealed for Plot, including the ones passed on */
    cards: ICardData[];

    /** The resource count the preview opens from, or null while it is closed */
    anchorEl: HTMLElement | null;

    /** Which side of the count it opens on, so it stays on the screen: above the player's own tray, below the opponent's */
    placement: 'above' | 'below';
}

export interface ICreditsProps {
    trayPlayer: string;
}

export interface IUnitsBoardProps {
    sidebarOpen: boolean;
    arena: string;
}

export interface IPlayerHandProps {
    cards: ICardData[];
    clickDisabled?: boolean;
    allowHover?: boolean;
    maxCardOverlapPercent?: number; 
    scrollbarEnabled?: boolean;
    cardback?: string;
    showCardCount?: boolean;
}
