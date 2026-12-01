import { describe, it, expect } from 'vitest';
import { parse, type SwuPgnFile, type SwuRecord } from '@swupgn/format';
import { ReplayRefusedError } from '../replayRefusal';
import { CHECKPOINT_BUDGET, StepTimeline } from '../swupgnTimeline';
import { vectorText } from './vectors';

const file = (name: string): SwuPgnFile => parse(vectorText(`${name}.swupgn`));
const withRecords = (base: SwuPgnFile, records: SwuRecord[]): SwuPgnFile => ({ ...base, records });

describe('StepTimeline', () => {
    it('splits the records into one step group per step, the step record last', () => {
        const f = file('tiny.full');
        const t = new StepTimeline(f);
        expect(t.length).toBe(11);
        expect(t.steps[0].first).toBe(0);
        for (let k = 0; k < t.length; k++) {
            const group = t.group(k);
            expect(group[group.length - 1]).toEqual({ t: 'step', seq: k });
            expect(group.filter((r) => r.t === 'step')).toHaveLength(1);
            if (k > 0) expect(t.steps[k].first).toBe(t.steps[k - 1].last + 1);
        }
        expect(t.steps[t.length - 1].last).toBe(f.records.length - 1);
    });

    it('lists each step group\'s blocks in file order', () => {
        const t = new StepTimeline(file('tiny.full'));
        expect(t.hasBlocks).toBe(true);
        expect(t.blocksOf(0).map((b) => b.kind)).toEqual(['shuffle', 'shuffle', 'draw', 'draw']);
        expect(t.blocksOf(4).map((b) => b.kind)).toEqual(['play', 'trigger', 'look', 'discard']);
        expect(t.blocksOf(99)).toEqual([]);
    });

    it('says a file has no blocks when its writer wrote none, and still has every board', () => {
        const f = file('tiny.full');
        const boardsOnly = withRecords(f, f.records.filter((r) => r.t !== 'block'));
        const t = new StepTimeline(boardsOnly);
        expect(t.hasBlocks).toBe(false);
        expect(t.blocksOf(4)).toEqual([]);
        const full = new StepTimeline(f);
        for (let k = 0; k < t.length; k++) expect(t.at(k).board).toEqual(full.at(k).board);
    });

    it('keeps the step\'s ms when the writer recorded one', () => {
        const t = new StepTimeline(file('attachments.full'));
        expect(t.steps.every((s) => typeof s.ms === 'number')).toBe(true);
        expect(new StepTimeline(file('tiny.full')).steps[0].ms).toBeUndefined();
    });

    it('counts the records after the last step, which no board holds', () => {
        const f = file('tiny.full');
        const extra: SwuRecord = { t: 'set', e: 'g', a: { round: 2 } };
        const t = new StepTimeline(withRecords(f, [...f.records, extra]));
        expect(t.trailingRecords).toBe(1);
        expect(t.length).toBe(11);
        expect(t.at(10).board.entities.g.a.round).toBe(1);
    });

    it('refuses an index that is no step', () => {
        const t = new StepTimeline(file('tiny.full'));
        for (const bad of [-1, 11, 1.5, NaN]) expect(() => t.at(bad)).toThrow(RangeError);
    });

    describe('arrival order', () => {
        it('orders a zone by when each entity entered it, in file order', () => {
            const t = new StepTimeline(file('tiny.full'));
            const { board, arrival } = t.at(4);
            // Battlefield Marine (5) entered the ground arena at step 3, Bodhi Rook (8) at step 4.
            expect(board.entities['5'].zone).toBe('ground');
            expect(board.entities['8'].zone).toBe('ground');
            expect(arrival['5']).toBeLessThan(arrival['8']);
            // Rebel Assault (7) was created in hand before either, and moved to the discard pile after both.
            expect(arrival['7']).toBeGreaterThan(arrival['8']);
            expect(Object.keys(arrival).sort()).toEqual(Object.keys(board.entities).filter((k) => !['g', 'p1', 'p2'].includes(k)).sort());
        });

        it('drops a removed entity and is the same by any route to a step', () => {
            const f = file('tiny.full');
            const a = new StepTimeline(f, { checkpointEvery: 3 });
            const b = new StepTimeline(f);
            expect(a.at(10).arrival).toEqual(b.at(10).arrival);
            a.at(2);
            expect(a.at(7).arrival).toEqual(b.at(7).arrival);
            expect(b.at(7).arrival['8']).toBeUndefined(); // Bodhi Rook went back into the deck
        });

        it('lets a face-down card revealed where it lies keep its place ([R-03])', () => {
            const f = file('tiny.full');
            const head = f.records.slice(0, 4);
            const t = new StepTimeline(withRecords(f, [
                ...head,
                { t: 'create', e: 20, zone: 'resource', owner: 1, to: [1], a: { exhausted: false } },
                { t: 'create', e: 21, zone: 'resource', owner: 1, to: [1], a: { exhausted: false } },
                { t: 'step', seq: 0 },
                { t: 'remove', e: 20 },
                { t: 'create', e: 22, zone: 'resource', owner: 1, card: 'SOR#095', to: [1, 2], a: { exhausted: false } },
                { t: 'step', seq: 1 },
            ]));
            const before = t.at(0).arrival;
            const after = t.at(1).arrival;
            expect(after['22']).toBe(before['20']);
            expect(after['22']).toBeLessThan(after['21']);
            expect(after['20']).toBeUndefined();
        });
    });

    describe('size caps', () => {
        const many = (n: number): SwuRecord[] => Array.from({ length: n }, (_, i): SwuRecord => ({ t: 'create', e: i + 1, zone: 'ground', owner: 1, card: 'SOR#095' }));

        it('refuses a board with more entities than the cap, as too heavy', () => {
            const f = file('tiny.full');
            const build = (n: number) => new StepTimeline(withRecords(f, [...many(n), { t: 'step', seq: 0 }]), { maxEntities: 10 });
            expect(build(10).length).toBe(1);
            expect(() => build(11)).toThrow(ReplayRefusedError);
            try { build(11); } catch (e) { expect((e as ReplayRefusedError).reason).toBe('too-heavy'); }
        });

        it('counts a removed entity out again', () => {
            const f = file('tiny.full');
            const records: SwuRecord[] = [];
            for (let i = 1; i <= 50; i++) records.push({ t: 'create', e: i, zone: 'ground', owner: 1, card: 'SOR#095' }, { t: 'remove', e: i });
            expect(new StepTimeline(withRecords(f, [...records, { t: 'step', seq: 0 }]), { maxEntities: 2 }).length).toBe(1);
        });

        it('refuses a file whose checkpoints would hold more entities than the budget', () => {
            const f = file('tiny.full');
            const wide = many(1000);
            const steps = (n: number): SwuRecord[] => Array.from({ length: n }, (_, seq): SwuRecord => ({ t: 'step', seq }));
            const perCheckpoint = 1000;
            const fits = Math.floor(CHECKPOINT_BUDGET / perCheckpoint);
            expect(new StepTimeline(withRecords(f, [...wide, ...steps(fits)]), { checkpointEvery: 1 }).length).toBe(fits);
            expect(() => new StepTimeline(withRecords(f, [...wide, ...steps(fits + 1)]), { checkpointEvery: 1 })).toThrow(ReplayRefusedError);
        });
    });
});
