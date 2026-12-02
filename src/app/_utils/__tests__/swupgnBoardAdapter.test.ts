import { describe, it, expect } from 'vitest';
import { parse, type Entity, type SwuPgnFile, type SwuRecord } from '@swupgn/format';
import { adaptBoard, byPlace, cardFacts, cardWords, isHeldUpgrade, parseSetId, statModifierOf, tokenArtId, type AdaptedCard, type SeatToPlayerId } from '../swupgnBoardAdapter';
import { cardNames, entityName, UNKNOWN_CARD } from '../swupgnNames';
import { StepTimeline } from '../swupgnTimeline';
import { openCurrent } from './files';
import { vectorText } from './vectors';

const IDS: SeatToPlayerId = { 1: 'Player 1', 2: 'Player 2' };
const open = (name: string) => {
    const file = parse(vectorText(`${name}.swupgn`));
    const timeline = new StepTimeline(file);
    return { file, timeline, at: (k: number, opts = {}) => adaptBoard(timeline.at(k), file, IDS, opts) };
};
const P1 = (state: ReturnType<typeof adaptBoard>) => state.players['Player 1'];
const P2 = (state: ReturnType<typeof adaptBoard>) => state.players['Player 2'];
const names = (cards: AdaptedCard[]) => cards.map((c) => c.name);

describe('adaptBoard: a full file (tiny)', () => {
    const t = open('tiny.full');

    it('shows the opening board: bases, undeployed leaders, both hands, the counts', () => {
        const s = t.at(0);
        expect(s.phase).toBe('setup');
        expect(s.initiativeClaimed).toBe(false);
        expect(P1(s).hasInitiative).toBe(true);
        expect(P2(s).hasInitiative).toBe(false);
        expect(P1(s).base).toMatchObject({ type: 'base', zone: 'base', hp: 30, damage: 0, setId: { set: 'SOR', number: 26 }, name: 'Catacombs of Cadera', upgrades: [] });
        expect(P2(s).base).toMatchObject({ hp: 28, setId: { set: 'SOR', number: 29 } });
        expect(P1(s).leaders).toHaveLength(1);
        expect(P1(s).leaders[0]).toMatchObject({ type: 'leader', zone: 'base', exhausted: false, name: 'Luke Skywalker, Faithful Friend', setId: { set: 'SOR', number: 5 } });
        expect(P1(s).leaders[0]).not.toHaveProperty('onStartingSide');
        expect(P1(s).leaders[0]).not.toHaveProperty('epicActionSpent');
        expect(names(P1(s).cardPiles.hand)).toEqual(['Battlefield Marine', 'New Tactics', 'Rebel Assault']);
        expect(names(P2(s).cardPiles.hand)).toEqual(['Bodhi Rook, Imperial Defector', 'Trust Yourself']);
        expect(P1(s).numCardsInDeck).toBe(44);
        expect(P2(s).numCardsInDeck).toBe(45);
        expect(P1(s).forceToken.active).toBe(false);
        expect(P1(s).cardPiles.credits).toEqual([]);
        expect(P1(s).promptState).toEqual({});
    });

    it('marks whose action it is only in the action phase', () => {
        expect(P1(t.at(1)).isActionPhaseActivePlayer).toBe(false);
        expect(P1(t.at(2)).isActionPhaseActivePlayer).toBe(true);
        expect(P2(t.at(2)).isActionPhaseActivePlayer).toBe(false);
        expect(P2(t.at(3)).isActionPhaseActivePlayer).toBe(true);
        const regroup = t.at(9);
        expect(regroup.phase).toBe('regroup');
        expect(P1(regroup).isActionPhaseActivePlayer || P2(regroup).isActionPhaseActivePlayer).toBe(false);
    });

    it('draws a unit with the stats, damage and ready state the file states', () => {
        const s = t.at(3);
        expect(P1(s).cardPiles.groundArena).toHaveLength(1);
        expect(P1(s).cardPiles.groundArena[0]).toMatchObject({ uuid: '5', name: 'Battlefield Marine', type: 'unit', zone: 'groundArena', power: 3, hp: 3, damage: 0, exhausted: true, controllerId: 'Player 1', ownerId: 'Player 1' });
        expect(P1(s).cardPiles.hand).toHaveLength(2);
    });

    it('counts ready resources and keeps each resource\'s own exhausted state', () => {
        expect(P1(t.at(2)).availableResources).toBe(1);
        expect(P1(t.at(2)).cardPiles.resources).toHaveLength(1);
        const paid = P1(t.at(3));
        expect(paid.availableResources).toBe(0);
        expect(paid.cardPiles.resources[0]).toMatchObject({ zone: 'resources', exhausted: true, name: 'Distant Patroller' });
    });

    it('files a token upgrade under its host as the board\'s badge card', () => {
        const s = t.at(6);
        const ground = P2(s).cardPiles.groundArena as AdaptedCard[];
        const shield = ground.find((c) => c.parentCardId === '8');
        expect(shield).toMatchObject({ type: 'token', name: 'Shield', id: '8752877738', zone: 'groundArena' });
        expect(shield).not.toHaveProperty('setId');
    });

    it('puts a played event in its owner\'s discard pile', () => {
        expect(names(P1(t.at(4)).cardPiles.discard)).toEqual(['Rebel Assault']);
        // This vector records no `pos`, so the pile is in a fixed order that is not the game's:
        // Rebel Assault was discarded first, and nothing in the file says so.
        expect(names(P1(t.at(7)).cardPiles.discard).sort()).toEqual(['New Tactics', 'Rebel Assault']);
        expect(names(P1(t.at(7)).cardPiles.discard)).toEqual(names(P1(t.at(8)).cardPiles.discard));
        expect(names(P2(t.at(7)).cardPiles.discard)).toEqual(['Trust Yourself']);
    });

    it('leaves a deck card that is only being looked at off every pile', () => {
        // Step 6: three deck cards are searched; one is drawn, two are removed again before the step.
        const s = t.at(6);
        const everywhere = Object.values(P2(s).cardPiles).flat() as AdaptedCard[];
        expect(everywhere.some((c) => c.zone === 'deck')).toBe(false);
        expect(names(P2(s).cardPiles.hand)).toEqual(['Strafing Gunship']);
    });
});

describe('adaptBoard: a perspective file (tiny, seat 2)', () => {
    const t = open('tiny.p2');

    it('draws the other seat\'s hand as its count, face down, and the viewer\'s own face up', () => {
        const s = t.at(0);
        const theirs = P1(s).cardPiles.hand as AdaptedCard[];
        expect(theirs).toHaveLength(3);
        for (const c of theirs) {
            expect(c).not.toHaveProperty('setId');
            expect(c).not.toHaveProperty('id');
            expect(c).not.toHaveProperty('name');
        }
        expect(new Set(theirs.map((c) => c.uuid)).size).toBe(3);
        expect(names(P2(s).cardPiles.hand)).toEqual(['Bodhi Rook, Imperial Defector', 'Trust Yourself']);
    });

    it('shows a card the viewer was shown in that hand, among the face-down rest', () => {
        // Step 4: Bodhi Rook looked at P1's hand; New Tactics stayed in it, known to seat 2.
        const hand = P1(t.at(4)).cardPiles.hand as AdaptedCard[];
        expect(hand).toHaveLength(1);
        expect(hand[0]).toMatchObject({ name: 'New Tactics', setId: { set: 'HMW', number: 218 } });
        // Step 9: P1 drew two cards the viewer never saw.
        const later = P1(t.at(9)).cardPiles.hand as AdaptedCard[];
        expect(later).toHaveLength(2);
        expect(later.every((c) => c.setId === undefined)).toBe(true);
    });

    it('draws the other seat\'s resources face down, with their ready state', () => {
        const row = P1(t.at(3)).cardPiles.resources as AdaptedCard[];
        expect(row).toHaveLength(1);
        expect(row[0].setId).toBeUndefined();
        expect(row[0].name).toBeUndefined();
        expect(row[0].exhausted).toBe(true);
        expect(P1(t.at(3)).availableResources).toBe(0);
        expect(P2(t.at(3)).cardPiles.resources[0]).toMatchObject({ name: 'Guardian of the Whills', exhausted: false });
    });
});

describe('adaptBoard: attachments, control, capture and a pilot leader', () => {
    const t = open('attachments.full');
    const ground = (state: ReturnType<typeof adaptBoard>, seat: 1 | 2) => (seat === 1 ? P1(state) : P2(state)).cardPiles.groundArena as AdaptedCard[];

    it('files an upgrade under its host, and shows the host\'s current stats', () => {
        const g = ground(t.at(5), 1);
        expect(g.find((c) => c.uuid === '5')).toMatchObject({ power: 5, hp: 5 });
        expect(g.find((c) => c.uuid === '6')).toMatchObject({ parentCardId: '5', type: 'upgrade', name: 'Academy Training', zone: 'groundArena' });
    });

    it('draws a stolen upgrade on its new host, controlled by one seat and owned by the other', () => {
        const s = t.at(8);
        expect(ground(s, 1).some((c) => c.uuid === '6')).toBe(false);
        expect(ground(s, 2).find((c) => c.uuid === '6')).toMatchObject({ parentCardId: '13', controllerId: 'Player 2', ownerId: 'Player 1' });
    });

    it('draws a Fortify upgrade on the base', () => {
        const base = P1(t.at(11)).base;
        expect(base.upgrades).toHaveLength(1);
        expect(base.upgrades[0]).toMatchObject({ name: 'Alliance Shield Generator', parentCardId: base.uuid, zone: 'base' });
    });

    it('files a captive under its captor, on the captor\'s side, still its owner\'s card', () => {
        const s = t.at(12);
        expect(ground(s, 1).some((c) => c.uuid === '5')).toBe(false);
        expect(P2(s).cardPiles.capturedZone).toHaveLength(1);
        expect(P2(s).cardPiles.capturedZone[0]).toMatchObject({ uuid: '5', parentCardId: '15', zone: 'capturedZone', ownerId: 'Player 1', name: 'Battlefield Marine' });
        expect(P1(s).cardPiles.capturedZone).toEqual([]);
    });

    it('shows a leader deployed as a pilot: the leader slot says deployed, and it rides its vehicle', () => {
        const s = t.at(15);
        expect(P1(s).leaders[0]).toMatchObject({ uuid: '2', zone: 'leader', type: 'leader', epicActionSpent: true });
        const space = P1(s).cardPiles.spaceArena as AdaptedCard[];
        expect(space.find((c) => c.uuid === '2')).toMatchObject({ parentCardId: '10', type: 'leader' });
        expect(space.find((c) => c.uuid === '10')).toMatchObject({ power: 4, hp: 7, keywords: ['grit'] });
        // Before the deploy the leader sits in the base zone.
        expect(P1(t.at(14)).leaders[0]).toMatchObject({ zone: 'base' });
    });

    it('shows an ejected leader as a unit in its arena, still deployed in its slot', () => {
        const s = t.at(17);
        expect(ground(s, 1).find((c) => c.uuid === '2')).toMatchObject({ type: 'leader', zone: 'groundArena' });
        expect(ground(s, 1).find((c) => c.uuid === '2')?.parentCardId).toBeUndefined();
        expect(P1(s).leaders[0].zone).toBe('leader');
    });

    it('lays an arena out in the order units entered it', () => {
        const s = t.at(12);
        const units = ground(s, 2).filter((c) => !c.parentCardId).map((c) => c.name);
        expect(units).toEqual(['Pre Vizsla, Power Hungry', 'Discerning Veteran']);
    });
});

describe('adaptBoard: what the replay layers on, and what it never draws', () => {
    const t = open('tiny.full');

    it('glows highlighted entities', () => {
        const s = t.at(4, { highlight: new Set(['8']) });
        expect(P2(s).cardPiles.groundArena[0]).toMatchObject({ uuid: '8', selected: true });
        expect(P1(s).cardPiles.groundArena[0]).toMatchObject({ uuid: '5', selected: false });
    });

    it('marks the attacker and the defender the board names, and no other (g.attacker, g.defender)', () => {
        // A board with no attack being resolved has no arrow, whatever the step's blocks say.
        const all = (s: ReturnType<typeof adaptBoard>): AdaptedCard[] => [P1(s), P2(s)].flatMap((p) => [...Object.values(p.cardPiles as Record<string, AdaptedCard[]>).flat(), ...p.leaders, p.base]);
        for (let k = 0; k < t.timeline.length; k++) expect(all(t.at(k)).some((c) => c.isAttacker || c.isDefender)).toBe(false);

        const real = openCurrent('full');
        const at = (k: number) => adaptBoard(real.timeline.at(k), real.file, IDS);
        // Step 103: Darth Vader (4) attacks Luke Skywalker (2), both deployed leaders.
        expect(real.timeline.at(103).board.entities.g.a).toMatchObject({ attacker: 4, defender: 2 });
        const fight = at(103);
        expect(all(fight).filter((c) => c.isAttacker).map((c) => c.uuid)).toEqual(expect.arrayContaining(['4']));
        expect(new Set(all(fight).filter((c) => c.isAttacker).map((c) => c.uuid))).toEqual(new Set(['4']));
        expect(new Set(all(fight).filter((c) => c.isDefender).map((c) => c.uuid))).toEqual(new Set(['2']));
        // Step 88: Luke attacks Player 2's base, which is an entity like any other.
        const onBase = at(88);
        expect(P2(onBase).base.isDefender).toBe(true);
        expect(P1(onBase).base.isDefender).toBeUndefined();
        // Once the attack is over the board names none, and the arrows are gone.
        const after = real.timeline.steps.findIndex((_, k) => k > 103 && real.timeline.at(k).board.entities.g.a.attacker === undefined);
        expect(all(at(after)).some((c) => c.isAttacker || c.isDefender)).toBe(false);
    });

    it('carries effect notes and the last played card through', () => {
        const s = t.at(4, { effectNotes: new Map([['5', ['Sentinel for this phase.']]]), lastPlayedCard: { set: 'SOR', number: 201 } });
        expect(P1(s).cardPiles.groundArena[0].effectNotes).toEqual(['Sentinel for this phase.']);
        expect(s.clientUIProperties.lastPlayedCard).toEqual({ set: 'SOR', number: 201 });
        expect(t.at(4).clientUIProperties).toEqual({});
    });

    it('draws no pile card for a lasting effect, which is an entity with no zone', () => {
        const fx = open('effects-and-uses.full');
        for (let k = 0; k < fx.timeline.length; k++) {
            const s = fx.at(k);
            const board = fx.timeline.at(k).board;
            const effects = Object.keys(board.entities).filter((key) => board.entities[key].a.kind === 'effect');
            const drawn = [1, 2].flatMap((seat) => Object.values((seat === 1 ? P1(s) : P2(s)).cardPiles).flat() as AdaptedCard[]).map((c) => c.uuid);
            for (const key of effects) expect(drawn).not.toContain(key);
        }
    });
});

describe('adaptBoard: a file that says less, or says something hostile', () => {
    const base = parse(vectorText('tiny.full.swupgn'));
    const build = (records: SwuRecord[], header: Record<string, string> = {}) => {
        const file: SwuPgnFile = { ...base, header: { ...base.header, ...header }, records: [...records, { t: 'step', seq: 0 }] };
        return adaptBoard(new StepTimeline(file).at(0), file, IDS);
    };

    it('falls back to the header for a seat whose leader and base have no entity', () => {
        const s = build([]);
        expect(P1(s).leaders[0]).toMatchObject({ type: 'leader', zone: 'base', setId: { set: 'SOR', number: 5 }, name: 'Luke Skywalker, Faithful Friend' });
        expect(P2(s).base).toMatchObject({ type: 'base', setId: { set: 'SOR', number: 29 }, upgrades: [] });
        expect(P1(s).numCardsInDeck).toBeUndefined();
        expect(P1(s).cardPiles.hand).toEqual([]);
        expect(s.phase).toBeUndefined();
    });

    it('recognises a leader and a base the writer gave no kind, by the header', () => {
        const s = build([
            { t: 'create', e: 1, zone: 'base', owner: 1, card: 'SOR#026', a: { hp: 30, damage: 4 } },
            { t: 'create', e: 2, zone: 'base', owner: 1, card: 'SOR#005' },
        ]);
        expect(P1(s).base).toMatchObject({ uuid: '1', hp: 30, damage: 4 });
        expect(P1(s).leaders[0]).toMatchObject({ uuid: '2', zone: 'base' });
    });

    it('shows two leaders for a two-leader seat', () => {
        const s = build([
            { t: 'create', e: 1, zone: 'base', owner: 1, card: 'SOR#005', a: { kind: 'leader' } },
            { t: 'create', e: 2, zone: 'base', owner: 1, card: 'SOR#010', a: { kind: 'leader' } },
        ]);
        expect(P1(s).leaders.map((c: AdaptedCard) => c.uuid)).toEqual(['1', '2']);
    });

    it('draws a card whose id names no printed card with no art path, and still shows its id', () => {
        const s = build([{ t: 'create', e: 1, zone: 'ground', owner: 1, card: 'x/../../evil#1', a: { kind: 'unit' } }]);
        const card = P1(s).cardPiles.groundArena[0];
        expect(card.setId).toBeUndefined();
        expect(card.name).toBe('x/../../evil#1');
    });

    it('bounds a count off the file by what can be drawn', () => {
        const s = build([{ t: 'set', e: 'p1', a: { credits: 900000000, handCount: 1e9, deckCount: 12.9 } }]);
        expect(P1(s).cardPiles.credits).toHaveLength(200);
        expect(P1(s).cardPiles.hand).toHaveLength(200);
        expect(P1(s).numCardsInDeck).toBe(12);
    });

    it('reads a copy as the card it copies, and a double-sided leader by the side that is up', () => {
        const s = build([
            { t: 'create', e: 1, zone: 'ground', owner: 1, card: 'SOR#095', a: { kind: 'unit', copyOf: 'SOR#201', name: 'Bodhi Rook, Imperial Defector' } },
            { t: 'create', e: 2, zone: 'base', owner: 2, card: 'SOR#010', a: { kind: 'leader', onStartingSide: false } },
        ]);
        expect(P1(s).cardPiles.groundArena[0]).toMatchObject({ clonedCardId: { set: 'SOR', number: 201 }, clonedCardName: 'Bodhi Rook, Imperial Defector', setId: { set: 'SOR', number: 95 } });
        expect(P2(s).leaders[0].onStartingSide).toBe(false);
    });
});

describe('card ids and names', () => {
    it('reads a printed card id and a token id, and nothing else', () => {
        expect(parseSetId('SOR#095')).toEqual({ set: 'SOR', number: 95 });
        expect(parseSetId('TS26#1000')).toEqual({ set: 'TS26', number: 1000 });
        for (const bad of ['SOR#095:2', 'sor#095', 'SOR#', 'TOKEN:shield#8752877738', '', null, 5]) expect(parseSetId(bad)).toBeUndefined();
        expect(tokenArtId('TOKEN:shield#8752877738')).toBe('8752877738');
        expect(tokenArtId('TOKEN:shield')).toBeUndefined();
        expect(tokenArtId('SOR#095')).toBeUndefined();
    });

    it('names an entity by its own name attribute, then the side that is up, then CARDS, then its id', () => {
        const file: SwuPgnFile = { ...parse(vectorText('tiny.full.swupgn')), cards: [
            { id: 'HMW#004', name: 'Grand Moff Tarkin, Tyrant of the Outer Rim', backSideName: 'The Death Star, Icon of Tyranny' },
            { id: 'SOR#095', name: 'Battlefield\nMarine' },
        ] };
        const n = cardNames(file);
        expect(entityName(undefined, n)).toBe(UNKNOWN_CARD);
        expect(entityName({ a: {} }, n)).toBe(UNKNOWN_CARD);
        expect(entityName({ card: 'SOR#095', a: {} }, n)).toBe('Battlefield Marine');
        expect(entityName({ card: 'SOR#999', a: {} }, n)).toBe('SOR#999');
        expect(entityName({ card: 'HMW#004', a: { kind: 'leader', deployed: false } }, n)).toBe('Grand Moff Tarkin, Tyrant of the Outer Rim');
        expect(entityName({ card: 'HMW#004', a: { kind: 'leader', deployed: true } }, n)).toBe('The Death Star, Icon of Tyranny');
        expect(entityName({ card: 'SOR#095', a: { name: 'A Copied Name' } }, n)).toBe('A Copied Name');
        expect(entityName({ card: 'SOR#095', a: { name: 'x'.repeat(500) } }, n)).toHaveLength(120);
    });
});

describe('adaptBoard: the order of the cards (pos, SPEC §7.3)', () => {
    const uuids = (cards: AdaptedCard[]) => cards.map((c) => c.uuid);
    const PILES = ['hand', 'discard', 'groundArena', 'spaceArena', 'resources', 'capturedZone'] as const;

    it('lays every row and pile of the zone-order vector out by place, in all four profiles, at every step', () => {
        for (const profile of ['full', 'p1', 'p2', 'public']) {
            const o = open(`zone-order.${profile}`);
            for (let k = 0; k < o.timeline.length; k++) {
                const entities = o.timeline.at(k).board.entities;
                const s = o.at(k);
                for (const player of [P1(s), P2(s)]) {
                    for (const pile of PILES) {
                        const placed = (player.cardPiles[pile] as AdaptedCard[]).filter((c) => entities[c.uuid]?.a.pos !== undefined && c.parentCardId === undefined);
                        expect(placed.map((c) => entities[c.uuid].a.pos), `${profile} step ${k} ${pile}`).toEqual(placed.map((_, i) => i));
                    }
                }
            }
        }
    });

    it('reads the vector\'s own story of places: a hand closing up, a second unit after the first, a pile\'s top card last', () => {
        const o = open('zone-order.full');
        expect(uuids(P1(o.at(0)).cardPiles.hand)).toEqual(['5', '6', '7', '8']);
        // Step 2: the second and fourth cards are resourced; the third moves down to place 1.
        expect(uuids(P1(o.at(2)).cardPiles.hand)).toEqual(['5', '7']);
        expect(uuids(P1(o.at(2)).cardPiles.resources)).toEqual(['6', '8']);
        expect(uuids(P1(o.at(12)).cardPiles.groundArena)).toEqual(['5', '14']);
        // Step 15: the second Keep Fighting lies on the first. DeckDiscard shows the last card as the top one.
        const pile = P2(o.at(15)).cardPiles.discard as AdaptedCard[];
        expect(uuids(pile)).toEqual(['11', '15']);
        expect(o.timeline.at(15).board.entities[pile[pile.length - 1].uuid].a.pos).toBe(1);
    });

    // The vector's places happen to rise with its entity ids, so these boards put them at odds.
    const board = (records: SwuRecord[]) => {
        const base = parse(vectorText('zone-order.full.swupgn'));
        const file: SwuPgnFile = { ...base, records: [...base.records.slice(0, 7), ...records, { t: 'step', seq: 0 }] };
        return adaptBoard(new StepTimeline(file).at(0), file, IDS);
    };

    it('goes by the place the file gives, not by entity id or by the order of the records', () => {
        const s = board([
            { t: 'create', e: 20, zone: 'ground', owner: 1, card: 'SOR#095', a: { kind: 'unit', pos: 2 } },
            { t: 'create', e: 21, zone: 'ground', owner: 1, card: 'SOR#046', a: { kind: 'unit', pos: 0 } },
            { t: 'create', e: 22, zone: 'ground', owner: 1, card: 'SOR#060', a: { kind: 'unit', pos: 1 } },
            // A pile: place 0 is the bottom card, so entity 30 is the top one.
            { t: 'create', e: 30, zone: 'discard', owner: 2, card: 'SOR#169', a: { kind: 'event', pos: 1 } },
            { t: 'create', e: 31, zone: 'discard', owner: 2, card: 'SOR#202', a: { kind: 'unit', pos: 0 } },
            // Upgrades are ordered among the upgrades of their own unit.
            { t: 'create', e: 40, zone: 'ground', owner: 1, parent: 21, rel: 'upgrade', card: 'SOR#205', a: { kind: 'upgrade', pos: 1 } },
            { t: 'create', e: 41, zone: 'ground', owner: 1, parent: 21, rel: 'upgrade', card: 'SOR#064', a: { kind: 'upgrade', pos: 0 } },
        ]);
        const ground = P1(s).cardPiles.groundArena as AdaptedCard[];
        expect(uuids(ground.filter((c) => c.parentCardId === undefined))).toEqual(['21', '22', '20']);
        expect(uuids(ground.filter((c) => c.parentCardId === '21'))).toEqual(['41', '40']);
        expect(uuids(P2(s).cardPiles.discard)).toEqual(['31', '30']);
        expect((P2(s).cardPiles.discard as AdaptedCard[]).at(-1)?.name).toBe('Keep Fighting');
    });

    it('gives a known card in a hand the viewer cannot see into no slot of its own ([R-18])', () => {
        // zone-order as seat 2 saw it, step 6: Battlefield Marine went back to seat 1's hand. Seat 2
        // knows the card; the file gives it no place there.
        const o = open('zone-order.p2');
        const marine = Object.entries(o.timeline.at(6).board.entities).find(([, e]) => e.card === 'SOR#095' && e.zone === 'hand');
        expect(marine?.[1].a.pos).toBeUndefined();
        expect((P1(o.at(6)).cardPiles.hand as AdaptedCard[]).map((c) => c.name)).toEqual(['Battlefield Marine']);
        // With hidden cards beside it: the known cards together, then one card back for each of the rest.
        const base = parse(vectorText('zone-order.p2.swupgn'));
        const file: SwuPgnFile = {
            ...base,
            records: [
                ...base.records.slice(0, 7),
                { t: 'set', e: 'p1', a: { handCount: 4 } },
                { t: 'create', e: 50, zone: 'hand', owner: 1, card: 'SOR#060', to: 'all' },
                { t: 'create', e: 51, zone: 'hand', owner: 1, card: 'SOR#046', to: 'all' },
                { t: 'step', seq: 0 },
            ],
        };
        const hand = P1(adaptBoard(new StepTimeline(file).at(0), file, IDS)).cardPiles.hand as AdaptedCard[];
        expect(hand.map((c) => c.name)).toEqual(['Distant Patroller', 'Consular Security Force', undefined, undefined]);
    });

    it('byPlace: placed entities by place, then the rest in the order given', () => {
        const e = (pos?: number): Entity => ({ a: pos === undefined ? {} : { pos } });
        expect(byPlace({ 1: e(2), 2: e(), 3: e(0), 4: e(), 5: e(1) }, ['1', '2', '3', '4', '5'])).toEqual(['3', '5', '1', '2', '4']);
        expect(byPlace({ 1: e(), 2: e() }, ['2', '1'])).toEqual(['2', '1']);
        // Whatever an untrusted file writes for `pos`, it is a place only when it is a number.
        expect(byPlace({ 1: { a: { pos: 'first' } }, 2: e(0) }, ['1', '2'])).toEqual(['2', '1']);
    });
});

describe('what an attached card gives its host (power and hp on an upgrade, SPEC §22.1)', () => {
    const real = openCurrent('full');
    const at = (k: number) => adaptBoard(real.timeline.at(k), real.file, IDS);

    it('shows an upgrade\'s numbers as a modifier, and gives the upgrade no power or HP of its own', () => {
        // Step 78: Jedi Lightsaber (47, power 3, hp 3) and Vader's Lightsaber (46, power 3, hp 1) are attached.
        const s = at(78);
        const strips = [P1(s), P2(s)].flatMap((p) => [...p.cardPiles.groundArena, ...p.cardPiles.spaceArena] as AdaptedCard[]).filter((c) => c.parentCardId !== undefined);
        const byName = Object.fromEntries(strips.map((c) => [c.name, c]));
        expect(byName['Jedi Lightsaber']).toMatchObject({ statModifier: '+3/+3' });
        expect(byName['Vader\'s Lightsaber']).toMatchObject({ statModifier: '+3/+1' });
        for (const c of strips) {
            expect(c).not.toHaveProperty('power');
            expect(c).not.toHaveProperty('hp');
        }
        // A Shield gives nothing: it has no modifier to show.
        expect(byName.Shield).toBeDefined();
        expect(byName.Shield).not.toHaveProperty('statModifier');
        // The host's own numbers are the board's totals, untouched.
        const host = [P1(s), P2(s)].flatMap((p) => p.cardPiles.groundArena as AdaptedCard[]).find((c) => c.uuid === byName['Jedi Lightsaber'].parentCardId);
        expect(host).toMatchObject({ power: real.timeline.at(78).board.entities[String(host?.uuid)].a.power });
    });

    it('words a modifier with its sign, one number when the file holds one, and nothing for a card that is not attached', () => {
        const e = (a: Entity['a'], held = true): Entity => ({ a, ...(held ? { parent: 9, rel: 'attached' } : {}) });
        expect(statModifierOf(e({ power: 2, hp: 1 }))).toBe('+2/+1');
        expect(statModifierOf(e({ power: -1, hp: 0 }))).toBe('−1/+0');
        expect(statModifierOf(e({ power: 2 }))).toBe('+2 power');
        expect(statModifierOf(e({ hp: -2 }))).toBe('−2 HP');
        expect(statModifierOf(e({}))).toBeUndefined();
        expect(statModifierOf(e({ power: 0, hp: 0 }))).toBeUndefined();
        expect(isHeldUpgrade(e({}))).toBe(true);
        expect(isHeldUpgrade({ a: {}, parent: 9, rel: 'pilot' })).toBe(true);
        // A captured card is held and is no upgrade; a unit in an arena is neither.
        expect(isHeldUpgrade({ a: {}, parent: 9, rel: 'captured' })).toBe(false);
        expect(isHeldUpgrade(e({}, false))).toBe(false);
    });
});

describe('what is never an entity, and what any card may carry', () => {
    it('reads credits and the Force off the seat, and draws no token for either (SPEC §7.4)', () => {
        const file = parse(vectorText('tiny.full.swupgn'));
        const records: SwuRecord[] = [...file.records.slice(0, -1), { t: 'set', e: 'p2', a: { credits: 3, force: true } } as SwuRecord, file.records[file.records.length - 1]];
        const edited: SwuPgnFile = { ...file, records };
        const timeline = new StepTimeline(edited);
        const s = adaptBoard(timeline.at(timeline.length - 1), edited, IDS);
        expect(P2(s).cardPiles.credits).toHaveLength(3);
        expect(P2(s).forceToken.active).toBe(true);
        expect(P1(s).cardPiles.credits).toHaveLength(0);
        expect(P1(s).forceToken.active).toBe(false);
        // No card on the board stands for a credit or for the Force.
        const cards = [P1(s), P2(s)].flatMap((p) => ['hand', 'discard', 'groundArena', 'spaceArena', 'resources', 'capturedZone'].flatMap((z) => p.cardPiles[z] as AdaptedCard[]));
        expect(cards.some((c) => /credit|force/i.test(c.name ?? ''))).toBe(false);
    });

    it('keeps keywords and a blank on whatever card the file puts them on, not only a unit in an arena', () => {
        const file = parse(vectorText('tiny.full.swupgn'));
        const timeline = new StepTimeline(file);
        const sb = timeline.at(0);
        const hand = Object.keys(sb.board.entities).find((k) => sb.board.entities[k].zone === 'hand' && sb.board.entities[k].owner === 1) as string;
        const board = JSON.parse(JSON.stringify(sb.board)) as typeof sb.board;
        board.entities[hand].a.keywords = ['piloting'];
        board.entities[hand].a.traits = ['pilot', 'rebel'];
        board.entities[hand].a.blank = true;
        const s = adaptBoard({ board, revealed: {} }, file, IDS);
        const card = (P1(s).cardPiles.hand as AdaptedCard[]).find((c) => c.uuid === hand);
        expect(card).toMatchObject({ keywords: ['piloting'], isBlanked: true });
    });
});

describe('keywords, traits and blank on a card that is not a unit (SPEC §22.1)', () => {
    const file = parse(vectorText('attachments.full.swupgn'));
    const timeline = new StepTimeline(file);
    // Step 12 holds one of each kind of card that is not a unit in an arena. Each is given all three.
    const last = timeline.at(12);
    const board = JSON.parse(JSON.stringify(last.board)) as typeof last.board;
    const find = (pred: (e: Entity) => boolean): string => Object.keys(board.entities).find((k) => pred(board.entities[k])) as string;
    const keys = {
        base: find((e) => e.a.kind === 'base'),
        upgrade: find((e) => e.rel === 'attached' && e.a.kind !== 'token'),
        captured: find((e) => e.rel === 'captured'),
        resource: find((e) => e.zone === 'resource' && typeof e.card === 'string'),
        discard: find((e) => e.zone === 'discard'),
        hand: find((e) => e.zone === 'hand' && typeof e.card === 'string'),
    };
    for (const k of Object.values(keys)) {
        board.entities[k].a.keywords = ['smuggle'];
        board.entities[k].a.traits = ['bounty hunter', 'underworld'];
        board.entities[k].a.blank = true;
    }
    const s = adaptBoard({ board, revealed: {} }, file, IDS);
    const everyCard = [P1(s), P2(s)].flatMap((p) => [...Object.values(p.cardPiles as Record<string, AdaptedCard[]>).flat(), ...p.leaders, p.base, ...((p.base.upgrades ?? []) as AdaptedCard[])]);
    const LINE = 'Keywords: smuggle · Traits: bounty hunter, underworld · Blank: it has no abilities';

    it('finds one of each in the vector: a base, an upgrade, a captured card, a resource, a discarded card, a card in a hand', () => {
        for (const [what, k] of Object.entries(keys)) expect(k, what).toBeDefined();
        expect(new Set(Object.values(keys)).size).toBe(6);
    });

    it('carries all three for each of them, wherever the card lies', () => {
        for (const [what, k] of Object.entries(keys)) {
            const card = everyCard.find((c) => c.uuid === k);
            expect(card, what).toMatchObject({ keywords: ['smuggle'], traits: ['bounty hunter', 'underworld'], isBlanked: true, fileFacts: LINE });
        }
    });

    it('says in one line what the file states, and nothing for a card the file says none of it about', () => {
        expect(cardFacts({ a: { keywords: ['piloting'] } })).toBe('Keywords: piloting');
        expect(cardFacts({ a: { traits: ['item', 'lightsaber', 'weapon'] } })).toBe('Traits: item, lightsaber, weapon');
        expect(cardFacts({ a: { blank: true } })).toBe('Blank: it has no abilities');
        expect(cardFacts({ a: { blank: false, keywords: [], traits: [] } })).toBeUndefined();
        expect(cardFacts({ a: {} })).toBeUndefined();
        // A face-down card of the vector has none.
        const hidden = everyCard.find((c) => c.setId === undefined && c.id === undefined && c.zone === 'resources');
        if (hidden) expect(hidden).not.toHaveProperty('fileFacts');
    });

    it('makes the file\'s words safe to show, and takes no more than a card could have', () => {
        expect(cardWords({ a: { traits: ['a\u202Eb', 3, '', 'ok'] as unknown as string[] } }, 'traits')).toEqual(['ab', 'ok']);
        expect(cardWords({ a: { keywords: Array.from({ length: 50 }, (_, i) => `k${i}`) } }, 'keywords')).toHaveLength(20);
        expect(cardWords(undefined, 'keywords')).toEqual([]);
        expect(cardWords({ a: { keywords: 'sentinel' } }, 'keywords')).toEqual([]);
    });

    it('carries a real game\'s traits on its upgrades, its tokens and a leader in play', () => {
        const real = openCurrent('full');
        const st = adaptBoard(real.timeline.at(78), real.file, IDS);
        const cards = [P1(st), P2(st)].flatMap((p) => [...p.cardPiles.groundArena, ...p.cardPiles.spaceArena] as AdaptedCard[]);
        expect(cards.find((c) => c.name === 'Jedi Lightsaber')).toMatchObject({ traits: ['item', 'lightsaber', 'weapon'], fileFacts: 'Traits: item, lightsaber, weapon' });
        expect(cards.find((c) => c.name === 'Shield')).toMatchObject({ fileFacts: 'Traits: armor' });
    });
});
