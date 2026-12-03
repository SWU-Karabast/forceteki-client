export enum ChatObjectType {
    Player = 'player',
    Card = 'card',
}

export interface IChatObject {
    id: string;
    name: string;
    label: string;
    uuid: string;
    type: ChatObjectType;
    setId?: {
        set: string;
        number: number;
    };
    controllerId?: string;
    printedType?: string;
}

export interface IAlertMessage {
    alert: {
        type: 'notification' | 'warning' | 'danger' | 'readyStatus';
        message: (IChatObject | string | number)[];
    };
}

export interface IPlayerChatMessage {
    type: 'playerChat';
    id: string;
    name: string;
}

// Player chat message array: first element is player info, rest is message content
export type IPlayerChatMessageArray = [IPlayerChatMessage, ...(string | number)[]];

/** What a {@link IRedactedMessage} stands in for. Mirrors forceteki's `SpectatorRedactedContent`. */
export enum RedactedContent {

    /** A chat message one player sent the other. */
    PlayerChat = 'playerChat',
}

/**
 * Stands in for a message a spectator may not see, such as the players' chat, at the same place in the game log,
 * so the log stays in step by position. Nothing is shown for it. The server's type is the whole entry,
 * `ISpectatorRedactedMessage` in forceteki's `server/gamenode/SpectatorView.ts`; this is its `message`.
 */
export interface IRedactedMessage {
    redacted: RedactedContent;
}

export type IChatMessageContent = IAlertMessage | IPlayerChatMessageArray | IRedactedMessage | (IChatObject | string | number)[];

export const isRedactedMessage = (message: IChatMessageContent | undefined): message is IRedactedMessage =>
    !!message && !Array.isArray(message) && 'redacted' in message;

export interface IChatEntry {
    date: string;
    message: IChatMessageContent;
}

export interface IGameChat {
    messages: IChatEntry[];
}

export interface IChatProps {
    chatHistory: IChatEntry[];
    chatMessage: string;
    handleChatOnChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
    handleChatSubmit: () => void;
    pauseAutoScroll?: boolean;
    isVisible?: boolean;
    unreadMessageIndices?: ReadonlySet<number>;
    unreadDividerIndex?: number | null;
    onMessagesRead?: (indices: number[]) => void;
}
