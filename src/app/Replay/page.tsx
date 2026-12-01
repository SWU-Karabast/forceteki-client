'use client';
import React, { useState, useEffect, useRef } from 'react';
import { Box, Card, Typography, Button } from '@mui/material';
import { useRouter, useSearchParams } from 'next/navigation';
import FileUpload from '@/app/_components/Replay/FileUpload';
import RecentReplays from '@/app/_components/Replay/RecentReplays';
import { displayText } from '@/app/_utils/displayText';
import { generateReplayId, loadReplay } from '@/app/_utils/replayStorage';
import { idHeader, replayUrl, storeReplayContent } from '@/app/_utils/replayHandoff';
import { formatGameMeta, formatResult } from '@/app/_utils/replayHeader';
import { linkRefsFound } from '@/app/_utils/replayDeepLink';
import { replayErrorMessage } from '@/app/_utils/replayRefusal';
import { openReplay, type OpenedReplay } from '@/app/_utils/swupgnOpen';

interface IReplaySummaryProps {
    replay: OpenedReplay;
    onClose: () => void;
}

/**
 * What the viewer shows for an opened file until the board is ported onto SWU-PGN 0.1: the
 * header, and what the file holds. The board, the transport and the panel tabs follow.
 */
function ReplaySummary({ replay, onClose }: IReplaySummaryProps) {
    const { file, timeline, warnings } = replay;
    const h = file.header;
    const meta = formatGameMeta(h);
    return (
        <Box sx={styles.uploadPage}>
            <Card variant="blue" sx={styles.uploadCard}>
                <Typography variant="h1" sx={styles.uploadTitle}>
                    {displayText(h.P1) || 'Player 1'} vs {displayText(h.P2) || 'Player 2'}
                </Typography>
                <Typography variant="body1" sx={styles.uploadIntro}>
                    Result: {formatResult(h.Result)}{h.Reason ? ` (${displayText(h.Reason)})` : ''}{meta ? ` · ${meta}` : ''}
                </Typography>
                <Typography variant="body2" sx={styles.uploadIntro}>
                    {timeline.length} steps, {file.records.length} records, {timeline.hasBlocks ? 'with a recorded story' : 'no recorded story (boards only)'}.
                    {warnings.length > 0 ? ` ${warnings.length} warning${warnings.length === 1 ? '' : 's'} from the validator.` : ''}
                </Typography>
                <Typography variant="body2" role="status" sx={styles.uploadIntro}>
                    This file is a valid SWU-PGN {displayText(h.Game).replace('SWU-PGN/', '')} record. The board and the replay tabs are being ported to this format and are not shown yet.
                </Typography>
                <Button variant="contained" onClick={onClose}>Open another replay</Button>
            </Card>
        </Box>
    );
}

export default function ReplayPage() {
    // The replay on screen and the id it is stored under: null while an upload is not stored
    // (yet, or at all). A doc is only ever shown for its own id, so following a link or Back to
    // another replay loads that one instead of keeping the last.
    // `linked`: the URL's t/from/to belong to this replay, so the board opens at them.
    const [loaded, setLoaded] = useState<{ id: string | null; replay: OpenedReplay; linked: boolean } | null>(null);
    const loadedRef = useRef(loaded);
    const show = (next: typeof loaded) => {
        loadedRef.current = next;
        setLoaded(next);
    };
    // Bumped by every load and upload; a load or store that finishes after a newer one started
    // is dropped instead of replacing what the newer one shows.
    const loadSeq = useRef(0);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const router = useRouter();
    const searchParams = useSearchParams();
    const replayId = searchParams.get('id');
    // `t`, `from` and `to` are each a step's `seq` (SPEC §18), resolved against the file's steps.
    const clipStart = searchParams.get('from');
    const clipEnd = searchParams.get('to');
    const tParam = searchParams.get('t');

    // Whenever the URL's id changes, show that replay from IndexedDB.
    useEffect(() => {
        // Already on screen: the upload that was just stored under this id.
        if (replayId && loadedRef.current?.id === replayId) return;
        const seq = ++loadSeq.current;
        show(null);
        setLoadError(null);
        setLoading(!!replayId);
        if (!replayId) return;

        loadReplay(replayId)
            .then(async (content) => {
                if (seq !== loadSeq.current || !content) return;
                // The same gate as an upload: a replay stored by an earlier viewer (a 1.0 pilot
                // file) is refused here with its own message, not shown as something else.
                const replay = await openReplay(content);
                if (seq === loadSeq.current) show({ id: replayId, replay, linked: true });
            })
            .catch((err) => {
                if (seq !== loadSeq.current) return;
                // It IS stored, so "isn't stored on this device" would be wrong: say why it
                // cannot be shown, above the upload prompt.
                console.warn('Failed to load stored replay', replayId, err);
                setLoadError(`This stored replay could not be opened. ${replayErrorMessage(err)}`);
            })
            .finally(() => {
                if (seq === loadSeq.current) setLoading(false);
            });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [replayId]);

    // When a file is uploaded, show it, store it, and put the id it was stored under in the URL
    const handleReplayLoaded = async (replay: OpenedReplay, content: string) => {
        const seq = ++loadSeq.current;
        setLoading(false);
        setLoadError(null);
        // A link's moment (t/from/to) is for the replay it names: it applies to the dropped
        // file when that file is the one the link's id was hashed from (or there is no id), or
        // when it is the game the link names and has every step it names (the download with
        // notes, or another view of the same game: a step's seq is the same in each).
        const header = replay.file.header;
        const linked = !replayId || linkRefsFound(searchParams.get('g'), header, replay.timeline, [tParam, clipStart, clipEnd])
            || replayId === await generateReplayId(idHeader(header), content);
        if (seq !== loadSeq.current) return;
        show({ id: null, replay, linked });
        try {
            // FileUpload has opened `replay` already. The id may differ from the content hash
            // when another file already holds it (storeReplay).
            const { id } = await storeReplayContent(content, replay);
            if (seq !== loadSeq.current) return;
            show({ id, replay, linked });
            router.replace(replayUrl(id, linked ? searchParams : new URLSearchParams()), { scroll: false });
        } catch (err) {
            // Storage failed (e.g. QuotaExceededError); replay still works in-memory,
            // it just won't survive a refresh. Log so the failure isn't invisible.
            console.warn('Failed to persist replay to IndexedDB', err);
        }
    };

    if (loaded) {
        return <ReplaySummary replay={loaded.replay} onClose={() => { show(null); router.replace('/Replay', { scroll: false }); }} />;
    }

    return (
        <Box
            sx={styles.uploadPage}
        >
            <Card
                variant="blue"
                sx={styles.uploadCard}
            >
                <Typography variant="h1" sx={styles.uploadTitle}>
                    Replay Viewer
                </Typography>
                <Typography variant="body1" sx={styles.uploadIntro}>
                    {loading
                        ? 'Loading replay...'
                        : replayId && !loadError
                            ? 'This replay isn\'t stored on this device. Replays live in your browser, not on a server, so a link on its own can\'t open one — drop the .swupgn file below and the link will jump to the exact moment it points at.'
                            : 'Upload a game replay file to watch every turn play out in the simulator.'
                    }
                </Typography>
                {/* A stored replay the viewer refused: an error, said as one, above the upload box. */}
                {!loading && loadError && (
                    <Typography variant="body2" role="alert" sx={styles.loadError}>
                        {loadError}
                    </Typography>
                )}
                <FileUpload onReplayLoaded={handleReplayLoaded} />
                <RecentReplays />
            </Card>
        </Box>
    );
}

// ----------------Styles----------------//
const styles = {
    uploadPage: {
        width: '100%',
        minHeight: 'calc(100vh - 4rem)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pt: '5rem',
        pb: 4,
    },
    uploadCard: {
        width: '100%',
        maxWidth: '560px',
        border: '1px solid rgba(255,255,255,0.1)',
        padding: '2rem',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
    },
    uploadTitle: {
        mb: 0,
    },
    uploadIntro: {
        color: 'rgba(255,255,255,0.6)',
        mb: 1,
    },
    loadError: {
        color: 'error.main',
        mt: -1,
    },
};
