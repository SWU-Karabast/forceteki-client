import { readFileSync } from 'fs';
import path from 'path';
import { parse, type SwuPgnFile, type SwuRecord } from '@swupgn/format';
import { StepTimeline } from '../swupgnTimeline';
import { vectorText } from './vectors';

/**
 * A real game: one private-lobby game played to its end (12 rounds, a base destroyed) on a
 * development server at forceteki 58e176d06, by two anonymous seats choosing among the legal
 * options the server offered, and written out by `SWUPGN_DEV_DUMP_DIR`. It is what Karabast's
 * writer writes today: the board at every step, and no blocks at all. `full`, `p1`, `p2` and
 * `public` are the four views of that one game.
 */
export const realGameText = (view: 'full' | 'p1' | 'p2' | 'public'): string =>
    readFileSync(path.join(__dirname, 'fixtures', `real-game.${view}.swupgn`), 'utf8');

/**
 * A second real game, of the writer at forceteki 632d22461 (2026-12-02), made the same way: 151
 * steps, 12 rounds, a base destroyed. That writer still writes no blocks, and now writes the
 * place of every card (`pos`), what an upgrade gives its host, what each effect does (`text`),
 * the last pass, the attack being resolved and, in the `full` file, each deck's order.
 */
export const currentGameText = (view: 'full' | 'p1' | 'p2' | 'public'): string =>
    readFileSync(path.join(__dirname, 'fixtures', `current-game.${view}.swupgn`), 'utf8');

export interface Opened { file: SwuPgnFile; timeline: StepTimeline }

export const openText = (text: string): Opened => {
    const file = parse(text);
    return { file, timeline: new StepTimeline(file) };
};

export const openVector = (name: string): Opened => openText(vectorText(`${name}.swupgn`));
export const openReal = (view: 'full' | 'p1' | 'p2' | 'public'): Opened => openText(realGameText(view));
export const openCurrent = (view: 'full' | 'p1' | 'p2' | 'public'): Opened => openText(currentGameText(view));

/**
 * The text of a vector with some of its lines rewritten: for a field the format defines and no
 * vector carries yet. Each `from` must be one whole line of the file, found once.
 */
export const editedVectorText = (name: string, edits: ReadonlyArray<readonly [from: string, to: string]>): string => {
    const lines = vectorText(`${name}.swupgn`).split('\n');
    for (const [from, to] of edits) {
        const at = lines.indexOf(from);
        if (at === -1 || lines.indexOf(from, at + 1) !== -1) throw new Error(`not one line of ${name}: ${from}`);
        lines[at] = to;
    }
    return lines.join('\n');
};

/** The same file with every block taken out: what a writer that writes boards only would have written. */
export const withoutBlocks = (o: Opened): Opened => {
    const file: SwuPgnFile = { ...o.file, records: o.file.records.filter((r: SwuRecord) => r.t !== 'block') };
    return { file, timeline: new StepTimeline(file) };
};

export const seatName = (seat: 1 | 2): string => `Player ${seat}`;
