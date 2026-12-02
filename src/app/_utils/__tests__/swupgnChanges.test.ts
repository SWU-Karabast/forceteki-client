import { describe, it, expect } from 'vitest';
import type { SwuRecord } from '@swupgn/format';
import { changedKeys, changeLines, diffBoards, type BoardChange } from '../swupgnChanges';
import { cardNames } from '../swupgnNames';
import { StepTimeline } from '../swupgnTimeline';
import { openCurrent, openReal, openVector, seatName, withoutBlocks, type Opened } from './files';

const changesAt = (o: Opened, k: number): BoardChange[] => diffBoards(k > 0 ? o.timeline.at(k - 1) : undefined, o.timeline.at(k));
const linesAt = (o: Opened, k: number): string[] =>
    changeLines(changesAt(o, k), k > 0 ? o.timeline.at(k - 1) : undefined, o.timeline.at(k), { names: cardNames(o.file), seatName }).map((l) => l.text);

describe('diffBoards', () => {
    const tiny = openVector('tiny.full');

    it('has nothing to say about the first step: an opening board is a state, not a change', () => {
        expect(changesAt(tiny, 0)).toEqual([]);
    });

    it('reads a card that is in a hand on one board and in an arena on the next as a move, with what else changed', () => {
        // Card changes come in the board's entity order, which is fixed and is not the order they happened in.
        expect(changesAt(tiny, 3)).toEqual([
            { kind: 'move', key: '5', from: 'hand', to: 'ground', fromSeat: 1, seat: 1 },
            { kind: 'exhaust', key: '10', zone: 'resource', seat: 1 },
            { kind: 'hand', seat: 1, delta: -1, now: 2 },
            { kind: 'turn', seat: 2 },
        ]);
    });

    it('does not call a card that enters play exhausted an exhaust', () => {
        expect(changesAt(tiny, 3).filter((c) => c.kind === 'exhaust').map((c) => 'key' in c && c.key)).toEqual(['10']);
    });

    it('is the same whether or not the file has blocks: blocks never change a board', () => {
        const bare = withoutBlocks(tiny);
        for (let k = 0; k < tiny.timeline.length; k++) expect(changesAt(bare, k)).toEqual(changesAt(tiny, k));
    });

    it('reads a removed entity as leaving, and a token on a unit by its host', () => {
        // Step 7: the Shield and then Bodhi Rook leave the board (he goes into a deck).
        const changes = changesAt(tiny, 7);
        expect(changes).toContainEqual({ kind: 'leave', key: '12', zone: 'ground', seat: 2, host: '8' });
        expect(changes).toContainEqual({ kind: 'leave', key: '8', zone: 'ground', seat: 2 });
        expect(changes).toContainEqual({ kind: 'deck', seat: 2, delta: 1, now: 45 });
    });

    it('reads a change of host and of controller where a card stays in play', () => {
        const a = openVector('attachments.full');
        expect(changesAt(a, 8)).toEqual(expect.arrayContaining([
            { kind: 'attach', key: '6', host: '13', rel: 'attached' },
            { kind: 'control', key: '6', from: 1, to: 2 },
            { kind: 'stats', key: '5', power: [6, 4], hp: [6, 4] },
        ]));
        expect(changesAt(a, 12)).toContainEqual({ kind: 'move', key: '5', from: 'ground', to: 'captured', fromSeat: 1, seat: 1, host: '15', rel: 'captured' });
        expect(changesAt(a, 15)).toEqual(expect.arrayContaining([
            { kind: 'move', key: '2', from: 'base', to: 'space', fromSeat: 1, seat: 1, host: '10', rel: 'pilot' },
            { kind: 'deploy', key: '2', deployed: true },
            { kind: 'epic', key: '2' },
        ]));
    });

    it('reads damage and its total, on a unit and on a base', () => {
        const real = openReal('full');
        expect(changesAt(real, 83)).toContainEqual(expect.objectContaining({ kind: 'damage', delta: 3, now: 3, hp: 4, base: false }));
        expect(changesAt(real, 91)).toContainEqual(expect.objectContaining({ kind: 'damage', delta: 5, now: 12, hp: 30, base: true }));
    });

    it('reads a face-down card revealed where it lies as one reveal, not a leave and an enter', () => {
        const base = openVector('tiny.full');
        const records: SwuRecord[] = [
            ...base.file.records.slice(0, 4),
            { t: 'create', e: 20, zone: 'resource', owner: 1, to: [1], a: { exhausted: false } },
            { t: 'step', seq: 0 },
            { t: 'remove', e: 20 },
            { t: 'create', e: 21, zone: 'resource', owner: 1, card: 'SOR#095', to: [1, 2], a: { exhausted: false } },
            { t: 'step', seq: 1 },
        ];
        const file = { ...base.file, records };
        const o = { file, timeline: new StepTimeline(file) };
        expect(changesAt(o, 1)).toEqual([{ kind: 'reveal', key: '21', was: '20', zone: 'resource', seat: 1 }]);
        expect(linesAt(o, 1)).toEqual(['A face-down card in Player 1\'s resource row is revealed: Battlefield Marine']);
    });

    it('names the entities a step was about, leaving out resources that only paid for something', () => {
        expect(changedKeys(changesAt(tiny, 3), tiny.timeline.at(3))).toEqual(['5']);
        // A removed entity is not on the board to glow.
        expect(changedKeys(changesAt(tiny, 7), tiny.timeline.at(7))).toEqual(['6']);
    });
});

describe('changeLines', () => {
    it('says what changed as a change of state, weightiest first', () => {
        const tiny = openVector('tiny.full');
        expect(linesAt(tiny, 3)).toEqual([
            'Battlefield Marine: Player 1\'s hand → Player 1\'s ground arena',
            'Player 1: 1 resource exhausted, hand −1 (2)',
            'Player 2 to act',
        ]);
        expect(linesAt(tiny, 9)).toEqual(expect.arrayContaining(['The regroup phase begins', 'Player 1: hand +2 (2), deck −2 (42)']));
    });

    it('says where a held card is by its holder, whichever seat that is', () => {
        const a = openVector('attachments.full');
        expect(linesAt(a, 5)[0]).toBe('Academy Training: Player 1\'s hand → on Battlefield Marine');
        expect(linesAt(a, 8)).toEqual(expect.arrayContaining(['Academy Training is now on Pre Vizsla, Power Hungry', 'Player 2 now controls Academy Training']));
        expect(linesAt(a, 12)).toContain('Battlefield Marine: Player 1\'s ground arena → captured by Discerning Veteran');
        expect(linesAt(a, 15)).toEqual(expect.arrayContaining([
            'Asajj Ventress, I Work Alone: Player 1\'s base zone → piloting Republic Y-Wing',
            'Asajj Ventress, I Work Alone is deployed',
        ]));
        expect(linesAt(a, 11)[0]).toBe('Alliance Shield Generator: Player 1\'s hand → on Player 1\'s base');
    });

    it('never names a card a perspective file does not identify', () => {
        const p2 = openVector('tiny.p2');
        // Player 1 resources a card the viewer never saw (step 10): a face-down card, and the hand count.
        expect(linesAt(p2, 10)).toEqual(['A face-down card enters Player 1\'s resource row', 'Player 1: hand −1 (1)']);
        // Player 1 plays a card from a hand the viewer cannot see (step 3): it appears in the arena.
        expect(linesAt(p2, 3)[0]).toBe('Battlefield Marine enters Player 1\'s ground arena');
    });

    it('on a real game, says something for every step and never claims a cause', () => {
        for (const view of ['full', 'p1', 'p2', 'public'] as const) {
            const real = openReal(view);
            expect(real.timeline.hasBlocks).toBe(false);
            for (let k = 1; k < real.timeline.length; k++) {
                for (const text of linesAt(real, k)) {
                    expect(text.length).toBeGreaterThan(0);
                    // What two boards cannot show: who did what, and why.
                    expect(text.replace(/discard pile/g, '')).not.toMatch(/\b(plays?|played|attacks?|attacked|draws?|drew|discards?|discarded|defeats?|triggers?|uses?)\b/i);
                }
            }
        }
    });

    it('reads a real game\'s combat step as the damage and the cards that left play', () => {
        const real = openReal('full');
        expect(linesAt(real, 83)).toEqual([
            'Smuggling Compartment: Player 2\'s space arena → Player 2\'s discard pile',
            'Distant Patroller: Player 1\'s space arena → Player 1\'s discard pile',
            'Strafing Gunship: 3 damage (3 of 4)',
            'Strafing Gunship is exhausted',
        ]);
        expect(linesAt(real, real.timeline.length - 1)).toContain('The game ends: Player 1 wins');
    });
});

describe('what the board itself now states: the last pass, the attack being resolved, the counters', () => {
    const real = openCurrent('full');
    type Step = ReturnType<Opened['timeline']['at']>;
    const copy = (s: Step): Step => JSON.parse(JSON.stringify(s)) as Step;
    const words = (prev: Step, next: Step, o: Opened): string[] => changeLines(diffBoards(prev, next), prev, next, { names: cardNames(o.file), seatName }).map((l) => l.text);

    it('reads a pass off g.lastPass, once, at the step it is set', () => {
        expect(changesAt(real, 6)).toContainEqual({ kind: 'pass', seat: 2 });
        expect(linesAt(real, 6)).toContain('Player 2 passes');
        // The next step, where the other seat has acted and the pass is no longer the last action, says nothing of it.
        expect(real.timeline.at(7).board.entities.g.a.lastPass).toBeUndefined();
        expect(changesAt(real, 7).some((c) => c.kind === 'pass')).toBe(false);
        // Every pass the boards show is told, and none is told twice.
        let passes = 0;
        for (let k = 1; k < real.timeline.length; k++) {
            const now = real.timeline.at(k).board.entities.g.a.lastPass;
            const was = real.timeline.at(k - 1).board.entities.g.a.lastPass;
            const told = changesAt(real, k).filter((c) => c.kind === 'pass');
            expect(told, `step ${k}`).toHaveLength((now === 1 || now === 2) && now !== was ? 1 : 0);
            passes += told.length;
        }
        expect(passes).toBeGreaterThan(10);
    });

    it('reads an attack off g.attacker and g.defender, at the step the board first shows it', () => {
        expect(changesAt(real, 103)).toContainEqual({ kind: 'attack', atk: '4', def: '2' });
        expect(linesAt(real, 103)).toContain('Darth Vader, Dark Lord of the Sith is attacking Luke Skywalker, Faithful Friend');
        expect(linesAt(real, 88)).toContain('Luke Skywalker, Faithful Friend is attacking Player 2\'s base');
        for (let k = 1; k < real.timeline.length; k++) {
            const g = real.timeline.at(k).board.entities.g.a;
            const was = real.timeline.at(k - 1).board.entities.g.a;
            const fresh = g.attacker !== undefined && (g.attacker !== was.attacker || g.defender !== was.defender);
            expect(changesAt(real, k).filter((c) => c.kind === 'attack'), `step ${k}`).toHaveLength(fresh ? 1 : 0);
        }
    });

    it('says an attack with no defender on the board, and a new target for the same attacker', () => {
        const prev = copy(real.timeline.at(103));
        const next = copy(prev);
        next.board.entities.g.a.defender = 49;
        expect(diffBoards(prev, next)).toContainEqual({ kind: 'attack', atk: '4', def: '49' });
        const bare = copy(real.timeline.at(102));
        const lone = copy(bare);
        lone.board.entities.g.a.attacker = 4;
        expect(words(bare, lone, real)).toContain('Darth Vader, Dark Lord of the Sith is attacking');
    });

    it('says which seat takes the plan or the blast counter (two-seat Twin Suns)', () => {
        const prev = copy(real.timeline.at(10));
        const next = copy(prev);
        next.board.entities.g.a.plan = 1;
        next.board.entities.g.a.blast = 2;
        expect(diffBoards(prev, next)).toEqual(expect.arrayContaining([{ kind: 'counter', counter: 'plan', seat: 1 }, { kind: 'counter', counter: 'blast', seat: 2 }]));
        expect(words(prev, next, real)).toEqual(expect.arrayContaining(['Player 1 takes the plan counter', 'Player 2 takes the blast counter']));
        // Held, not taken again: no change.
        expect(diffBoards(next, copy(next))).toEqual([]);
    });

    it('still claims no cause on a real game of the current writer', () => {
        for (const view of ['full', 'p1', 'p2', 'public'] as const) {
            const o = openCurrent(view);
            for (let k = 1; k < o.timeline.length; k++) {
                for (const text of linesAt(o, k)) {
                    expect(text.length).toBeGreaterThan(0);
                    expect(text.replace(/discard pile/g, '')).not.toMatch(/\b(plays?|played|attacks?|attacked|draws?|drew|discards?|discarded|defeats?|triggers?|uses?)\b/i);
                }
            }
        }
    });
});

describe('the numbers of an attached card are what it gives its host (SPEC §22.1)', () => {
    const real = openCurrent('full');
    type Step = ReturnType<Opened['timeline']['at']>;
    const copy = (s: Step): Step => JSON.parse(JSON.stringify(s)) as Step;

    it('words a change to them as a modifier, with its sign', () => {
        // Step 78: Jedi Lightsaber (47) is attached and gives +3/+3.
        const prev = copy(real.timeline.at(78));
        expect(prev.board.entities['47']).toMatchObject({ rel: 'attached', a: { power: 3, hp: 3 } });
        const next = copy(prev);
        next.board.entities['47'].a.power = 4;
        next.board.entities['47'].a.hp = 0;
        const changes = diffBoards(prev, next);
        expect(changes).toEqual([{ kind: 'stats', key: '47', power: [3, 4], hp: [3, 0], gives: true }]);
        expect(changeLines(changes, prev, next, { names: cardNames(real.file), seatName }).map((l) => l.text)).toEqual(['Jedi Lightsaber now gives: power +3 → +4, HP +3 → +0']);
    });

    it('does not compare a card\'s own numbers with what it gives once attached', () => {
        // Vader's Lightsaber (46) is attached at step 77 or before: the step it is attached says where it went, not a change of stats.
        const at = real.timeline.steps.findIndex((_, k) => k > 0 && real.timeline.at(k).board.entities['46']?.rel === 'attached' && real.timeline.at(k - 1).board.entities['46']?.rel !== 'attached');
        expect(at).toBeGreaterThan(0);
        expect(changesAt(real, at).some((c) => c.kind === 'stats' && c.key === '46')).toBe(false);
        // A unit's own numbers are still plain totals.
        const prev = copy(real.timeline.at(78));
        const next = copy(prev);
        const unit = Object.keys(prev.board.entities).find((k) => prev.board.entities[k].zone === 'ground' && prev.board.entities[k].parent === undefined && typeof prev.board.entities[k].a.power === 'number') as string;
        next.board.entities[unit].a.power = (prev.board.entities[unit].a.power as number) + 1;
        const [change] = diffBoards(prev, next);
        expect(change).toMatchObject({ kind: 'stats', key: unit });
        expect(change).not.toHaveProperty('gives');
    });
});

describe('keywords, traits and blank that change on a card where it lies', () => {
    const real = openCurrent('full');
    type Step = ReturnType<Opened['timeline']['at']>;
    const copy = (s: Step): Step => JSON.parse(JSON.stringify(s)) as Step;
    const words = (prev: Step, next: Step, o: Opened): string[] => changeLines(diffBoards(prev, next), prev, next, { names: cardNames(o.file), seatName }).map((l) => l.text);

    it('says a card is blank and that it is no longer, in a real game', () => {
        // Force Lightning blanks Guardian of the Whills (30) for the phase.
        expect(changesAt(real, 27)).toContainEqual({ kind: 'blank', key: '30', now: true });
        expect(linesAt(real, 27)).toContain('Guardian of the Whills is blank: it has no abilities');
        expect(linesAt(real, 28)).toContain('Guardian of the Whills is no longer blank');
    });

    it('says a keyword a unit gains and loses, in the vectors', () => {
        const a = openVector('attachments.full');
        expect(changesAt(a, 15)).toContainEqual({ kind: 'words', key: expect.any(String), attr: 'keywords', gained: ['grit'], lost: [] });
        expect(linesAt(a, 15)).toContain('Republic Y-Wing gains grit');
        expect(linesAt(a, 17)).toContain('Republic Y-Wing loses grit');
    });

    it('says the same of a card that is not a unit: a base, an upgrade, a card in a hand', () => {
        const prev = copy(real.timeline.at(78));
        const e = prev.board.entities;
        const base = Object.keys(e).find((k) => e[k].a.kind === 'base' && e[k].owner === 1) as string;
        const hand = Object.keys(e).find((k) => e[k].zone === 'hand' && typeof e[k].card === 'string') as string;
        const next = copy(prev);
        next.board.entities[base].a.blank = true;
        next.board.entities['47'].a.traits = ['item', 'lightsaber', 'relic', 'weapon'];
        next.board.entities['47'].a.keywords = ['restore 2'];
        next.board.entities[hand].a.keywords = ['plot'];
        prev.board.entities[hand].a.keywords = ['piloting'];
        expect(diffBoards(prev, next)).toEqual(expect.arrayContaining([
            { kind: 'blank', key: base, now: true },
            { kind: 'words', key: '47', attr: 'traits', gained: ['relic'], lost: [] },
            { kind: 'words', key: '47', attr: 'keywords', gained: ['restore 2'], lost: [] },
            { kind: 'words', key: hand, attr: 'keywords', gained: ['plot'], lost: ['piloting'] },
        ]));
        const said = words(prev, next, real);
        expect(said).toContain('Player 1\'s base is blank: it has no abilities');
        expect(said).toContain('Jedi Lightsaber gains the trait relic');
        expect(said).toContain('Jedi Lightsaber gains restore 2');
        expect(said.some((l) => l.endsWith(' gains plot, loses piloting'))).toBe(true);
    });

    it('says nothing when a card moves, since a card carries the keywords that work where it is', () => {
        // In the real game a unit gets its traits as it enters an arena and loses them in the discard pile.
        for (let k = 1; k < real.timeline.length; k++) {
            const moved = new Set(changesAt(real, k).filter((c) => c.kind === 'move' || c.kind === 'enter').map((c) => ('key' in c ? c.key : '')));
            for (const c of changesAt(real, k)) if (c.kind === 'words' || c.kind === 'blank') expect(moved.has(c.key), `step ${k}`).toBe(false);
        }
        expect(real.timeline.steps.some((_, k) => k > 0 && changesAt(real, k).some((c) => c.kind === 'words' && c.attr === 'traits'))).toBe(false);
    });

    it('says nothing of a card the file has only now named', () => {
        const prev = copy(real.timeline.at(78));
        const hand = Object.keys(prev.board.entities).find((k) => prev.board.entities[k].zone === 'hand' && typeof prev.board.entities[k].card === 'string') as string;
        const next = copy(prev);
        next.board.entities[hand].a.keywords = ['plot'];
        delete prev.board.entities[hand].card;
        expect(diffBoards(prev, next).some((c) => c.kind === 'words')).toBe(false);
    });
});
