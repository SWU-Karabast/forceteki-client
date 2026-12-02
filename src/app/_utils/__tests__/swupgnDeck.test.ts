import { describe, it, expect } from 'vitest';
import type { SwuPgnFile, SwuRecord } from '@swupgn/format';
import { deckKnowledge, seatDeck } from '../swupgnDeck';
import { StepTimeline } from '../swupgnTimeline';
import { openCurrent, openReal, openVector, withoutBlocks, type Opened } from './files';

const deck = (o: Opened, k: number, seat: 1 | 2) => seatDeck(o.file, o.timeline, k, seat);
const total = (rows: { count: number }[] | undefined) => (rows ?? []).reduce((n, r) => n + r.count, 0);

describe('seatDeck: a complete deck list', () => {
    it('is the list minus the seat\'s cards on the board, and agrees with deckCount for a file that names each card by one id', () => {
        const real = openReal('full');
        for (let k = 0; k < real.timeline.length; k++) {
            for (const seat of [1, 2] as const) {
                const d = deck(real, k, seat);
                expect(d.complete).toBe(true);
                // The real game's writer names five reprinted cards by one printing in DECKS and another on
                // the board (see the test below). Every other card comes off the list exactly: what is left
                // over is exactly the seat's on-board cards whose id the list does not hold.
                const listed = new Set(real.file.decks.find((x) => x.p === seat)!.main.map((e) => e[0]));
                const unlisted = Object.values(real.timeline.at(k).board.entities)
                    .filter((e) => e.owner === seat && typeof e.card === 'string' && !e.card.startsWith('TOKEN:') && e.a.kind !== 'leader' && e.a.kind !== 'base' && e.zone !== 'deck' && !listed.has(e.card)).length;
                expect(d.drift, `step ${k} seat ${seat}`).toBe(unlisted);
                expect(total(d.remaining)).toBe((d.deckCount ?? 0) + unlisted);
            }
        }
    });

    // What the live writer does at forceteki 58e176d06, and what the Deck tab then says. [W-17]: a writer
    // MUST name a card by one id throughout one file. real-game.full.swupgn line 25 lists SOR#061 x3 in
    // seat 1's deck; line 86 (step 1) creates entity 10 in seat 1's hand as LOF#058, the same card's later
    // printing. The viewer does not join them by name: it reports the difference.
    it('reports a drift, and joins nothing by name, when a file names one card by two ids', () => {
        const real = openReal('full');
        const d = deck(real, 1, 1);
        expect(real.timeline.at(1).board.entities['10']).toMatchObject({ zone: 'hand', owner: 1, card: 'LOF#058' });
        expect(d.remaining?.find((r) => r.cardId === 'SOR#061')).toEqual({ cardId: 'SOR#061', count: 3 });
        expect(d.remaining?.some((r) => r.cardId === 'LOF#058')).toBe(false);
        expect(d.drift).toBe(1);
    });

    it('still counts a deck card that is only being looked at', () => {
        // tiny step 6: seat 2 searches three deck cards; they are entities in zone `deck` only inside the step.
        const tiny = openVector('tiny.full');
        // (The vectors' games are illustrative: their counts are not a full deck's, so only the difference is read.)
        const before = total(deck(tiny, 5, 2).remaining);
        expect(deck(tiny, 5, 2).deckCount).toBe(45);
        expect(deck(tiny, 6, 2).deckCount).toBe(44);
        expect(total(deck(tiny, 6, 2).remaining)).toBe(before - 1);
    });

    it('counts a card that went back into the deck again', () => {
        // tiny step 7: Bodhi Rook goes on top of seat 2's deck.
        const tiny = openVector('tiny.full');
        const bodhi = (k: number) => deck(tiny, k, 2).remaining?.find((r) => r.cardId === 'SOR#201')?.count;
        expect(bodhi(6)).toBe(2);
        expect(bodhi(7)).toBe(3);
        expect(bodhi(9)).toBe(2); // drawn again, as a new entity
    });

    it('lists the sideboard a complete line gives', () => {
        expect(deck(openVector('tiny.full'), 0, 1).sideboard).toEqual([{ cardId: 'SOR#108', count: 1 }]);
    });
});

describe('seatDeck: a partial deck list', () => {
    it('shows what the file revealed of the other seat\'s deck, and counts nothing', () => {
        const p2 = openVector('tiny.p2');
        const theirs = deck(p2, 10, 1);
        expect(theirs).toMatchObject({ complete: false, deckCount: 42, seen: ['SOR#095', 'HMW#218', 'SOR#103'], orderUnknown: 'not-full' });
        expect(theirs.remaining).toBeUndefined();
        expect(theirs.next).toBeUndefined();
        expect(deck(p2, 10, 2)).toMatchObject({ complete: true });
    });

    it('is partial for both seats of a public file', () => {
        const pub = openReal('public');
        expect(deck(pub, 50, 1).complete).toBe(false);
        expect(deck(pub, 50, 2).complete).toBe(false);
    });
});

describe('seatDeck: what is left in a deck (SPEC §7.3)', () => {
    const spread = (ids: string[] | undefined) => [...(ids ?? [])].sort();
    const listed = (rows: { cardId: string; count: number }[] | undefined) => (rows ?? []).flatMap((r) => Array.from({ length: r.count }, () => r.cardId)).sort();

    it('is the complete list less the seat\'s cards outside its deck, and agrees with deckCount at every step of a full file', () => {
        const zo = openVector('zone-order.full');
        for (let k = 0; k < zo.timeline.length; k++) {
            for (const seat of [1, 2] as const) {
                const d = deck(zo, k, seat);
                expect(d.drift, `step ${k} seat ${seat}`).toBe(0);
                expect(total(d.remaining)).toBe(d.deckCount);
                // The file also records the deck itself (`deckOrder`): the same cards, by another route.
                expect(listed(d.remaining), `step ${k} seat ${seat}`).toEqual(spread(d.next));
            }
        }
    });

    it('works in a seat\'s own file, and not for the other seat\'s deck in it', () => {
        const p1 = openVector('zone-order.p1');
        const full = openVector('zone-order.full');
        for (let k = 0; k < p1.timeline.length; k++) {
            const mine = deck(p1, k, 1);
            expect(mine).toMatchObject({ complete: true, drift: 0 });
            expect(listed(mine.remaining)).toEqual(listed(deck(full, k, 1).remaining));
            expect(deck(p1, k, 2).remaining).toBeUndefined();
        }
    });

    it('leaves the leaders and the base out, whatever their card ids', () => {
        const zo = openVector('zone-order.full');
        // A deck list that (wrongly) also lists the leader and the base: neither entity is taken off it.
        const decks = zo.file.decks.map((d) => (d.p === 1 ? { ...d, main: [...d.main, ['SOR#005', 1], ['SOR#026', 1]] as typeof d.main } : d));
        const d = seatDeck({ ...zo.file, decks }, zo.timeline, 0, 1);
        expect(d.remaining).toEqual(expect.arrayContaining([{ cardId: 'SOR#005', count: 1 }, { cardId: 'SOR#026', count: 1 }]));
    });
});

describe('seatDeck: the order of a deck (deckOrder, [W-69])', () => {
    it('is the seat\'s deckOrder on the board at that step, top card first', () => {
        const zo = openVector('zone-order.full');
        expect(deck(zo, 0, 1).next).toEqual(['SOR#205', 'SOR#095', 'SOR#046', 'SOR#060', 'SOR#205', 'SOR#095', 'SOR#046', 'SOR#060']);
        expect(deck(zo, 0, 1).orderUnknown).toBeUndefined();
        // Step 10: the regroup draw took the top two.
        expect(deck(zo, 9, 1).next).toHaveLength(8);
        expect(deck(zo, 10, 1).next).toEqual(['SOR#046', 'SOR#060', 'SOR#205', 'SOR#095', 'SOR#046', 'SOR#060']);
        expect(deck(zo, 10, 2).next?.[0]).toBe('SOR#202');
        // What seat 1 draws at step 10 is what the order said at step 9.
        const drawn = Object.values(zo.timeline.at(10).board.entities).filter((e) => e.owner === 1 && e.zone === 'hand').map((e) => e.card);
        expect(drawn.sort()).toEqual(deck(zo, 9, 1).next?.slice(0, 2).sort());
    });

    it('is not recorded by a full file whose writer wrote none, whatever else the file holds', () => {
        // tiny.full gives a starting `order` in DECKS and has blocks. Neither is a deck order at a step.
        const tiny = openVector('tiny.full');
        expect(tiny.file.decks[0].order?.length).toBeGreaterThan(0);
        expect(deck(tiny, 3, 1)).toMatchObject({ complete: true, orderUnknown: 'not-recorded' });
        expect(deck(tiny, 3, 1).next).toBeUndefined();
        expect(deck(withoutBlocks(tiny), 3, 1)).toMatchObject({ orderUnknown: 'not-recorded' });
        // Karabast's writer, in the real game: no deckOrder.
        expect(deck(openReal('full'), 10, 1)).toMatchObject({ orderUnknown: 'not-recorded' });
        expect(deck(openReal('full'), 10, 1).next).toBeUndefined();
    });

    it('is never in a perspective or public file, a seat\'s own deck included', () => {
        for (const profile of ['p1', 'p2', 'public']) {
            const v = openVector(`zone-order.${profile}`);
            for (const seat of [1, 2] as const) {
                expect(deck(v, 0, seat).next).toBeUndefined();
                expect(deck(v, 0, seat).orderUnknown).toBe('not-full');
            }
        }
    });
});

describe('seatDeck: a real file of the current writer', () => {
    it('holds each deck\'s order in the full file at every step, as long as deckCount says ([W-69])', () => {
        const o = openCurrent('full');
        for (let k = 0; k < o.timeline.length; k++) {
            for (const seat of [1, 2] as const) {
                const d = deck(o, k, seat);
                expect(d.next, `step ${k} seat ${seat}`).toHaveLength(d.deckCount as number);
                expect(d.orderUnknown).toBeUndefined();
                expect(d.knownTop).toBeUndefined();
            }
        }
    });

    it('holds no order in a seat\'s file or the public one, and that writer\'s files know nothing of a deck\'s ends (no blocks)', () => {
        for (const view of ['p1', 'p2', 'public'] as const) {
            const o = openCurrent(view);
            const d = deck(o, 100, 1);
            expect(d.next).toBeUndefined();
            expect(d).toMatchObject({ orderUnknown: 'not-full' });
            expect(d.knownTop).toBeUndefined();
            expect(d.knownBottom).toBeUndefined();
        }
    });
});

describe('deckKnowledge: what the blocks say is on top of a deck and at its bottom (SPEC §22.4, §23)', () => {
    // tiny: at step 6 Player 2 searches the top three, draws one and puts two at the bottom,
    // unseen by Player 1. At step 7 Bodhi Rook goes on top of Player 2's deck in front of both
    // seats. At step 9 Player 2 draws two in the regroup phase.
    const ends = (name: string, k: number, seat: 1 | 2) => deckKnowledge(openVector(name).timeline)[k][seat];
    const BODHI = 'SOR#201';

    it('knows, in the searching seat\'s own file, the cards it put at the bottom, in order', () => {
        expect(ends('tiny.p2', 5, 2)).toEqual({ top: [], bottom: [] });
        expect(ends('tiny.p2', 6, 2)).toEqual({ top: [], bottom: ['SOR#200', 'SOR#202'] });
        expect(deck(openVector('tiny.p2'), 6, 2)).toMatchObject({ knownBottom: ['SOR#200', 'SOR#202'], orderUnknown: 'not-full' });
        expect(deck(openVector('tiny.p2'), 6, 2).knownTop).toBeUndefined();
    });

    it('does not know them in the other seat\'s file or the public one, which never saw those cards', () => {
        for (const name of ['tiny.p1', 'tiny.public']) expect(ends(name, 6, 2)).toEqual({ top: [], bottom: [] });
    });

    it('knows in every file a card put on top of a deck in front of both seats', () => {
        for (const name of ['tiny.full', 'tiny.p1', 'tiny.p2', 'tiny.public']) {
            expect(ends(name, 7, 2).top, name).toEqual([BODHI]);
            expect(ends(name, 8, 2).top, name).toEqual([BODHI]);
            expect(deck(openVector(name), 7, 2).knownTop, name).toEqual([BODHI]);
        }
        // Nothing of the kind is known of Player 1's deck.
        expect(ends('tiny.full', 7, 1)).toEqual({ top: [], bottom: [] });
    });

    it('takes a drawn card off the top, whether or not the file names the cards drawn', () => {
        // Player 2's own file names the two cards drawn; Player 1's holds only that two were drawn.
        for (const name of ['tiny.full', 'tiny.p1', 'tiny.p2', 'tiny.public']) expect(ends(name, 9, 2).top, name).toEqual([]);
        // The bottom is untouched by a draw.
        expect(ends('tiny.p2', 9, 2).bottom).toEqual(['SOR#200', 'SOR#202']);
        expect(ends('tiny.p2', openVector('tiny.p2').timeline.length - 1, 2).bottom).toEqual(['SOR#200', 'SOR#202']);
    });

    it('agrees with a recorded deck order where a file has both', () => {
        // known-in-hand.p1: one card on top, two at the bottom. The full file of that game has no deckOrder,
        // so the check is on its own DECKS order: what was put on top is drawn next.
        const o = openVector('known-in-hand.p1');
        const k = deckKnowledge(o.timeline);
        const at = k.findIndex((s) => s[1].top.length > 0);
        expect(at).toBeGreaterThan(0);
        const top = k[at][1].top[0];
        const gone = k.findIndex((s, i) => i > at && s[1].top.length === 0);
        const drawn = Object.entries(o.timeline.at(gone).board.entities).filter(([key, e]) => e.owner === 1 && e.zone === 'hand' && !(key in o.timeline.at(gone - 1).board.entities)).map(([, e]) => e.card);
        expect(drawn).toContain(top);
    });

    const withRecords = (o: Opened, change: (records: SwuRecord[]) => SwuRecord[]): Opened => {
        const file: SwuPgnFile = { ...o.file, records: change([...o.file.records]) };
        return { file, timeline: new StepTimeline(file) };
    };
    const stepAt = (o: Opened, k: number): number => o.file.records.findIndex((r) => r.t === 'step' && r.seq === k);

    it('forgets everything known of a deck when that deck is shuffled', () => {
        const o = openVector('tiny.p2');
        const shuffled = withRecords(o, (r) => { r.splice(stepAt(o, 8), 0, { t: 'block', id: 9001, kind: 'shuffle', p: 2, amount: 0 } as SwuRecord); return r; });
        const k = deckKnowledge(shuffled.timeline);
        expect(k[7][2]).toEqual({ top: [BODHI], bottom: ['SOR#200', 'SOR#202'] });
        expect(k[8][2]).toEqual({ top: [], bottom: [] });
        // The other seat shuffling its own deck changes nothing here.
        const other = withRecords(o, (r) => { r.splice(stepAt(o, 8), 0, { t: 'block', id: 9001, kind: 'shuffle', p: 1, amount: 0 } as SwuRecord); return r; });
        expect(deckKnowledge(other.timeline)[8][2].top).toEqual([BODHI]);
    });

    it('forgets when a later search or look may have lifted the cards, and says no more than it is sure of', () => {
        const o = openVector('tiny.p1');
        // A search by Player 2 that this file shows nothing of: three cards looked at, none named.
        const searched = withRecords(o, (r) => { r.splice(stepAt(o, 8), 0, { t: 'block', id: 9001, kind: 'search', p: 2, amount: 3 } as SwuRecord); return r; });
        expect(deckKnowledge(searched.timeline)[8][2]).toEqual({ top: [], bottom: [] });
    });

    it('forgets when the deck\'s count moves by more than the blocks account for', () => {
        const o = openVector('tiny.p1');
        // One card leaves Player 2's deck at step 8 with no draw, deck or shuffle block to say how.
        const milled = withRecords(o, (r) => { r.splice(stepAt(o, 8), 0, { t: 'set', e: 'p2', a: { deckCount: 44 } } as SwuRecord); return r; });
        expect(deckKnowledge(o.timeline)[8][2].top).toEqual([BODHI]);
        expect(deckKnowledge(milled.timeline)[8][2]).toEqual({ top: [], bottom: [] });
    });

    it('forgets the top when cards the file does not name are put on it', () => {
        const o = openVector('tiny.p1');
        const covered = withRecords(o, (r) => {
            r.splice(stepAt(o, 8), 0, { t: 'block', id: 9001, kind: 'deck', p: 2, amount: 1, how: 'top' } as SwuRecord, { t: 'set', e: 'p2', a: { deckCount: 46 } } as SwuRecord);
            return r;
        });
        expect(deckKnowledge(covered.timeline)[8][2].top).toEqual([]);
    });

    it('knows nothing in a file with no blocks', () => {
        const bare = withoutBlocks(openVector('tiny.p2'));
        expect(deckKnowledge(bare.timeline)).toEqual([]);
        expect(deck(bare, 7, 2).knownTop).toBeUndefined();
    });
});
