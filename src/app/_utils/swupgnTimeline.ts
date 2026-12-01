import { applyRecord, cloneBoard, emptyBoard, type BlockRecord, type Board, type SwuPgnFile, type SwuRecord } from '@swupgn/format';
import { ReplayRefusedError } from './replayRefusal';

/**
 * The viewer's timeline: one frame per `step` of the file.
 *
 * Only the board at each step is normative (SPEC §8.2), so a frame is a step and the board of
 * frame k is what applying every record up to and including step k gives ([A-17]). Nothing
 * between two steps is a state a viewer shows. The records between step k-1 and step k are
 * step group k: what one decision did. Its blocks, when the file has any, say what happened.
 */
export interface StepInfo {

    /** The step's `seq`. A valid file counts 0, 1, 2, … ([W-38]), so it equals the frame index. */
    seq: number;

    /** Milliseconds from the header's `Date`, when the writer recorded it (SPEC §5.5). */
    ms?: number;

    /** The step group: `records[first..last]`, where `records[last]` is the `step` record. */
    first: number;
    last: number;

    /** `g.round`, `g.phase` and `g.active` on the board at this step, each when the file states it (SPEC §7.4). */
    round?: number;
    phase?: string;
    active?: 1 | 2;
}

/** A board with the order its entities arrived in, which the board itself does not hold. */
export interface StepBoard {
    readonly board: Board;

    /**
     * For each entity, the index of the record that put it where it is now (its zone, its
     * parent, its controller). The board is a map with no order, so the viewer lays a zone out
     * in the order the file moved things into it. Display order only: never game state.
     */
    readonly arrival: Readonly<Record<string, number>>;
}

/** A checkpoint is kept every this many steps; a seek applies at most this many step groups. */
const CHECKPOINT_EVERY = 32;

export interface TimelineOptions {

    /** Steps between checkpoints. The default suits a real game; a test lowers it to cross one. */
    checkpointEvery?: number;

    /** The entity cap, `MAX_ENTITIES` by default. */
    maxEntities?: number;
}

/**
 * The most entities the viewer holds on one board ([A-19]: an applier MAY cap them). A real
 * game has a few hundred; the SDK's applier has no cap of its own.
 */
export const MAX_ENTITIES = 5000;

/** The most entities the viewer keeps across all its checkpoints. A real game costs a few thousand. */
export const CHECKPOINT_BUDGET = 100_000;

/** How many boards `at()` keeps for a repeat lookup (the current step and its neighbours). */
const MEMO_SIZE = 8;

const isObject = (r: unknown): r is Record<string, unknown> => typeof r === 'object' && r !== null && !Array.isArray(r);

interface Cursor { index: number; board: Board; arrival: Record<string, number>; live: number }

export class StepTimeline {
    public readonly steps: readonly StepInfo[];

    /** Records after the last `step`: no board holds them ([W-40] is a SHOULD), so nothing shows them. */
    public readonly trailingRecords: number;

    /** Whether the file has any block at all. A writer writes every block or none ([W-65]). */
    public readonly hasBlocks: boolean;

    private readonly records: readonly SwuRecord[];
    private readonly every: number;
    private readonly maxEntities: number;

    /** The entity the previous record removed, for the reveal-in-place rule in `applyOne`. */
    private revealedInPlace: { zone?: string; owner?: number; parent?: unknown; arrival: number } | undefined;
    private readonly bySeq = new Map<number, number>();
    private readonly checkpoints: Cursor[] = [];
    private readonly memo = new Map<number, StepBoard>();
    private cursor: Cursor;

    /**
     * Applies the whole file once, to index its steps and keep checkpoints. Throws `SwuPgnError`
     * when a record cannot apply (SPEC §9.3), and a `too-heavy` refusal past the viewer's caps.
     */
    public constructor(file: SwuPgnFile, options: TimelineOptions = {}) {
        this.records = file.records;
        this.every = Math.max(1, Math.floor(options.checkpointEvery ?? CHECKPOINT_EVERY));
        this.maxEntities = options.maxEntities ?? MAX_ENTITIES;
        const steps: StepInfo[] = [];
        const cur: Cursor = { index: -1, board: emptyBoard(), arrival: {}, live: 0 };
        let first = 0;
        let hasBlocks = false;
        let budget = 0;
        for (let i = 0; i < this.records.length; i++) {
            const r = this.records[i];
            this.applyOne(cur, i);
            if (!isObject(r)) {
                continue;
            }
            if (r.t === 'block') {
                hasBlocks = true;
            } else if (r.t === 'step') {
                const index = steps.length;
                const g = cur.board.entities.g.a;
                steps.push({
                    seq: r.seq, ...(typeof r.ms === 'number' ? { ms: r.ms } : {}), first, last: i,
                    ...(typeof g.round === 'number' ? { round: g.round } : {}),
                    ...(typeof g.phase === 'string' ? { phase: g.phase } : {}),
                    ...(g.active === 1 || g.active === 2 ? { active: g.active } : {}),
                });
                if (!this.bySeq.has(r.seq)) {
                    this.bySeq.set(r.seq, index);
                }
                cur.index = index;
                if (index % this.every === 0) {
                    budget += cur.live;
                    if (budget > CHECKPOINT_BUDGET) {
                        throw new ReplayRefusedError('too-heavy');
                    }
                    this.checkpoints.push(copyCursor(cur));
                }
                first = i + 1;
            }
        }
        this.steps = steps;
        this.trailingRecords = this.records.length - first;
        this.hasBlocks = hasBlocks;
        this.cursor = this.checkpoints.length > 0 ? copyCursor(this.checkpoints[0]) : cur;
    }

    public get length(): number {
        return this.steps.length;
    }

    /** The frame index of the step with this `seq`, or undefined when no step has it. */
    public indexOfSeq(seq: number): number | undefined {
        return this.bySeq.get(seq);
    }

    /**
     * The board at frame `index` ([A-17]), with its arrival order. The result is shared with
     * later callers: treat it as read-only.
     */
    public at(index: number): StepBoard {
        if (!Number.isInteger(index) || index < 0 || index >= this.steps.length) {
            throw new RangeError(`no step at index ${index}`);
        }
        const hit = this.memo.get(index);
        if (hit) {
            return hit;
        }
        const checkpoint = this.checkpoints[Math.floor(index / this.every)];
        // Going forward from where the last lookup stopped is the common case (playback, a step
        // forward); anything else restarts from the checkpoint at or before the step.
        if (this.cursor.index > index || this.cursor.index < checkpoint.index) {
            this.cursor = copyCursor(checkpoint);
        }
        const cur = this.cursor;
        for (let i = this.steps[cur.index].last + 1; i <= this.steps[index].last; i++) {
            this.applyOne(cur, i);
        }
        cur.index = index;
        const out: StepBoard = { board: cloneBoard(cur.board), arrival: { ...cur.arrival } };
        this.memo.set(index, out);
        if (this.memo.size > MEMO_SIZE) {
            this.memo.delete(this.memo.keys().next().value as number);
        }
        return out;
    }

    /** The records of step group `index`, the closing `step` record included. */
    public group(index: number): readonly SwuRecord[] {
        const s = this.steps[index];
        return s ? this.records.slice(s.first, s.last + 1) : [];
    }

    /** The blocks of step group `index`, in file order. Empty for a file that writes none. */
    public blocksOf(index: number): BlockRecord[] {
        return this.group(index).filter((r): r is BlockRecord => isObject(r) && r.t === 'block');
    }

    /** Apply `records[i]` to a cursor, keeping its arrival order and its entity count. */
    private applyOne(cur: Cursor, i: number): void {
        const r = this.records[i];
        if (!isObject(r)) {
            return;
        }
        if (r.t === 'create') {
            if (cur.live >= this.maxEntities) {
                throw new ReplayRefusedError('too-heavy');
            }
            applyRecord(cur.board, r);
            cur.live++;
            // A face-down card revealed where it lies is a `remove` and a `create` that come
            // together ([R-03], SPEC §10.3): the viewer can tell which card it was, so the new
            // entity keeps the old one's place.
            const prev = i > 0 ? this.records[i - 1] : undefined;
            const kept = isObject(prev) && prev.t === 'remove' ? this.revealedInPlace : undefined;
            const e = cur.board.entities[String(r.e)];
            cur.arrival[String(r.e)] = kept && kept.zone === e.zone && kept.owner === e.owner && kept.parent === e.parent ? kept.arrival : i;
            this.revealedInPlace = undefined;
            return;
        }
        if (r.t === 'set') {
            const key = String(r.e);
            const before = cur.board.entities[key];
            const was = before ? { zone: before.zone, parent: before.parent, controller: before.controller } : undefined;
            applyRecord(cur.board, r);
            const now = cur.board.entities[key];
            if (was && now && (was.zone !== now.zone || was.parent !== now.parent || was.controller !== now.controller)) {
                cur.arrival[key] = i;
            }
            return;
        }
        if (r.t === 'remove') {
            const key = String(r.e);
            const gone = cur.board.entities[key];
            applyRecord(cur.board, r);
            this.revealedInPlace = gone ? { zone: gone.zone, owner: gone.owner, parent: gone.parent, arrival: cur.arrival[key] ?? i } : undefined;
            delete cur.arrival[key];
            cur.live--;
            return;
        }
        applyRecord(cur.board, r);
    }
}

function copyCursor(c: Cursor): Cursor {
    return { index: c.index, board: cloneBoard(c.board), arrival: { ...c.arrival }, live: c.live };
}
