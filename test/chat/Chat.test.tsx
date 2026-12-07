import React from 'react';
import { act, renderHook, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Chat from '@/app/_components/_sharedcomponents/Chat/Chat';
import { IChatEntry, RedactedContent } from '@/app/_components/_sharedcomponents/Chat/ChatTypes';
import { MatchmakingType } from '@/app/_constants/constants';
import { IMessageDelta, useGameMessages } from '@/app/_hooks/useGameMessages';
import { loadRenderCapture, Participant, renderGameState } from '../helpers/gameState';

const spectatorNotice = 'Spectators can\'t send chats and can\'t see player chat messages';

// A private lobby, where players may always chat. The client reads `users` and `gameChat` without checking for them
const privateLobby = { gameType: MatchmakingType.PrivateLobby, users: [], gameChat: { messages: [], typingState: {} } };

// The captures leave out the game log, so these entries are written here in the shape the server sends
const redactedChat = (date: string): IChatEntry => ({ date, message: { redacted: RedactedContent.PlayerChat } });

const renderChat = (participant: Participant, chatHistory: IChatEntry[] = [], lobbyState?: typeof privateLobby) => renderGameState(
    <Chat chatHistory={chatHistory} chatMessage="" handleChatOnChange={() => {}} handleChatSubmit={() => {}} />,
    loadRenderCapture('board', participant),
    participant,
    { lobbyState },
);

describe('The game chat, seen by a spectator', () => {
    it('shows nothing where the players\' chat was left out, and the messages around it as usual', () => {
        const { container } = renderChat('spectator', [
            { date: '2026-12-03T10:00:00.000Z', message: ['The game begins'] },
            redactedChat('2026-12-03T10:00:01.000Z'),
            { date: '2026-12-03T10:00:02.000Z', message: { alert: { type: 'notification', message: ['A rematch was requested'] } } },
            redactedChat('2026-12-03T10:00:03.000Z'),
        ]);

        expect(screen.getByText('The game begins')).toBeTruthy();
        expect(screen.getByText('A rematch was requested')).toBeTruthy();
        expect(container.querySelector('[data-chat-message-index]')).toBeNull();
        expect(container.textContent).not.toMatch(/playerChat|redacted|Fetching missing message/);
    });

    it('explains, in place of the chat input, that spectators can\'t chat or see the players\' chat', () => {
        renderChat('spectator');

        expect(screen.getByText(spectatorNotice)).toBeTruthy();
        expect(screen.queryByPlaceholderText('Chat')).toBeNull();
    });

    it('gives a spectator no chat input in a private lobby, where players may always chat', () => {
        renderChat('spectator', [], privateLobby);

        expect(screen.getByText(spectatorNotice)).toBeTruthy();
        expect(screen.queryByPlaceholderText('Chat')).toBeNull();
    });
});

describe('The game chat, seen by a player', () => {
    it('has the chat input and no spectator notice', () => {
        renderChat('player1', [], privateLobby);

        expect(screen.getByPlaceholderText('Chat')).toBeTruthy();
        expect(screen.queryByText(spectatorNotice)).toBeNull();
    });

    it('shows a message the server is still resending as being fetched, and the messages around it as usual', () => {
        // After a reload or a reconnect, the server sends a message past the ones the client has and resends the ones
        // between. A game state that arrives before the resend leaves those entries undefined.
        const messages = receiveMessages([
            { newMessages: [{ date: '2026-12-07T19:20:05.000Z', message: ['Your opponent has left the game'] }], messageOffset: 1, totalMessages: 2 },
            { newMessages: [], messageOffset: 2, totalMessages: 2 },
        ]);
        expect(messages[0]).toBeUndefined();

        renderChat('player1', messages, privateLobby);

        expect(screen.getByText('Fetching missing message...')).toBeTruthy();
        expect(screen.getByText('Your opponent has left the game')).toBeTruthy();
    });
});

/** The game messages the client holds after receiving each of `deltas`, as {@link useGameMessages} keeps them. */
const receiveMessages = (deltas: IMessageDelta[]): IChatEntry[] => {
    const { result } = renderHook(() => useGameMessages());
    for (const delta of deltas) {
        act(() => {
            result.current.processMessageDeltas(delta);
        });
    }
    return result.current.messages;
};
