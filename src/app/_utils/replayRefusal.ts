import { SwuPgnError } from '@swupgn/format';
import type { Issue } from '@swupgn/format/validate';

/**
 * Why the viewer did not open a file.
 *
 * - `legacy`: a SWU-PGN 1.0 pilot file (SPEC Appendix C). Not readable, and there is no converter.
 * - `malformed`: the parser rejected it. `code` and `line` are the parser's (SPEC §21, fatal).
 * - `invalid`: it parses but the validator found an error. `code` and `line` are the first
 *   error's, and `issues` holds the whole report.
 * - `no-steps`: nothing to show: the board is only promised at a step (SPEC §8.2).
 * - `too-heavy`: more than the viewer will hold in memory.
 */
export type RefusalReason = 'legacy' | 'malformed' | 'invalid' | 'no-steps' | 'too-heavy';

/** The viewer refusing a file. Callers branch on `reason` and `code`, never on the message. */
export class ReplayRefusedError extends Error {
    public readonly reason: RefusalReason;

    /** The SWU-PGN issue code (SPEC §21), for `malformed` and `invalid`. */
    public readonly code?: string;

    /** The 1-based line the issue was found on, when it has one. */
    public readonly line?: number;

    /** The validator's issues, for `invalid`. */
    public readonly issues?: readonly Issue[];

    public constructor(reason: RefusalReason, opts: { code?: string; line?: number; issues?: readonly Issue[] } = {}) {
        super(refusalMessage(reason, opts.code, opts.line));
        this.name = 'ReplayRefusedError';
        this.reason = reason;
        this.code = opts.code;
        this.line = opts.line;
        this.issues = opts.issues;
    }
}

export const LEGACY_MESSAGE = 'This is a legacy SWU-PGN 1.0 pilot file. The pilot format was replaced by SWU-PGN 0.1, which is a different format, so this file cannot be read here. There is no converter.';
const TOO_BIG = 'This replay is larger than any real game, so it was not opened.';

const at = (line: number | undefined) => (line != null ? ` on line ${line}` : '');

/** Words for each code a parser or a validator reports (SPEC §21). The code's own message is free text and is never shown. */
function codeMessage(code: string | undefined, line: number | undefined): string {
    switch (code) {
        case 'not-swupgn':
            return 'This is not a SWU-PGN replay: a .swupgn file starts with a [Game "SWU-PGN/0.1"] line.';
        case 'unsupported-major':
            return 'This replay was written in an incompatible version of SWU-PGN (this viewer reads 0.x), so it cannot be opened here. A newer Karabast may open it.';
        case 'too-large':
        case 'line-too-long':
        case 'too-many-records':
        case 'too-deep':
            return TOO_BIG;
        case 'bad-header-line':
            return `The replay's header is damaged${at(line)}: a header line holds something other than [Tag "value"] pairs.`;
        case 'bad-escape':
            return `The replay's header is damaged${at(line)}: a value uses a backslash escape other than \\\\ or \\".`;
        case 'duplicate-tag':
            return `The replay's header names the same tag twice${at(line)}, so there is no telling which value is right.`;
        case 'missing-tag':
            return 'The replay\'s header is missing a required tag, so it cannot be opened.';
        case 'bad-count':
            return 'The replay\'s header gives a count (Rounds, Undos, GameNumber, WriterRevision or WriterErrors) that is not a whole number.';
        case 'duplicate-section':
            return `The replay has the same %%% section twice${at(line)}, so there is no telling which one to play.`;
        case 'record-outside-section':
            return `The replay is damaged${at(line)}: a record comes before the first %%% section.`;
        case 'bad-json':
            return `The replay is damaged${at(line)}: that line is not valid JSON. The file may be cut short or edited by hand.`;
        case 'duplicate-key':
            return `The replay is damaged${at(line)}: a record names the same field twice, so there is no telling which value is right.`;
        case 'reserved-key':
            return `The replay was refused${at(line)}: it uses a name reserved for safety (such as __proto__ or constructor) as a tag or a field.`;
        case 'schema':
            return `The replay is not valid${at(line)}: that line does not have the shape the format requires.`;
        case 'not-object':
            return `The replay is not valid${at(line)}: that line is JSON but not an object.`;
        case 'number-range':
            return `The replay is not valid${at(line)}: it holds a number that is not a whole number in the allowed range.`;
        case 'card-index':
            return `The replay is not valid${at(line)}: a CARDS line has no id or no name.`;
        case 'card-not-indexed':
            return `The replay is not valid${at(line)}: it names a card its own CARDS section does not list.`;
        case 'unknown-entity':
            return `The replay is not valid${at(line)}: a record refers to a card that is not on the board at that point.`;
        case 'duplicate-entity':
        case 'reused-id':
            return `The replay is not valid${at(line)}: a record creates a card under an id that is or was already in use.`;
        case 'parent-rel':
            return `The replay is not valid${at(line)}: an attached or captured card is not held by a card in play.`;
        case 'seq-order':
            return `The replay is not valid${at(line)}: its steps are not numbered 0, 1, 2, … in order.`;
        case 'bad-zone':
        case 'bad-relation':
            return `The replay is not valid${at(line)}: it uses a zone or a relation this viewer does not know. A file from a newer Karabast needs a newer viewer.`;
        case 'profile':
            return `The replay is not valid${at(line)}: it holds something its own Visibility says it must not (a seed, a full deck list, or a card its viewer never saw).`;
        case 'result-mismatch':
            return 'The replay is not valid: the Result in its header does not match how the game ended.';
        case 'block-fields':
            return `The replay is not valid${at(line)}: a story record is missing a field its kind requires, or carries one it must not.`;
        default:
            return `The replay could not be read (${code ?? 'unknown problem'}${at(line)}).`;
    }
}

function refusalMessage(reason: RefusalReason, code: string | undefined, line: number | undefined): string {
    switch (reason) {
        case 'legacy': return LEGACY_MESSAGE;
        case 'no-steps': return 'This replay has no steps, so there is no board to show.';
        case 'too-heavy': return 'This replay is too large to show: it keeps more cards on the board for more steps than any real game. It was not opened.';
        default: return codeMessage(code, line);
    }
}

/**
 * What to tell the user when a replay cannot be opened. A refusal says its own words, built
 * from its code; a bare parser error is worded by its code too, never by its message (which
 * is free text and may quote the file); anything else (storage, the network) by its message.
 */
export function replayErrorMessage(err: unknown, fallback = 'Failed to read the replay file.'): string {
    if (err instanceof ReplayRefusedError) {
        return err.message;
    }
    if (err instanceof SwuPgnError) {
        return codeMessage(err.code, err.line);
    }
    return err instanceof Error && err.message ? err.message : fallback;
}
