import { describe, it, expect } from 'vitest';
import { orderLostAt, seatDeck } from '../swupgnDeck';
import { openReal, openVector, withoutBlocks, type Opened } from './files';

const deck = (o: Opened, k: number, seat: 1 | 2) => seatDeck(o.file, o.timeline, k, seat, orderLostAt(o.timeline, seat));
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

describe('seatDeck: the order of the remaining cards', () => {
    it('is the tail of the starting order while only the top was drawn, in a full file with blocks', () => {
        const tiny = openVector('tiny.full');
        // Seat 1: three cards drawn at setup, nothing else touches its deck until the regroup draw.
        // 48 in the starting order, 44 in the deck: the top four are gone, so the fifth is next.
        expect(deck(tiny, 0, 1).next?.slice(0, 3)).toEqual(['SOR#210', 'SOR#211', 'SOR#046']);
        expect(deck(tiny, 3, 1).next?.[0]).toBe('SOR#210');
        expect(deck(tiny, 3, 1).next).toHaveLength(44);
    });

    it('stops being known when the deck is searched, or a card goes into it', () => {
        const tiny = openVector('tiny.full');
        // Step 4 has a look. A look names who looked, not which deck, so both orders end there.
        expect(orderLostAt(tiny.timeline, 2)).toBe(4);
        expect(orderLostAt(tiny.timeline, 1)).toBe(4);
        expect(deck(tiny, 3, 2).next).toBeDefined();
        expect(deck(tiny, 4, 2)).toMatchObject({ orderUnknown: 'changed' });
        expect(deck(tiny, 4, 2).next).toBeUndefined();
        expect(deck(tiny, 10, 1).next).toBeUndefined();
    });

    it('is never known in a file with no blocks: no board shows a shuffle', () => {
        const bare = withoutBlocks(openVector('tiny.full'));
        expect(deck(bare, 3, 1)).toMatchObject({ orderUnknown: 'no-blocks' });
        expect(deck(bare, 3, 1).next).toBeUndefined();
        // The real game's full file has both complete lists; whether it gives an order or not, none is shown.
        expect(deck(openReal('full'), 10, 1).next).toBeUndefined();
    });

    it('is never known outside a full file', () => {
        expect(deck(openVector('tiny.p2'), 3, 2)).toMatchObject({ complete: true, orderUnknown: 'not-full' });
    });
});
