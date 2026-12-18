import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, Typography, Divider } from '@mui/material';
import JoinableGame from '../_subcomponents/JoinableGame/JoinableGame';
import GamesInProgress from '../_subcomponents/GamesInProgress/GamesInProgress';
import { ILobby } from '../HomePageTypes';
import { SwuGameFormat, LobbyFormatConfigs, getLobbyFormatConfigs } from '@/app/_constants/constants';
import { useUser } from '@/app/_contexts/User.context';

// Lobbies are grouped by format: these first, in this order, then every other format in enum order.
// Lobbies whose format the client doesn't know yet still show, at the end.
const leadingFormats = [SwuGameFormat.Premier, SwuGameFormat.Eternal, SwuGameFormat.Open, SwuGameFormat.Limited];
const formatDisplayOrder: string[] = [
    ...leadingFormats,
    ...Object.values(SwuGameFormat).filter((format) => !leadingFormats.includes(format)),
];

const getFormatSortIndex = (format: string) => {
    const index = formatDisplayOrder.indexOf(format);
    return index === -1 ? formatDisplayOrder.length : index;
};

const sortLobbiesByFormat = (lobbies: ILobby[]): ILobby[] =>
    [...lobbies].sort((a, b) => getFormatSortIndex(a.format) - getFormatSortIndex(b.format));

const fetchLobbies = async (setLobbies: (lobbies: ILobby[]) => void) => {
    try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_ROOT_URL}/api/available-lobbies`);
        if (!response.ok) {
            throw new Error(`Error fetching lobbies: ${response.statusText}`);
        }
        const data: ILobby[] = await response.json();
        setLobbies(data);
    } catch (error) {
        console.error('Error fetching lobbies:', error);
    }
};

const PublicGames: React.FC = () => {
    const [lobbies, setLobbies] = useState<ILobby[]>([]);
    const { user } = useUser();

    // Lobbies in a format this user may not create (one behind a feature flag they don't have) are not listed.
    const hiddenFormats = useMemo(() => {
        const allowedFormats = getLobbyFormatConfigs(user?.featureFlags).map((config) => config.format);
        return LobbyFormatConfigs.map((config) => config.format).filter((format) => !allowedFormats.includes(format));
    }, [user?.featureFlags]);
    const visibleLobbies = lobbies.filter((lobby) => !hiddenFormats.includes(lobby.format));

    useEffect(() => {
        let count = 0;
        let intervalId: NodeJS.Timeout;

        const fetchData = () => {
            fetchLobbies(setLobbies);
            count++;

            if (count === 6) {
                clearInterval(intervalId);
                intervalId = setInterval(() => {
                    fetchLobbies(setLobbies);
                    count++;
                    if (count === 15) {
                        clearInterval(intervalId);
                    }
                }, 60000);
            }
        };

        fetchData();
        intervalId = setInterval(fetchData, 10000);

        return () => clearInterval(intervalId);
    }, []);

    const styles = {
        publicGamesWrapper: {
            height: '100%',
        },
        cardContent: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
        },
        divider: {
            backgroundColor: '#fff',
            my: '.7em',
        },
    };

    return (
        <Card variant="black" sx={styles.publicGamesWrapper}>
            <CardContent sx={styles.cardContent}>
                <Typography variant="h2">Public Games</Typography>
                <Typography variant="h3">Available Lobbies</Typography>
                <Divider sx={styles.divider} />
                {visibleLobbies.length === 0 && (
                    <Typography variant="body1" sx={{ textAlign: 'center' }}>No available lobbies at the moment.</Typography>
                )}
                {sortLobbiesByFormat(visibleLobbies).map((lobby) => (
                    <JoinableGame key={lobby.id} lobby={lobby} />
                ))}
                <GamesInProgress />
            </CardContent>
        </Card>
    );
};

export default PublicGames;
