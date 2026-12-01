// Client-owned. SWU-PGN SPEC §20 "Display injection": every string a file holds is text an
// attacker controls, and the SDK's reader hands it over as written.

/**
 * Bidirectional formatting: the embeddings and overrides (U+202A–U+202E), the isolates
 * (U+2066–U+2069) and the three marks (LRM, RLM, ALM). An override can make a line read
 * differently from what it says (U+202E before "nruter" shows it as "return"), and nothing a
 * card name, a note or a header value legitimately needs is lost without them.
 */
const BIDI = /[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/g;

/** C0 and C1 controls other than tab and line feed, and the Unicode line/paragraph separators. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029]/g;

/**
 * A string from a `.swupgn` file, made safe to SHOW (CARDS names, `Reason`, block and effect
 * text, annotation text and author, P1/P2, unknown fields). React already escapes it for HTML,
 * so this neutralises what escaping does not: bidi formatting is dropped and other control
 * characters become a space. Tab and line feed are kept, because a note may span lines. A
 * non-string becomes `''`.
 *
 * Display only: the file itself is never rewritten, so an export carries the file's text.
 */
export function displayText(v: unknown): string {
    return typeof v === 'string' ? v.replace(BIDI, '').replace(CONTROL, ' ') : '';
}

/** Longer than any printed card's `Title, Subtitle`. */
const MAX_NAME_LENGTH = 120;

/** Line breaks, other control characters and bidirectional controls, which one line never holds. */
// eslint-disable-next-line no-control-regex
const NOT_ON_A_LINE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

/** `text` as one line: each line break, other control character and bidi control becomes a space. */
export function flatten(text: string): string {
    return text.replace(NOT_ON_A_LINE, ' ');
}

/**
 * A name as the viewer shows it on one line: flattened, and cut to 119 UTF-16 code units and
 * `…` when longer than 120, so a hostile `CARDS` index cannot make every caption grow without bound.
 */
export function shorten(name: string): string {
    const flat = flatten(name);
    return flat.length > MAX_NAME_LENGTH ? `${flat.slice(0, MAX_NAME_LENGTH - 1)}…` : flat;
}

/** A file string as a one-line label: `displayText`, then flattened. */
export function lineText(v: unknown): string {
    return flatten(displayText(v));
}
