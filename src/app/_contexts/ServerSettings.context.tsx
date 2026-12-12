'use client';

import React, {
    createContext,
    ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { ServerApiService } from '@/app/_services/ServerApiService';
import { IServerSettings } from '@/app/_components/_sharedcomponents/Preferences/Preferences.types';

/**
 * How often a visible page that shows the settings re-checks them. A player who acts finds out sooner anyway: the
 * server refuses creating, joining and queueing during maintenance (`showGamesDisabled`), and rematching and
 * requeueing check first (`checkGamesEnabledAsync`). So this only decides how soon a page nobody is using shows that
 * maintenance was switched on.
 */
export const VISIBLE_POLL_INTERVAL_MS = 2 * 60 * 1000;

/**
 * How often it re-checks instead while the server says games are disabled, so a player waiting on the maintenance
 * notice can play soon after it ends. Only an answer saying so counts: a server that is not answering keeps the
 * longer interval, rather than drawing more requests while it struggles.
 */
export const MAINTENANCE_POLL_INTERVAL_MS = 15 * 1000;

/**
 * An answer this recent is used as it is, so readers mounting together, or an action right after a check, share
 * one request.
 */
export const FRESH_FOR_MS = 5000;

/**
 * How long a check before an action waits for the settings. After that the action goes ahead on the last answer, or
 * on none, and the server decides, so a slow or hanging request cannot leave the button doing nothing.
 */
export const CHECK_TIMEOUT_MS = 2000;

/**
 * Consecutive failures tolerated before treating games as disabled. Two rather than one, so a
 * single transient blip doesn't briefly flash the maintenance UI at everyone.
 */
const FAILURES_BEFORE_DISABLING = 2;

export const DEFAULT_MAINTENANCE_MESSAGE = 'Karabast is currently under maintenance. Be back soon!';

interface IServerSettingsActions {

    /** Fetches the settings now, whatever was fetched before; for after they are changed. */
    refreshServerSettings: () => Promise<void>;

    /**
     * Switches the page to its maintenance view from the server's refusal of a game (a 503 from creating, joining
     * or queueing, with the maintenance message), without fetching the settings again.
     */
    showGamesDisabled: (maintenanceMessage?: string) => void;

    /**
     * Whether games are enabled, from an answer no older than {@link FRESH_FOR_MS}. Call it before rematching or
     * requeueing, which go over the socket where no refusal comes back to show maintenance from, and do nothing if
     * it says no: the settings it fetches switch the page to its maintenance view. Only the server saying games are
     * disabled is a no: when it has not answered, or not within {@link CHECK_TIMEOUT_MS}, this says yes and leaves
     * the decision to the server. Creating, joining and queueing need no check first; the server refuses them with a
     * 503 for {@link showGamesDisabled}.
     */
    checkGamesEnabledAsync: () => Promise<boolean>;

    /** `action`, made to run only if {@link checkGamesEnabledAsync} says games are enabled; for a button's handler. */
    ifGamesEnabled: (action: () => void) => () => Promise<void>;
}

interface IServerSettingsContext extends IServerSettingsActions {

    /**
     * Whether new games can be created. False until the server says otherwise, so a backend that has
     * gone unreachable reads as maintenance rather than letting players start games that would fail.
     * On its own it also reads as maintenance during the first request of every page load, which is
     * what `hasLoaded` is for.
     */
    gamesEnabled: boolean;
    maintenanceMessage: string;

    /**
     * False until the first answer, or until the checks have failed twice in a row. Gate maintenance UI on this
     * as well as `gamesEnabled`, so a page load shows the normal view while that first request is in flight, or
     * after a single failed one, instead of flashing maintenance at every visitor. The server rejects a game started in that window with a 503, so
     * the client-side gate is presentation rather than enforcement.
     */
    hasLoaded: boolean;
}

interface IServerSettingsProviderValue extends IServerSettingsContext {

    /** Registers a component that shows the settings, and returns its unregistering. */
    watch: () => () => void;
}

const ServerSettingsContext = createContext<IServerSettingsProviderValue | undefined>(undefined);

/**
 * Holds the server settings for the whole app, but fetches them only while a component that shows them is mounted
 * and the tab is visible: once when the first one mounts or the tab is shown again, then every
 * {@link VISIBLE_POLL_INTERVAL_MS}, or {@link MAINTENANCE_POLL_INTERVAL_MS} during maintenance. A hidden tab, and a
 * page that shows no settings, sends nothing.
 */
export const ServerSettingsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [settings, setSettings] = useState<IServerSettings | null>(null);
    const [hasLoaded, setHasLoaded] = useState(false);
    const [watcherCount, setWatcherCount] = useState(0);
    const settingsRef = useRef<IServerSettings | null>(null);
    const consecutiveFailures = useRef(0);
    const lastAnsweredAt = useRef<number | null>(null);
    const inFlight = useRef<Promise<void> | null>(null);

    const fetchSettingsAsync = useCallback(() => {
        const request = (async () => {
            try {
                const fetched = await ServerApiService.getServerSettingsAsync();
                consecutiveFailures.current = 0;
                settingsRef.current = fetched;
                setSettings(fetched);
                setHasLoaded(true);
            } catch {
                // one failure leaves the page as it was, even before the first answer, so a blip shows no maintenance
                consecutiveFailures.current += 1;
                if (consecutiveFailures.current >= FAILURES_BEFORE_DISABLING) {
                    settingsRef.current = null;
                    setSettings(null);
                    setHasLoaded(true);
                }
            } finally {
                lastAnsweredAt.current = Date.now();
            }
        })();
        inFlight.current = request;
        void request.finally(() => {
            if (inFlight.current === request) {
                inFlight.current = null;
            }
        });
        return request;
    }, []);

    /** Fetches unless a request is under way or the last answer is still fresh. */
    const ensureFreshAsync = useCallback(async () => {
        if (inFlight.current) {
            return inFlight.current;
        }
        if (lastAnsweredAt.current !== null && Date.now() - lastAnsweredAt.current < FRESH_FOR_MS) {
            return;
        }
        return fetchSettingsAsync();
    }, [fetchSettingsAsync]);

    const refreshServerSettings = useCallback(async () => {
        // a request already under way may have left before the change being refreshed for
        await inFlight.current;
        await fetchSettingsAsync();
    }, [fetchSettingsAsync]);

    const showGamesDisabled = useCallback((maintenanceMessage?: string) => {
        // the refusal is the server's answer, so it counts as one for the freshness check and the poll
        const refused = { ...settingsRef.current, gamesEnabled: false, maintenanceMessage };
        consecutiveFailures.current = 0;
        lastAnsweredAt.current = Date.now();
        settingsRef.current = refused;
        setSettings(refused);
        setHasLoaded(true);
    }, []);

    const checkGamesEnabledAsync = useCallback(async () => {
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        const timedOut = new Promise<void>((resolve) => {
            timeoutId = setTimeout(resolve, CHECK_TIMEOUT_MS);
        });
        await Promise.race([ensureFreshAsync(), timedOut]);
        clearTimeout(timeoutId);
        return settingsRef.current?.gamesEnabled !== false;
    }, [ensureFreshAsync]);

    const ifGamesEnabled = useCallback((action: () => void) => async () => {
        if (await checkGamesEnabledAsync()) {
            action();
        }
    }, [checkGamesEnabledAsync]);

    const watch = useCallback(() => {
        setWatcherCount((count) => count + 1);
        return () => setWatcherCount((count) => count - 1);
    }, []);

    const isWatched = watcherCount > 0;
    const pollIntervalMs = settings?.gamesEnabled === false ? MAINTENANCE_POLL_INTERVAL_MS : VISIBLE_POLL_INTERVAL_MS;

    useEffect(() => {
        if (!isWatched) {
            return;
        }

        let intervalId: ReturnType<typeof setInterval> | undefined;

        // when the interval changes, the answer that changed it is still fresh, so this sends nothing straight away
        const startPolling = () => {
            void ensureFreshAsync();
            intervalId ??= setInterval(() => void ensureFreshAsync(), pollIntervalMs);
        };
        const stopPolling = () => {
            clearInterval(intervalId);
            intervalId = undefined;
        };
        const onVisibilityChange = () => (document.visibilityState === 'visible' ? startPolling() : stopPolling());

        if (document.visibilityState === 'visible') {
            startPolling();
        }
        document.addEventListener('visibilitychange', onVisibilityChange);

        return () => {
            stopPolling();
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [isWatched, pollIntervalMs, ensureFreshAsync]);

    const value = useMemo<IServerSettingsProviderValue>(() => ({
        gamesEnabled: settings?.gamesEnabled ?? false,
        maintenanceMessage: settings?.maintenanceMessage || DEFAULT_MAINTENANCE_MESSAGE,
        hasLoaded,
        refreshServerSettings,
        showGamesDisabled,
        checkGamesEnabledAsync,
        ifGamesEnabled,
        watch,
    }), [settings, hasLoaded, refreshServerSettings, showGamesDisabled, checkGamesEnabledAsync, ifGamesEnabled, watch]);

    return (
        <ServerSettingsContext.Provider value={value}>
            {children}
        </ServerSettingsContext.Provider>
    );
};

const useServerSettingsContext = (): IServerSettingsProviderValue => {
    const context = useContext(ServerSettingsContext);
    if (!context) {
        throw new Error('useServerSettings must be used within a ServerSettingsProvider');
    }
    return context;
};

/** The server settings, for a component that shows them. Keeps them up to date while it is mounted and visible. */
export const useServerSettings = (): IServerSettingsContext => {
    const { watch, ...settings } = useServerSettingsContext();
    useEffect(watch, [watch]);
    return settings;
};

/** Checks and refreshes the settings, for a component that acts on them without showing them. Fetches nothing on its own. */
export const useServerSettingsActions = (): IServerSettingsActions => {
    const { refreshServerSettings, showGamesDisabled, checkGamesEnabledAsync, ifGamesEnabled } = useServerSettingsContext();
    return { refreshServerSettings, showGamesDisabled, checkGamesEnabledAsync, ifGamesEnabled };
};
