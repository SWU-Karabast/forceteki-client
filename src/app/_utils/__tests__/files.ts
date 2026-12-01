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

export interface Opened { file: SwuPgnFile; timeline: StepTimeline }

export const openText = (text: string): Opened => {
    const file = parse(text);
    return { file, timeline: new StepTimeline(file) };
};

export const openVector = (name: string): Opened => openText(vectorText(`${name}.swupgn`));
export const openReal = (view: 'full' | 'p1' | 'p2' | 'public'): Opened => openText(realGameText(view));

/** The same file with every block taken out: what a writer that writes boards only would have written. */
export const withoutBlocks = (o: Opened): Opened => {
    const file: SwuPgnFile = { ...o.file, records: o.file.records.filter((r: SwuRecord) => r.t !== 'block') };
    return { file, timeline: new StepTimeline(file) };
};

export const seatName = (seat: 1 | 2): string => `Player ${seat}`;
