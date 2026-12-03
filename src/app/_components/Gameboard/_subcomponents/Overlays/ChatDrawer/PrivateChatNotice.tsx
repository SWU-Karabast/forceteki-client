import React from 'react';
import { Box, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useGame } from '@/app/_contexts/Game.context';
import { useShownSpectatorSummary } from './SpectatorIndicator';

// ----------------Styles----------------//
const styles = {
    notice: {
        display: 'flex',
        alignItems: 'center',
        gap: '0.3em',
    },
    icon: {
        fontSize: '1.1em',
    },
    text: {
        fontSize: 'inherit',
        color: 'inherit',
        lineHeight: 1,
    },
};

/**
 * Tells a player that spectators can't see their chat, which the server leaves out of everything a spectator is sent.
 * Shown to players only, alongside the spectator count.
 */
const PrivateChatNotice: React.FC = () => {
    const { isSpectator } = useGame();
    const summary = useShownSpectatorSummary();

    if (isSpectator || !summary) {
        return null;
    }

    return (
        <Box sx={styles.notice} data-private-chat-notice>
            <LockOutlinedIcon aria-hidden="true" sx={styles.icon} />
            <Typography component="span" sx={styles.text}>Spectators can&apos;t see this chat</Typography>
        </Box>
    );
};

export default PrivateChatNotice;
