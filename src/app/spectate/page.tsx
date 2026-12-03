'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Box, Button, Typography, CircularProgress } from '@mui/material';
import { useUser } from '@/app/_contexts/User.context';
import { getUserPayload } from '@/app/_utils/ServerAndLocalStorageUtils';
import { s3ImageURL } from '@/app/_utils/s3Utils';

const SpectatePage = () => {
    const searchParams = useSearchParams();
    const router = useRouter();
    const { user, isLoading: isUserLoading } = useUser();
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    // The lobby this page has asked to spectate. The server counts every request it allows toward how many games the
    // user may start spectating, so the page asks once per lobby, however often the effect below runs: React runs it
    // twice in development, and it runs again whenever the user object changes.
    const requestedLobbyId = useRef<string | null>(null);

    const lobbyId = searchParams.get('lobbyId');

    useEffect(() => {
        if (!lobbyId) {
            setError('No lobby ID provided');
            setIsLoading(false);
            return;
        }

        // wait until it is known who the user is, so that the one request is made as them
        if (isUserLoading || requestedLobbyId.current === lobbyId) {
            return;
        }
        requestedLobbyId.current = lobbyId;

        const joinAsSpectator = async () => {
            try {
                const response = await fetch(`${process.env.NEXT_PUBLIC_ROOT_URL}/api/spectate-game`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        gameId: lobbyId, // The API calls this `gameId`, but it is actually the lobby id
                        user: getUserPayload(user),
                    }),
                    credentials: 'include'
                });

                const data = await response.json();

                if (data.success) {
                    // Navigate to the game as a spectator, in place of this page, so going back from the game does not
                    // open this page again and ask the server again
                    router.replace('/GameBoard?spectator=true');
                } else {
                    setError(data.message || 'Failed to join as spectator');
                    setIsLoading(false);
                }
            } catch (err) {
                console.error('Error joining as spectator:', err);
                setError('An error occurred while trying to join the game');
                setIsLoading(false);
            }
        };

        joinAsSpectator();
    }, [lobbyId, user, isUserLoading, router]);

    const styles = {
        container: {
            height: '100vh',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            backgroundImage: `url(${s3ImageURL('ui/board-background-1.webp')})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
        },
        contentBox: {
            backgroundColor: 'rgba(0, 0, 0, 0.8)',
            padding: '2rem 3rem',
            borderRadius: '8px',
            textAlign: 'center',
        },
        errorText: {
            color: '#ff6b6b',
            marginTop: '1rem',
        },
        loadingText: {
            color: '#fff',
            marginTop: '1rem',
        },
    };

    return (
        <Box sx={styles.container}>
            <Box sx={styles.contentBox}>
                {isLoading ? (
                    <>
                        <CircularProgress color="primary" />
                        <Typography variant="h6" sx={styles.loadingText}>
                            Joining game as spectator...
                        </Typography>
                    </>
                ) : (
                    <>
                        <Typography variant="h5" sx={{ color: '#fff' }}>
                            Unable to Spectate
                        </Typography>
                        <Typography variant="body1" sx={styles.errorText}>
                            {error}
                        </Typography>
                        <Button
                            variant="outlined"
                            sx={{ marginTop: '1rem' }}
                            onClick={() => router.push('/')}
                        >
                            Return to Home
                        </Button>
                    </>
                )}
            </Box>
        </Box>
    );
};

export default SpectatePage;
