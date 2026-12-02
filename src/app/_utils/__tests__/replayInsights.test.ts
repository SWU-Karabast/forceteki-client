import { describe, it, expect } from 'vitest';
import { howCounts, keyMoments, madeCounts, recordedChoices, resourceChoices, resourcingReport, roundDigests } from '../replayInsights';
import { StepTimeline } from '../swupgnTimeline';
import { editedVectorText, openCurrent, openReal, openText, openVector, seatName, withoutBlocks } from './files';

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

describe('the way it happened (a block\'s `how`)', () => {
    // hand-loss-x step 8: Player 2's unit (4) attacks Player 1's (6); each deals 5; 6 is defeated.
    const text = editedVectorText('hand-loss-x.full', [
        ['{"t":"block","id":18,"kind":"damage","p":2,"src":4,"targets":[6],"amount":5,"parent":14,"group":1}', '{"t":"block","id":18,"kind":"damage","p":2,"src":4,"targets":[6],"amount":5,"parent":14,"group":1,"how":"combat"}'],
        ['{"t":"block","id":19,"kind":"damage","p":1,"src":6,"targets":[4],"amount":5,"parent":14,"group":1}', '{"t":"block","id":19,"kind":"damage","p":1,"src":6,"targets":[4],"amount":5,"parent":14,"group":1,"how":"combat"}'],
        ['{"t":"block","id":20,"kind":"defeat","p":2,"src":4,"targets":[6],"parent":14}', '{"t":"block","id":20,"kind":"defeat","p":2,"src":4,"targets":[6],"parent":14,"how":"damage"}'],
    ]);
    const o = openText(text);

    it('counts each way by seat and kind, from blocks, in words', () => {
        const rows = howCounts(o.timeline);
        expect(rows).toContainEqual({ seat: 2, kind: 'damage', how: 'combat', text: 'Damage dealt: combat damage', count: 1 });
        expect(rows).toContainEqual({ seat: 1, kind: 'damage', how: 'combat', text: 'Damage dealt: combat damage', count: 1 });
        expect(rows).toContainEqual({ seat: 2, kind: 'defeat', how: 'damage', text: 'Defeats: by damage', count: 1 });
        // The vector's own deck blocks say which end of the deck.
        expect(rows.filter((r) => r.kind === 'deck').map((r) => [r.seat, r.how, r.count])).toEqual(expect.arrayContaining([[1, 'bottom', 1], [1, 'top', 1]]));
    });

    it('is empty for a file with no blocks, and for blocks that carry none', () => {
        expect(howCounts(openCurrent('full').timeline)).toEqual([]);
        expect(howCounts(withoutBlocks(o).timeline)).toEqual([]);
        expect(howCounts(openVector('attachments.full').timeline)).toEqual([]);
    });

    it('counts a kind and a value it does not know as the file writes them', () => {
        const last = o.file.records.length - 1;
        const file = { ...o.file, records: [...o.file.records.slice(0, last), { t: 'block' as const, id: 9001, kind: 'x_orbit', p: 1 as const, how: 'slowly' }, { t: 'block' as const, id: 9002, kind: 'x_orbit', p: 1 as const, how: 'slowly' }, o.file.records[last]] };
        const rows = howCounts(new StepTimeline(file));
        expect(rows).toContainEqual({ seat: 1, kind: 'x_orbit', how: 'slowly', text: 'x_orbit: slowly', count: 2 });
    });

    it('adds a defeat\'s cause to the unit that left play, and nothing where no block says', () => {
        const moments = keyMoments(o.file, o.timeline, seatName);
        const left = moments.filter((m) => m.kind === 'leftPlay' && m.index === 8).map((m) => m.text);
        expect(left).toHaveLength(1);
        expect(left[0]).toMatch(/ → Player 1's discard pile \(by damage\)$/);
        const plain = keyMoments(openVector('hand-loss-x.full').file, openVector('hand-loss-x.full').timeline, seatName).filter((m) => m.kind === 'leftPlay' && m.index === 8).map((m) => m.text);
        expect(plain).toEqual([left[0].replace(' (by damage)', '')]);
    });

    it('adds how a game ended to its result', () => {
        const tiny = openVector('tiny.full');
        const last = tiny.file.records.length - 1;
        const file = { ...tiny.file, records: [...tiny.file.records.slice(0, last), { t: 'set' as const, e: 'g' as const, a: { result: 'p2' } }, { t: 'block' as const, id: 9001, kind: 'gameEnd', p: 2 as const, how: 'concede' }, tiny.file.records[last]] };
        const result = keyMoments(file, new StepTimeline(file), seatName).filter((m) => m.kind === 'result').map((m) => m.text);
        expect(result).toEqual(['The game ends: Player 2 wins (a player conceded)']);
    });
});

describe('keyMoments: leaving play, by the zone registry', () => {
    it('reads units leaving the arenas of the current writer\'s game', () => {
        const o = openCurrent('full');
        const moments = keyMoments(o.file, o.timeline, seatName);
        expect(moments.filter((m) => m.kind === 'result').map((m) => m.text)).toEqual(['The game ends: Player 2 wins']);
        expect(moments.filter((m) => m.kind === 'leftPlay').length).toBeGreaterThan(3);
        for (const m of moments.filter((x) => x.kind === 'leftPlay')) expect(m.text).toMatch(/(ground|space) arena → .* discard pile$/);
    });
});

describe('madeCounts: tokens created and counters taken, from blocks', () => {
    it('counts the tokens each seat\'s token blocks say it created', () => {
        // tiny: Player 2's Bodhi Rook play gives a Shield. attachments: Player 1 gets an Experience token.
        expect(madeCounts(openVector('tiny.full').timeline)).toEqual([{ seat: 2, kind: 'token', text: 'Tokens created', count: 1 }]);
        expect(madeCounts(openVector('attachments.full').timeline)).toContainEqual({ seat: 1, kind: 'token', text: 'Tokens created', count: 1 });
        // Every view holds the block: a token is created in front of both seats.
        for (const view of ['p1', 'p2', 'public']) expect(madeCounts(openVector(`tiny.${view}`).timeline), view).toEqual([{ seat: 2, kind: 'token', text: 'Tokens created', count: 1 }]);
    });

    it('takes a token block\'s amount, and counts each plan and blast block once', () => {
        const o = openVector('tiny.full');
        const last = o.file.records.length - 1;
        const file = { ...o.file, records: [...o.file.records.slice(0, last),
            { t: 'block' as const, id: 9001, kind: 'token', p: 1 as const, amount: 3 },
            { t: 'block' as const, id: 9002, kind: 'plan', p: 1 as const },
            { t: 'block' as const, id: 9003, kind: 'blast', p: 2 as const },
            { t: 'block' as const, id: 9004, kind: 'blast', p: 2 as const },
            o.file.records[last]] };
        expect(madeCounts(new StepTimeline(file))).toEqual([
            { seat: 1, kind: 'plan', text: 'The plan counter taken', count: 1 },
            { seat: 1, kind: 'token', text: 'Tokens created', count: 3 },
            { seat: 2, kind: 'blast', text: 'The blast counter taken', count: 2 },
            { seat: 2, kind: 'token', text: 'Tokens created', count: 1 },
        ]);
    });

    it('is empty for a file with no blocks, whatever tokens its boards hold', () => {
        const real = openCurrent('full');
        expect(Object.values(real.timeline.at(78).board.entities).some((e) => e.a.kind === 'token')).toBe(true);
        expect(madeCounts(real.timeline)).toEqual([]);
        expect(madeCounts(withoutBlocks(openVector('tiny.full')).timeline)).toEqual([]);
    });
});
