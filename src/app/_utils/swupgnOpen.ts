import { parse, SwuPgnError, type ParseLimits, type SwuPgnFile } from '@swupgn/format';
import type { Issue } from '@swupgn/format/validate';
import { ReplayRefusedError } from './replayRefusal';
import { StepTimeline } from './swupgnTimeline';

/**
 * The one way a `.swupgn` text becomes something the viewer shows.
 *
 * The reader is `@swupgn/format` (SWU-PGN 0.1), installed from `vendor/` (see vendor/README.md
 * for the server commit it was built from). The viewer opens only a file the SDK's validator
 * calls `valid`: an invalid file applies to a board that may be wrong, and a wrong board is
 * worse than none. Everything else is refused with its code and line.
 */
export interface OpenedReplay {
    file: SwuPgnFile;

    /** The viewer's frames: one per step. */
    timeline: StepTimeline;

    /** What the validator said about a file it still calls valid: warnings only (SPEC §21). */
    warnings: readonly Issue[];
}

/**
 * Stricter than the SDK's defaults where the viewer pays per record: it applies every record
 * and validates every line in the browser. A real game is a few thousand records.
 */
export const VIEWER_LIMITS: ParseLimits = { maxRecords: 200_000 };

/** Whose view a file is, from its `Visibility` tag (SPEC §10.1). */
export type FileView = 'full' | 'public' | 1 | 2;

export function viewOf(file: Pick<SwuPgnFile, 'header'>): FileView {
    const v = file.header.Visibility;
    return v === 'full' ? 'full' : v === 'perspective:1' ? 1 : v === 'perspective:2' ? 2 : 'public';
}

/**
 * Whether `text` is a file of the SWU-PGN 1.0 pilot format (SPEC Appendix C): its first
 * non-blank line is a `Game` tag naming major version 1. Read from the tag itself; the
 * parser's `unsupported-major` covers every other major, and its message is never matched.
 */
export function isLegacyPilotFile(text: string): boolean {
    return /^\uFEFF?\s*\[Game[ \t]+"SWU-PGN\/1\.\d+"\]/.test(text);
}

/** Parse `text`, turning the parser's rejection into the viewer's refusal. */
function parseOrRefuse(text: string): SwuPgnFile {
    if (isLegacyPilotFile(text)) {
        throw new ReplayRefusedError('legacy');
    }
    try {
        return parse(text, VIEWER_LIMITS);
    } catch (err) {
        if (err instanceof SwuPgnError) {
            throw new ReplayRefusedError('malformed', { code: err.code, line: err.line });
        }
        throw err;
    }
}

/**
 * Open a `.swupgn` text, or throw a `ReplayRefusedError` saying why not. The validator is
 * loaded here, on demand: it is the only part of the SDK that loads `ajv`, and only the Replay
 * page's own chunk should carry it.
 */
export async function openReplay(text: string): Promise<OpenedReplay> {
    const file = parseOrRefuse(text);
    const { validate } = await import('@swupgn/format/validate');
    const report = validate(text, { limits: VIEWER_LIMITS });
    if (report.level !== 'valid') {
        const first = report.issues.find((i) => i.severity !== 'warning') ?? report.issues[0];
        throw new ReplayRefusedError(report.level === 'malformed' ? 'malformed' : 'invalid', { code: first?.code, line: first?.line, issues: report.issues });
    }
    let timeline: StepTimeline;
    try {
        timeline = new StepTimeline(file);
    } catch (err) {
        // The validator applied every record already, so this is not reached for a valid file.
        if (err instanceof SwuPgnError) {
            throw new ReplayRefusedError('invalid', { code: err.code, line: err.line });
        }
        throw err;
    }
    if (timeline.length === 0) {
        throw new ReplayRefusedError('no-steps');
    }
    return { file, timeline, warnings: report.issues };
}
