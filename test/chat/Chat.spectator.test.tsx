import React from 'react';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Chat from '@/app/_components/_sharedcomponents/Chat/Chat';
import { IChatEntry, RedactedContent } from '@/app/_components/_sharedcomponents/Chat/ChatTypes';
import { loadRenderCapture, renderGameState } from '../helpers/gameState';

// The captures leave out the game log, so these entries are written here in the shape the server sends
const redactedChat = (date: string): IChatEntry => ({ date, message: { redacted: RedactedContent.PlayerChat } });

const renderChat = (chatHistory: IChatEntry[]) => renderGameState(
    <Chat chatHistory={chatHistory} chatMessage="" handleChatOnChange={() => {}} handleChatSubmit={() => {}} />,
    loadRenderCapture('board', 'spectator'),
    'spectator',
);

describe('The game log, seen by a spectator', () => {
    it('shows nothing where the players\' chat was left out, and the messages around it as usual', () => {
        const { container } = renderChat([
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
});
