import { formatResult, formatVisibility } from './replayHeader';
import type { StoredReplayMeta } from './replayStorage';

/**
 * Recent replays, grouped by match.
 *
 * Every lobby game's file carries `Match` and `GameNumber` (SPEC §5.2): `Match` is the same
 * for the games of one match, such as a best of three. It is an opaque hash, so it is used for
 * one thing only, telling whether two stored files belong to the same match, and is never
 * shown. What is shown is the game number.
 *
 * Each stored file is its own row, opened on its own. Two views of one game (both seats'
 * files, say) sit side by side in their match and are never merged: together they would hold
 * what only the full record may (SPEC §16.3).
 */
export interface ReplayRow {
    meta: StoredReplayMeta;

    /** "Game 2 · Player 1's view · Player 2 wins" — each part only when the stored file says it. */
    detail: string;

    /** A replay stored by a viewer that read the 1.0 pilot format: it cannot be opened. */
    legacy: boolean;
}

export interface ReplayGroup {

    /** Stable key for the group: the match's hash for a match, the replay's id otherwise. Not for display. */
    key: string;

    /** Whether the rows are games of one match (more than one file with the same `Match`). */
    isMatch: boolean;
    rows: ReplayRow[];

    /** The newest `savedAt` among the rows. */
    savedAt: number;
}

const VIEW_ORDER: Record<string, number> = { full: 0, 'perspective:1': 1, 'perspective:2': 2, public: 3 };

function rowOf(meta: StoredReplayMeta): ReplayRow {
    // A replay stored before SWU-PGN 0.1 has no Visibility: every 0.1 file has one.
    const legacy = !meta.visibility;
    if (legacy) return { meta, detail: 'Legacy 1.0 pilot file: cannot be read', legacy };
    const result = meta.result ? formatResult(meta.result) : '';
    const outcome = result === 'Player 1' || result === 'Player 2' ? `${result} wins` : result;
    const parts = [
        meta.match && meta.gameNumber !== undefined ? `Game ${meta.gameNumber}` : '',
        formatVisibility(meta.visibility),
        outcome,
    ];
    return { meta, detail: parts.filter(Boolean).join(' · '), legacy };
}

/** Group stored replays by match, newest group first; within a match, by game number and then by view. */
export function groupReplays(metas: readonly StoredReplayMeta[]): ReplayGroup[] {
    const byMatch = new Map<string, ReplayRow[]>();
    const singles: ReplayRow[] = [];
    for (const meta of metas) {
        const row = rowOf(meta);
        if (!row.legacy && meta.match) byMatch.set(meta.match, [...(byMatch.get(meta.match) ?? []), row]);
        else singles.push(row);
    }
    const groups: ReplayGroup[] = singles.map((row) => ({ key: row.meta.id, isMatch: false, rows: [row], savedAt: row.meta.savedAt }));
    for (const [match, rows] of byMatch) {
        rows.sort((a, b) => (a.meta.gameNumber ?? 0) - (b.meta.gameNumber ?? 0)
            || (VIEW_ORDER[a.meta.visibility ?? ''] ?? 9) - (VIEW_ORDER[b.meta.visibility ?? ''] ?? 9)
            || b.meta.savedAt - a.meta.savedAt);
        groups.push({ key: `match:${match}`, isMatch: rows.length > 1, rows, savedAt: Math.max(...rows.map((r) => r.meta.savedAt)) });
    }
    return groups.sort((a, b) => b.savedAt - a.savedAt);
}

/** A match group's heading: how many games of it are stored. The match itself has no name to show. */
export function matchHeading(group: ReplayGroup): string {
    const games = new Set(group.rows.map((r) => r.meta.gameNumber)).size;
    return games > 1 ? `One match · ${games} games` : 'One game · several views';
}
