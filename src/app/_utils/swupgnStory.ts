import { render, type BlockRecord, type Seat, type SwuPgnFile } from '@swupgn/format';
import { flatten } from './displayText';
import { formatRoundPhase } from './replayPosition';
import { blockDetails, sourcesThatLeft, withDetails } from './swupgnBlockWords';
import { changeLines, diffBoards, type WordContext } from './swupgnChanges';
import { cardNames } from './swupgnNames';
import type { StepTimeline } from './swupgnTimeline';

/**
 * The story of each step, for the Story and Moves tabs, the caption and the text log.
 *
 * Two sources, and a step uses the first it has:
 *  - `blocks`: the file's own narrative records, turned into text by the SDK's `render` (SPEC
 *    §13, §15). The wording is the SDK's, so the viewer says what any other reader of the file
 *    says. `render` does not word three things a block may carry: an ability's name, the way
 *    something happened (`how`) and who chose (`by`). Those are added to its line from the
 *    block's own fields (swupgnBlockWords), in brackets at the end.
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

/**
 * The file's blocks in the order `render` tells them: each block that has no parent among the
 * blocks before it, in file order, followed by the blocks under it, depth first.
 */
function blocksAsRendered(file: SwuPgnFile): BlockRecord[] {
    interface Node { block: BlockRecord; children: Node[] }
    const byId = new Map<unknown, Node>();
    const top: Node[] = [];
    for (const r of file.records) {
        if (!r || typeof r !== 'object' || r.t !== 'block') continue;
        const node: Node = { block: r, children: [] };
        byId.set(r.id, node);
        const parent = r.parent === undefined ? undefined : byId.get(r.parent);
        (parent ? parent.children : top).push(node);
    }
    const out: BlockRecord[] = [];
    const walk = (n: Node): void => {
        out.push(n.block);
        n.children.forEach(walk);
    };
    top.forEach(walk);
    return out;
}

/**
 * `render(file)` as lines, each block's line carrying the details `render` leaves out. The
 * k-th block line is the k-th block in `render`'s own order; were the two ever to disagree in
 * number, the lines are returned as `render` wrote them and nothing is added to the wrong one.
 */
export function renderedLines(file: SwuPgnFile): string[] {
    const flat = onOneLine(file);
    const lines = render(flat).split('\n');
    const blocks = blocksAsRendered(flat);
    if (lines.filter((l) => LINE.test(l)).length !== blocks.length) return lines;
    // A seat is named as `render` names it, so a line reads in one voice.
    const seat = (p: Seat): string => (p === 1 ? flat.header.P1 : flat.header.P2) || `Player ${p}`;
    const left = sourcesThatLeft(flat);
    let k = 0;
    return lines.map((raw) => {
        if (!LINE.test(raw)) return raw;
        const b = blocks[k++];
        return withDetails(raw, blockDetails(b, seat, left.get(b.id)));
    });
}

/** `render(file)`, read back as lines per step: frame index -> the lines under its "Step N" header. */
function renderedByStep(file: SwuPgnFile, timeline: StepTimeline): Map<number, StoryLine[]> {
    const out = new Map<number, StoryLine[]>();
    const linesOf = (index: number): StoryLine[] => {
        const own = out.get(index) ?? [];
        out.set(index, own);
        return own;
    };
    // Where the line at each depth was filed: its step (undefined: nowhere) and the depth it
    // was told at there, so that the lines under it follow it.
    interface Filed { index: number | undefined; offset: number }
    const filed: Filed[] = [];
    let current: number | undefined;
    for (const raw of renderedLines(file)) {
        const header = STEP_HEADER.exec(raw);
        if (header) {
            current = timeline.indexOfSeq(Number(header[1]));
            continue;
        }
        const line = LINE.exec(raw);
        if (!line) {
            // A round banner, "After the last step", a blank line: none belongs to a step.
            if (!raw.startsWith(' ') && !raw.startsWith('===')) current = undefined;
            continue;
        }
        const depth = line[1].length / 3;
        // `render` tells a block under its parent, and marks one that belongs to a later step
        // than its parent with that step ("(step 10) ..."). It is filed under its own step here,
        // as a top-level line, and the lines under it go with it: a line with no mark is in
        // the step of the line above it.
        const later = depth > 0 ? LATER_STEP.exec(line[2]) : null;
        let at: Filed;
        let text = line[2];
        if (depth === 0) {
            at = { index: current, offset: 0 };
        } else if (later) {
            at = { index: later[1] === undefined ? undefined : timeline.indexOfSeq(Number(later[1])), offset: depth };
            text = later[2];
        } else {
            at = filed[depth - 1] ?? { index: undefined, offset: 0 };
        }
        filed.length = depth;
        filed[depth] = at;
        if (at.index !== undefined) linesOf(at.index).push({ text, depth: depth - at.offset });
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
 * `render`, with the same details added to each line as the Story tab shows. A file without is
 * the same layout built from the board changes, with a first line that says so.
 */
export function storyText(file: SwuPgnFile, timeline: StepTimeline, story: readonly StepStory[]): string {
    if (timeline.hasBlocks) return renderedLines(file).join('\n');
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
