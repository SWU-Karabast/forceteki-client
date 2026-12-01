import { render, type Seat, type SwuPgnFile } from '@swupgn/format';
import { flatten } from './displayText';
import { formatRoundPhase } from './replayPosition';
import { changeLines, diffBoards, type WordContext } from './swupgnChanges';
import { cardNames } from './swupgnNames';
import type { StepTimeline } from './swupgnTimeline';

/**
 * The story of each step, for the Story and Moves tabs, the caption and the text log.
 *
 * Two sources, and a step uses the first it has:
 *  - `blocks`: the file's own narrative records, turned into text by the SDK's `render` (SPEC
 *    §13, §15). The wording is the SDK's, so the viewer says what any other reader of the file says.
 *  - `boards`: what changed between the board at the step before and the board at this one
 *    (swupgnChanges). A file may hold no block at all, and Karabast's writer writes none yet.
 *    These lines say what changed, never why.
 */
export interface StoryLine {

    /** The line without its number or letter. */
    text: string;

    /** 0 for a top-level line; 1 and up for what happened under it (blocks only). */
    depth: number;
}

export interface StepStory {
    index: number;
    source: 'blocks' | 'boards';
    lines: StoryLine[];

    /** The step in one line: its first top-level line. */
    label: string;

    /** How many more top-level lines the step has than its label shows. */
    extra: number;

    /** Whose turn it was when the step's decision was made (`g.active` at the step before), when the file says. */
    turn?: Seat;
}

/** What a step that changed nothing on the board reads as. */
export const NO_CHANGE = 'No change on the board';

/** What the first step reads as: the board the game opens on, which nothing on screen led to. */
export const OPENING = 'The opening board';

const STEP_HEADER = /^Step (\d+)$/;
const LINE = /^((?: {3})*)(?:\d+|[a-z]+)\. (.*)$/;
const LATER_STEP = /^\((?:step (\d+)|after the last step)\) (.*)$/;

/**
 * A copy of the file whose free text holds no line break, so that `render`'s output can be
 * split into lines and read back by step: a card name or a block's text off an untrusted file
 * could otherwise forge a "Step 7" line of its own.
 */
function onOneLine(file: SwuPgnFile): SwuPgnFile {
    const flat = (v: unknown): string => (typeof v === 'string' ? flatten(v) : '');
    return {
        ...file,
        header: Object.fromEntries(Object.entries(file.header).map(([k, v]) => [k, flat(v)])),
        cards: file.cards.map((c) => ({ ...c, name: flat(c?.name), ...(typeof c?.backSideName === 'string' ? { backSideName: flat(c.backSideName) } : {}) })),
        records: file.records.map((r) => (r && typeof r === 'object' && r.t === 'block'
            ? { ...r, kind: flat(r.kind), ...(typeof r.text === 'string' ? { text: flat(r.text) } : {}) }
            : r)),
    };
}

/** `render(file)`, read back as lines per step: frame index -> the lines under its "Step N" header. */
function renderedByStep(file: SwuPgnFile, timeline: StepTimeline): Map<number, StoryLine[]> {
    const out = new Map<number, StoryLine[]>();
    let current: StoryLine[] | null = null;
    for (const raw of render(onOneLine(file)).split('\n')) {
        const header = STEP_HEADER.exec(raw);
        if (header) {
            const index = timeline.indexOfSeq(Number(header[1]));
            current = index === undefined ? null : (out.get(index) ?? []);
            if (index !== undefined && current) out.set(index, current);
            continue;
        }
        const line = LINE.exec(raw);
        if (!line) {
            // A round banner, "After the last step", a blank line: none belongs to a step.
            if (!raw.startsWith(' ')) current = raw.startsWith('===') ? current : null;
            continue;
        }
        const depth = line[1].length / 3;
        // `render` tells a block under its parent, and marks one that belongs to a later step
        // than its parent with that step ("(step 10) ..."). It is filed under its own step here.
        const later = depth > 0 ? LATER_STEP.exec(line[2]) : null;
        if (later) {
            const index = later[1] === undefined ? undefined : timeline.indexOfSeq(Number(later[1]));
            if (index !== undefined) {
                const own = out.get(index) ?? [];
                out.set(index, own);
                own.push({ text: later[2], depth: 0 });
            }
            continue;
        }
        current?.push({ text: line[2], depth });
    }
    return out;
}

/** The story of every step of the file on screen. */
export function buildStory(file: SwuPgnFile, timeline: StepTimeline, seatName: (seat: Seat) => string): StepStory[] {
    const rendered = timeline.hasBlocks ? renderedByStep(file, timeline) : new Map<number, StoryLine[]>();
    const ctx: WordContext = { names: cardNames(file), seatName };
    const out: StepStory[] = [];
    for (let index = 0; index < timeline.length; index++) {
        const turn = index > 0 ? timeline.steps[index - 1].active : undefined;
        const fromBlocks = rendered.get(index);
        if (fromBlocks?.length) {
            const top = fromBlocks.filter((l) => l.depth === 0);
            out.push({ index, source: 'blocks', lines: fromBlocks, label: (top[0] ?? fromBlocks[0]).text, extra: Math.max(0, top.length - 1), ...(turn ? { turn } : {}) });
            continue;
        }
        if (index === 0) {
            out.push({ index, source: 'boards', lines: [{ text: OPENING, depth: 0 }], label: OPENING, extra: 0 });
            continue;
        }
        const next = timeline.at(index);
        const changes = changeLines(diffBoards(timeline.at(index - 1), next), timeline.at(index - 1), next, ctx);
        // The lines come weightiest first, so the caption is the first of them.
        const lead = changes[0];
        const lines = changes.map((c) => ({ text: c.text, depth: 0 }));
        out.push({
            index, source: 'boards',
            lines: lines.length ? lines : [{ text: NO_CHANGE, depth: 0 }],
            label: lead && lead.weight < 3 ? lead.text : NO_CHANGE,
            extra: Math.max(0, changes.filter((c) => c.weight < 3).length - 1),
            ...(turn ? { turn } : {}),
        });
    }
    return out;
}

const letters = (n: number): string => {
    let s = '';
    for (let k = n + 1; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(97 + ((k - 1) % 26)) + s;
    return s;
};

/**
 * The game as plain text, for the text log download. A file with blocks is the SDK's own
 * `render`, untouched. A file without is the same layout built from the board changes, with a
 * first line that says so.
 */
export function storyText(file: SwuPgnFile, timeline: StepTimeline, story: readonly StepStory[]): string {
    if (timeline.hasBlocks) return render(file);
    const out: string[] = ['This file records the board at each step and no story. The lines below say what changed on the board, not why.', ''];
    let round: number | undefined;
    for (const s of story) {
        const step = timeline.steps[s.index];
        if (step.round !== undefined && step.round !== round && step.phase !== 'setup') {
            round = step.round;
            out.push(`=== Round ${round} ===`);
        }
        const where = formatRoundPhase(step);
        out.push(`Step ${step.seq}${where ? ` (${where})` : ''}`);
        const counters: number[] = [];
        for (const line of s.lines) {
            counters.length = line.depth + 1;
            counters[line.depth] = (counters[line.depth] ?? 0) + 1;
            const label = line.depth === 0 ? `${counters[0]}.` : `${letters(counters[line.depth] - 1)}.`;
            out.push(`${'   '.repeat(line.depth)}${label} ${line.text}`);
        }
    }
    return `${out.join('\n')}\n`;
}
