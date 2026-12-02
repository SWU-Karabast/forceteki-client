import type { SwuPgnFile } from '@swupgn/format';
import type { Issue } from '@swupgn/format/validate';
import { displayText, shorten } from './displayText';
import { formatVisibility } from './replayHeader';
import type { StepTimeline } from './swupgnTimeline';

/**
 * What the viewer says about a file it has opened.
 *
 * The file is valid: the viewer opens nothing else (swupgnOpen). So there is no "does the
 * file agree with itself" here; the SDK's validator answered that. What is left is what a
 * valid file can still be worth telling: the validator's warnings (SPEC §21), what the header
 * says about where the file came from (§5.2, §5.3), and what kind of file it is, which decides
 * how much the viewer can show.
 */
export interface FileNote {
    severity: 'warning' | 'info';
    text: string;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function fileNotes(file: SwuPgnFile, timeline: StepTimeline, warnings: readonly Issue[]): FileNote[] {
    const out: FileNote[] = [];
    const h = file.header;
    const count = (code: string): number => warnings.filter((w) => w.code === code).length;

    // ---- The validator's warnings, by code. Their messages are free text and are not shown.
    const writerErrors = /^\d+$/.test(h.WriterErrors ?? '') ? Number(h.WriterErrors) : 0;
    if (writerErrors > 0) {
        out.push({ severity: 'warning', text: `The writer reports ${plural(writerErrors, 'change', 'changes')} it failed to record: the board may be wrong between some steps.` });
    }
    if (count('newer-minor') > 0) {
        out.push({ severity: 'warning', text: `Written as ${shorten(displayText(h.Game))}, newer than this viewer reads (SWU-PGN/0.1). Before the format freezes a minor version may change anything, so it may be misread.` });
    }
    if (count('unknown-type') > 0) {
        out.push({ severity: 'warning', text: `${plural(count('unknown-type'), 'record is', 'records are')} of a type this viewer does not know, and changed nothing here.` });
    }
    if (count('unknown-section') > 0) {
        out.push({ severity: 'warning', text: `${plural(count('unknown-section'), 'section', 'sections')} this viewer does not know ${count('unknown-section') === 1 ? 'was' : 'were'} skipped unread.` });
    }
    if (count('dangling-annotation') > 0) {
        out.push({ severity: 'warning', text: `${plural(count('dangling-annotation'), 'note points', 'notes point')} at a step the file does not have.` });
    }
    if (count('too-many-issues') > 0) {
        out.push({ severity: 'warning', text: 'The validator stopped listing warnings: there are more than it reports.' });
    }
    const known = new Set(['writer-errors', 'newer-minor', 'unknown-type', 'unknown-section', 'dangling-annotation', 'too-many-issues']);
    const other = [...new Set(warnings.filter((w) => !known.has(w.code)).map((w) => w.code))];
    for (const code of other.slice(0, 10)) {
        out.push({ severity: 'warning', text: `The validator warns: ${shorten(displayText(code))}.` });
    }

    // ---- Provenance (SPEC §5.3).
    const engine = h.Engine ?? '';
    if (engine.endsWith('-dirty')) {
        out.push({ severity: 'warning', text: 'Written by a development build with uncommitted changes: the build that wrote it cannot be found again.' });
    } else if (engine.endsWith('@unknown')) {
        out.push({ severity: 'warning', text: 'The writer could not name its own build, so the file cannot be traced to one.' });
    }

    // ---- What kind of file this is.
    const view = formatVisibility(h.Visibility);
    if (h.Visibility === 'perspective:1' || h.Visibility === 'perspective:2') {
        out.push({ severity: 'info', text: `${view}: the file holds only what that seat could know. The other hand is a count, and cards that seat never saw are not in it. A card it knows in the other hand is shown at the front of that hand: the file does not say where in the hand it sits.` });
    } else if (h.Visibility === 'public') {
        out.push({ severity: 'info', text: 'Public view: the file holds only what was shown to both seats. Both hands are counts. A card shown to both seats is at the front of its hand: the file does not say where in the hand it sits.' });
    }
    if (!timeline.hasPlaces) {
        out.push({ severity: 'info', text: 'The file does not record the order of the cards in a row or a pile. Each arena, hand, resource row and discard pile is shown in a fixed order that is not the game\'s, and the card on top of a discard pile may not be the last one put there.' });
    }
    if (!timeline.hasBlocks) {
        out.push({ severity: 'info', text: 'The file records the board at each step and no story. Moves, captions and the story say what changed on the board, not why; attacks, choices and per-card counts are not in it.' });
    }
    if (h.Steps === 'event') {
        out.push({ severity: 'info', text: 'Steps in this file are finer than one decision each.' });
    }
    const undos = /^\d+$/.test(h.Undos ?? '') ? Number(h.Undos) : 0;
    if (undos > 0) {
        out.push({ severity: 'info', text: `${plural(undos, 'decision was', 'decisions were')} taken back during the game. The file holds only what stood.` });
    }
    if (timeline.trailingRecords > 0) {
        out.push({ severity: 'info', text: `${plural(timeline.trailingRecords, 'record comes', 'records come')} after the last step. No board holds them, so they are not shown.` });
    }
    return out;
}
