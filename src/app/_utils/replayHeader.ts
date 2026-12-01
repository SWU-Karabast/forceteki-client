import type { Header } from '@swupgn/format';

/** The four outcomes SWU-PGN defines (SPEC §5.1 `Result`). */
export type KnownResult = 'P1' | 'P2' | 'Draw' | 'Incomplete';

/**
 * A `Result` as this viewer reads it. One it does not know (a later version's) reads as
 * `Incomplete`, as does `p1` (the tag is case-sensitive). Compare against this, never the raw
 * header value.
 */
export function resultOf(result: unknown): KnownResult {
    return result === 'P1' || result === 'P2' || result === 'Draw' ? result : 'Incomplete';
}

/** A `Result` in words: `Player 1`, `Player 2`, `Draw`, or `Incomplete` for anything else. */
export function formatResult(result: unknown): string {
    const known = resultOf(result);
    return known === 'P1' ? 'Player 1' : known === 'P2' ? 'Player 2' : known;
}

/** Whose view a file is, in words, from its `Visibility` tag (SPEC §10.1). */
export function formatVisibility(visibility: unknown): string {
    switch (visibility) {
        case 'full': return 'Full record';
        case 'perspective:1': return 'Player 1\'s view';
        case 'perspective:2': return 'Player 2\'s view';
        case 'public': return 'Public view';
        default: return '';
    }
}

/** `1h 04m` / `12m 31s` / `48s`, from a millisecond span. */
function formatSpan(ms: number): string {
    const total = Math.round(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
}

/**
 * RFC 3339 with an explicit offset (`Z` or `±hh:mm`), as SPEC §5 requires of `Date` and
 * `EndDate`. `Date.parse` reads an offset-less stamp as LOCAL time, which is finite and
 * plausible, so a duration from one would be silently wrong by the viewer's UTC offset. A
 * stamp that does not say its zone is treated as not recorded.
 */
const utcMs = (v: string | undefined): number =>
    (v && /(?:Z|[+-]\d{2}:?\d{2})$/.test(v) ? Date.parse(v) : NaN);

/** A header's `GameNumber` when it is one a match can have (SPEC §5.2: 1 or more, and only with `Match`). */
export function gameNumberOf(h: Header): number | undefined {
    const n = h.Match && /^\d+$/.test(h.GameNumber ?? '') ? Number(h.GameNumber) : NaN;
    return Number.isSafeInteger(n) && n >= 1 ? n : undefined;
}

/**
 * The file's own metadata line: whose view it is, how long the game took, and which game of
 * its match it is. `Match` is an opaque hash that only groups games (SPEC §5.2, §16.1): it is
 * never shown, and only the game number is. Each part is printed only when the file states it.
 */
export function formatGameMeta(h: Header): string {
    const parts: string[] = [];
    const view = formatVisibility(h.Visibility);
    if (view) parts.push(view);
    const start = utcMs(h.Date);
    const end = utcMs(h.EndDate);
    // A negative span is a clock that went backwards between the two stamps: say nothing
    // rather than "-3m".
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
        parts.push(formatSpan(end - start));
    }
    const game = gameNumberOf(h);
    if (game !== undefined) parts.push(`Game ${game} of its match`);
    return parts.join(' · ');
}
