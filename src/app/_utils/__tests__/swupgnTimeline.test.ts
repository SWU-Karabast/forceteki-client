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

    describe('what the records say that a board does not', () => {
        it('says whether the file gives its cards a place at all ([W-68])', () => {
            for (const profile of ['full', 'p1', 'p2', 'public']) expect(new StepTimeline(file(`zone-order.${profile}`)).hasPlaces).toBe(true);
            // The older vectors were written before `pos`, and a writer may write none.
            expect(new StepTimeline(file('tiny.full')).hasPlaces).toBe(false);
        });

        it('pairs a face-down card revealed where it lies with the entity it replaced ([R-03]), by any route to the step', () => {
            const f = file('tiny.full');
            const head = f.records.slice(0, 4);
            const records: SwuRecord[] = [
                ...head,
                { t: 'create', e: 20, zone: 'resource', owner: 1, to: [1], a: { pos: 0, exhausted: false } },
                { t: 'create', e: 21, zone: 'resource', owner: 1, to: [1], a: { pos: 1, exhausted: false } },
                { t: 'step', seq: 0 },
                { t: 'remove', e: 20 },
                { t: 'create', e: 22, zone: 'resource', owner: 1, card: 'SOR#095', to: [1, 2], a: { pos: 0, exhausted: false } },
                { t: 'step', seq: 1 },
                { t: 'create', e: 23, zone: 'ground', owner: 1, card: 'SOR#095', a: { pos: 0 } },
                { t: 'step', seq: 2 },
            ];
            const t = new StepTimeline(withRecords(f, records), { checkpointEvery: 1 });
            expect(t.at(2).revealed).toEqual({});
            expect(t.at(1).revealed).toEqual({ 22: '20' });
            expect(t.at(0).revealed).toEqual({});
            // The new entity has the place the file gives it, which is the old one's.
            expect(t.at(1).board.entities['22'].a.pos).toBe(0);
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
