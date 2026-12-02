import { describe, it, expect } from 'vitest';
import { ERROR_CODES, boardAt, parse } from '@swupgn/format';
import { openReplay } from '../swupgnOpen';
import { ReplayRefusedError } from '../replayRefusal';
import { StepTimeline } from '../swupgnTimeline';
import { manifest, positiveFiles, vectorText } from './vectors';

// SWU-PGN SPEC §19, as it applies to a viewer:
//  - Applier: for every positive file and every step k, the board at step k equals line k of
//    its boards.jsonl as JSON values (key order not significant, array order significant, an
//    absent field not equal to null). The board compared is the VIEWER'S OWN: the one
//    StepTimeline hands the board adapter, by whatever route it reached the step.
//  - Every negative file is refused, with the code and line the manifest names.

/** Line k of `<file>.boards.jsonl`: the board at step k. */
const expectedBoards = (file: string): unknown[] =>
    vectorText(`${file}.boards.jsonl`).split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l) as unknown);

/** A value as the JSON it would be written as, so `toStrictEqual` compares JSON values. */
const asJson = (v: unknown): unknown => JSON.parse(JSON.stringify(v));

/** 0..n-1 in a fixed scrambled order: seeks that go back, forward and across checkpoints. */
function scrambled(n: number): number[] {
    const out = Array.from({ length: n }, (_, i) => i);
    let x = 2463534242;
    for (let i = n - 1; i > 0; i--) {
        x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
        const j = x % (i + 1);
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

describe('SWU-PGN conformance: the suite itself', () => {
    it('is the one this viewer was ported against', () => {
        expect(manifest.vectors.map((v) => v.name)).toEqual(['tiny', 'attachments', 'effects-and-uses', 'known-in-hand', 'hand-loss-x', 'hand-loss-u', 'zone-order', 'real-game']);
        expect(positiveFiles).toHaveLength(32);
        expect(manifest.negative).toHaveLength(28);
    });

    it('covers the order of the cards: the zone-order vector in all four profiles, and bad-pos', () => {
        expect(positiveFiles).toEqual(expect.arrayContaining(['zone-order.full', 'zone-order.p1', 'zone-order.p2', 'zone-order.public']));
        expect(manifest.negative).toContainEqual({ file: 'negative/bad-pos.swupgn', code: 'bad-pos', line: 34 });
        // The expected boards hold the places, so the board comparison below compares them too.
        for (const profile of ['full', 'p1', 'p2', 'public']) {
            const boards = expectedBoards(`zone-order.${profile}`) as { entities: Record<string, { zone?: string; a: { pos?: number } }> }[];
            expect(boards.every((b) => Object.values(b.entities).some((e) => typeof e.a.pos === 'number'))).toBe(true);
        }
    });
});

describe('SWU-PGN conformance: the viewer\'s board at every step', () => {
    for (const file of positiveFiles) {
        describe(file, () => {
            const text = vectorText(`${file}.swupgn`);
            const expected = expectedBoards(file);

            it('opens with no issue at all', async () => {
                const opened = await openReplay(text);
                expect(opened.warnings).toEqual([]);
                expect(opened.timeline.trailingRecords).toBe(0);
            });

            it('has one frame per step, and each frame\'s board equals boards.jsonl', async () => {
                const { timeline } = await openReplay(text);
                expect(timeline.length).toBe(expected.length);
                for (let k = 0; k < timeline.length; k++) {
                    expect(timeline.steps[k].seq, `step ${k} seq`).toBe(k);
                    expect(timeline.indexOfSeq(k)).toBe(k);
                    expect(asJson(timeline.at(k).board), `${file} step ${k}`).toStrictEqual(expected[k]);
                }
            });

            it('gives the same boards when sought in any order, across checkpoints', () => {
                const parsed = parse(text);
                for (const checkpointEvery of [1, 4, 32]) {
                    const timeline = new StepTimeline(parsed, { checkpointEvery });
                    for (const k of scrambled(timeline.length)) {
                        expect(asJson(timeline.at(k).board), `${file} step ${k}, a checkpoint every ${checkpointEvery}`).toStrictEqual(expected[k]);
                    }
                    // And again: the second pass reads the memo and a cursor left mid-file.
                    for (const k of scrambled(timeline.length).reverse()) {
                        expect(asJson(timeline.at(k).board)).toStrictEqual(expected[k]);
                    }
                }
            });

            it('agrees with the SDK\'s own boardAt at every step', () => {
                const parsed = parse(text);
                const timeline = new StepTimeline(parsed);
                for (let k = 0; k < timeline.length; k++) {
                    expect(asJson(timeline.at(k).board)).toStrictEqual(asJson(boardAt(parsed, k)));
                }
            });

            it('does not let a caller\'s later lookup change a board it already holds', () => {
                const timeline = new StepTimeline(parse(text), { checkpointEvery: 4 });
                const first = timeline.at(0);
                const before = JSON.stringify(first.board);
                timeline.at(timeline.length - 1);
                timeline.at(1);
                expect(JSON.stringify(first.board)).toBe(before);
            });
        });
    }
});

describe('SWU-PGN conformance: every negative vector is refused', () => {
    const severityOf = new Map(ERROR_CODES.map((c) => [c.code, c.severity]));

    for (const neg of manifest.negative) {
        it(`${neg.file}: ${neg.code} on line ${neg.line}`, async () => {
            const err = await openReplay(vectorText(neg.file)).then(() => null, (e: unknown) => e);
            expect(err, 'the viewer opened a negative vector').toBeInstanceOf(ReplayRefusedError);
            const refusal = err as ReplayRefusedError;
            if (severityOf.get(neg.code) === 'fatal') {
                // The parser's own rejection: nothing in the file is read.
                // The suite's unsupported-major file names major 1, which the viewer also calls a legacy pilot file.
                expect(refusal.reason).toBe(neg.code === 'unsupported-major' ? 'legacy' : 'malformed');
                expect({ code: refusal.code, line: refusal.line }).toEqual({ code: neg.code, line: neg.line });
            } else {
                // It parses; the validator reports the code at its line, and the viewer refuses.
                expect(severityOf.get(neg.code)).toBe('error');
                expect(refusal.reason).toBe('invalid');
                expect(refusal.issues).toContainEqual(expect.objectContaining({ code: neg.code, line: neg.line, severity: 'error' }));
                expect(refusal.issues?.some((i) => i.code === refusal.code && i.line === refusal.line && i.severity === 'error')).toBe(true);
            }
            // What the user is told names no free text from the file.
            expect(refusal.message.length).toBeGreaterThan(20);
        });
    }
});
