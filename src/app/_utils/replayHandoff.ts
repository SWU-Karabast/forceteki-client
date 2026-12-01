import type { Header } from '@swupgn/format';
import { generateReplayId, storeReplay, type ReplayIdHeader, type StoredReplayMeta } from '@/app/_utils/replayStorage';
import { displayText } from '@/app/_utils/displayText';
import { gameNumberOf } from '@/app/_utils/replayHeader';
import { openReplay, type OpenedReplay } from '@/app/_utils/swupgnOpen';

/**
 * The viewer URL for a stored replay, keeping the moment a shared link pointed at.
 *
 * A shared link names a MOMENT (`t`, or a `from`/`to` clip); the recipient has to upload
 * the file to resolve it (replays live in this browser's IndexedDB, not on a server), and
 * dropping the params on upload landed them at the start instead — the one thing the link
 * existed to communicate. Anything else on the query string is not carried over.
 */
export function replayUrl(id: string, current: { get(k: string): string | null }): string {
    const keep = new URLSearchParams();
    for (const k of ['t', 'from', 'to', 'g']) {
        const v = current.get(k);
        if (v != null) keep.set(k, v);
    }
    const qs = keep.toString();
    return `/Replay?id=${encodeURIComponent(id)}${qs ? `&${qs}` : ''}`;
}

/** The header fields a stored replay's id is hashed from (with the whole content). */
export function idHeader(h: Header): ReplayIdHeader {
    return { p1: h.P1, p2: h.P2, date: h.Date, result: h.Result, p1Leader: h.P1Leader, p2Leader: h.P2Leader };
}

/**
 * What Recent Replays shows for a file. Each profile of one game is its own stored replay,
 * under its own id: the viewer never joins two files (SPEC §6.2, §16.3).
 */
export function storedMeta(h: Header, savedAt: number): Omit<StoredReplayMeta, 'id'> {
    const game = gameNumberOf(h);
    return {
        // Shown in Recent Replays: neutralised for display like every other file string (SPEC §20).
        player1: displayText(h.P1),
        player2: displayText(h.P2),
        result: h.Result,
        savedAt,
        visibility: h.Visibility,
        date: h.Date,
        ...(h.Match ? { match: h.Match } : {}),
        ...(game !== undefined ? { gameNumber: game } : {}),
    };
}

/**
 * Persist a .swupgn and return the id the replay viewer opens it by (`/Replay?id=<id>`).
 *
 * Shared by the upload flow and the in-game "Watch replay" action. `checked` is the caller's
 * own `openReplay` of `rawContent` (the upload box), so the file is not opened twice. A file
 * the viewer refuses is never stored: `openReplay` throws first.
 */
export async function storeReplayContent(rawContent: string, checked?: OpenedReplay): Promise<{ id: string; replay: OpenedReplay }> {
    const replay = checked ?? await openReplay(rawContent);
    const h = replay.file.header;
    const id = await storeReplay(await generateReplayId(idHeader(h), rawContent), rawContent, storedMeta(h, Date.now()));
    return { id, replay };
}
