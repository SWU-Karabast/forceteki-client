import { describe, it, expect } from 'vitest';
import { keyMoments, recordedChoices, resourceChoices, resourcingReport, roundDigests } from '../replayInsights';
import { StepTimeline } from '../swupgnTimeline';
import { openReal, openVector, seatName, withoutBlocks } from './files';

describe('resourceChoices', () => {
    it('lists each card a seat put into its resource row, with the hand it was in, from the boards alone', () => {
        const real = openReal('full');
        const choices = resourceChoices(real.timeline);
        // Step 3: both seats' two opening resources, chosen from six-card hands.
        const opening = choices.filter((c) => c.index === 3);
        expect(opening.map((c) => c.seat)).toEqual([1, 1, 2, 2]);
        for (const c of opening) {
            expect(c.handBefore).toHaveLength(6);
            expect(c.handBefore).toContain(c.key);
            expect(real.timeline.at(3).board.entities[c.key].zone).toBe('resource');
        }
        expect(real.timeline.at(3).board.entities[opening[0].key].card).toBe('IC27#171');
        // Twelve rounds: two opening resources and at most one a round after that.
        expect(choices.filter((c) => c.seat === 1).length).toBeGreaterThanOrEqual(8);
    });

    it('lists the hand a card was chosen from in the order the file gives that hand', () => {
        // zone-order step 2: each seat resources the second and fourth card of a four-card hand.
        const zo = openVector('zone-order.full');
        const mine = resourceChoices(zo.timeline).filter((c) => c.index === 2 && c.seat === 1);
        expect(mine.map((c) => c.key)).toEqual(['6', '8']);
        const before = zo.timeline.at(1).board.entities;
        for (const c of mine) expect(c.handBefore.map((k) => before[k].a.pos)).toEqual([0, 1, 2, 3]);
    });

    it('in a perspective file, has the viewer\'s own choices and none of the other seat\'s', () => {
        const p2 = openReal('p2');
        const choices = resourceChoices(p2.timeline);
        expect(choices.length).toBeGreaterThan(0);
        expect(choices.every((c) => c.seat === 2)).toBe(true);
        expect(choices.length).toBe(resourceChoices(openReal('full').timeline).filter((c) => c.seat === 2).length);
        expect(resourceChoices(openReal('public').timeline)).toEqual([]);
    });
});

describe('recordedChoices', () => {
    it('is null for a file with no blocks: not recorded, which is not "none"', () => {
        expect(recordedChoices(openReal('full').file, openReal('full').timeline, seatName)).toBeNull();
        const bare = withoutBlocks(openVector('tiny.full'));
        expect(recordedChoices(bare.file, bare.timeline, seatName)).toBeNull();
    });

    it('words the mulligan, search and choice blocks a file has', () => {
        const tiny = openVector('tiny.full');
        const texts = recordedChoices(tiny.file, tiny.timeline, seatName)!.map((c) => `${c.index}: ${c.text}`);
        expect(texts).toEqual([
            '1: Player 1 keeps their hand',
            '1: Player 2 keeps their hand',
            '6: Player 2 searches (Trust Yourself): sees Spark of Rebellion, Cantina Bouncer, Strafing Gunship; takes Strafing Gunship',
            '7: Player 2 chooses (New Tactics): “Top of the deck”',
        ]);
    });

    it('in a perspective file, says only what that file holds of a choice', () => {
        const p1 = openVector('tiny.p1');
        const texts = recordedChoices(p1.file, p1.timeline, seatName)!.map((c) => c.text);
        // Seat 1 never saw what seat 2 searched. The option seat 2 chose was said to both seats, so
        // the choice block keeps it in every view ([R-09], [W-54]).
        expect(texts).toContain('Player 2 searches (Trust Yourself): looks at 3 cards; takes nothing this file shows');
        expect(texts).toContain('Player 2 chooses (New Tactics): “Top of the deck”');
        expect(texts.join(' ')).not.toMatch(/Spark of Rebellion|Cantina Bouncer|Strafing Gunship/);
    });

    it('shows the chosen option made safe, with the cards chosen when the block names them too', () => {
        const tiny = openVector('tiny.full');
        const records = tiny.file.records.map((r) => (r.t === 'block' && r.kind === 'choice' ? { ...r, text: 'Yes\n<b>\u202e', targets: [r.src as number] } : r));
        const file = { ...tiny.file, records };
        const text = recordedChoices(file, new StepTimeline(file), seatName)!.find((c) => c.kind === 'choice')!.text;
        expect(text).toMatch(/^Player 2 chooses \(New Tactics\): “Yes <b>.*”, New Tactics$/);
        expect(text).not.toMatch(/[\n\u202e]/);
    });
});

describe('keyMoments', () => {
    it('reads big hits, units leaving play, deploys, the initiative and the result off a real game\'s boards', () => {
        const real = openReal('full');
        const moments = keyMoments(real.file, real.timeline, seatName);
        const of = (kind: string) => moments.filter((m) => m.kind === kind);
        expect(of('result').map((m) => m.text)).toEqual(['The game ends: Player 1 wins']);
        expect(of('result')[0].index).toBe(real.timeline.length - 1);
        // Only where two boards show it: taken on one, not on the one before.
        expect(of('initiative').length).toBeGreaterThanOrEqual(6);
        for (const m of of('initiative')) expect(real.timeline.at(m.index).board.entities.g.a.initiativeTaken).toBe(true);
        expect(of('deploy').map((m) => m.text)).toEqual(expect.arrayContaining(['Luke Skywalker, Faithful Friend is deployed', 'Darth Vader, Dark Lord of the Sith is deployed']));
        expect(moments).toContainEqual({ index: 91, round: 8, kind: 'damage', text: 'Player 2\'s base: 5 damage (12 of 30)' });
        expect(moments).toContainEqual({ index: 83, round: 8, kind: 'leftPlay', text: 'Distant Patroller: Player 1\'s space arena → Player 1\'s discard pile' });
        // An upgrade that goes to the discard pile with its host is not a unit leaving play.
        expect(of('leftPlay').some((m) => m.text.startsWith('Smuggling Compartment'))).toBe(false);
        // A 3-damage hit is not a key moment at the default threshold.
        expect(of('damage').every((m) => /: (\d+) damage/.test(m.text) && Number(/: (\d+) damage/.exec(m.text)![1]) >= 4)).toBe(true);
    });
});

describe('resourcingReport', () => {
    it('gives every file the board facts: the row and how much of it was exhausted when the action phase ended', () => {
        const real = openReal('full');
        const report = resourcingReport(real.timeline);
        expect(report.hasCounts).toBe(false);
        expect(report.rounds).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
        const r8 = report.byRound.filter((r) => r.round === 8);
        expect(r8.map((r) => r.seat)).toEqual([1, 2]);
        for (const r of r8) {
            expect(r.pool).toBeGreaterThan(0);
            expect(r.exhausted! + r.unspent!).toBe(r.pool);
            // Counts of things done are not in a file with no blocks.
            expect([r.played, r.paid, r.drawn, r.resourced, r.discarded]).toEqual([null, null, null, null, null]);
        }
        // The row only grows through this game.
        const pools = report.byRound.filter((r) => r.seat === 1).map((r) => r.pool!);
        expect([...pools].sort((a, b) => a - b)).toEqual(pools);
    });

    it('counts what was done from blocks, never from moves into a zone', () => {
        const tiny = openVector('tiny.full');
        const report = resourcingReport(tiny.timeline);
        expect(report.hasCounts).toBe(true);
        const [p1, p2] = [1, 2].map((seat) => report.byRound.find((r) => r.round === 1 && r.seat === seat)!);
        // Round 1: seat 1 plays Battlefield Marine and New Tactics; seat 2 plays Bodhi Rook and Trust Yourself.
        expect(p1.played).toBe(2);
        expect(p2.played).toBe(2);
        // Three cards reach seat 1's discard pile in the game (two played events, one discarded card):
        // only the `discard` block is a discard.
        expect(p1.discarded).toBe(1);
        expect(p2.discarded).toBe(0);
        // Seat 2 draws one from its search and two at regroup.
        expect(p2.drawn).toBe(3);
        // The same game with its blocks taken out has the board facts and no counts at all.
        const bare = resourcingReport(withoutBlocks(tiny).timeline);
        const b1 = bare.byRound.find((r) => r.round === 1 && r.seat === 1)!;
        expect(b1.pool).toBe(p1.pool);
        expect(b1.played).toBeNull();
        expect(b1.discarded).toBeNull();
    });
});

describe('roundDigests', () => {
    it('gives one entry per round with both seats\' rows and the round\'s key moments', () => {
        const real = openReal('full');
        const digests = roundDigests(real.file, real.timeline, seatName);
        expect(digests.map((d) => d.round)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
        const r8 = digests[7];
        expect(real.timeline.steps[r8.index]).toMatchObject({ round: 8, phase: 'action' });
        expect(Object.keys(r8.perSeat)).toEqual(['1', '2']);
        expect(r8.moments.map((m) => m.kind)).toEqual(expect.arrayContaining(['damage', 'leftPlay', 'deploy', 'initiative']));
        expect(digests[11].moments.at(-1)).toMatchObject({ kind: 'result' });
    });
});
