import { describe, it, expect } from 'vitest';
import { seatDeck } from '../swupgnDeck';
import { openReal, openVector, withoutBlocks, type Opened } from './files';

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
