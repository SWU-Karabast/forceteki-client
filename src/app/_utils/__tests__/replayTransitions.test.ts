import { describe, it, expect } from 'vitest';
import { attackOfStep, stepTransitions, type Transition } from '../replayTransitions';
import { diffBoards } from '../swupgnChanges';
import { openReal, openVector, withoutBlocks, type Opened } from './files';

const at = (o: Opened, k: number): Transition[] => {
    const prev = k > 0 ? o.timeline.at(k - 1) : undefined;
    const next = o.timeline.at(k);
    return stepTransitions(diffBoards(prev, next), o.timeline.blocksOf(k), prev, next);
};

describe('stepTransitions', () => {
    const tiny = openVector('tiny.full');

    it('moves nothing into the first step', () => {
        expect(at(tiny, 0)).toEqual([]);
    });

    it('flies a card from a hand to its arena, an event to the discard pile, a card to the resource row', () => {
        expect(at(tiny, 3)).toEqual([{ kind: 'play', card: '5', seat: 1, to: 'groundArena', token: false }]);
        expect(at(tiny, 6)).toContainEqual({ kind: 'event', card: '9', seat: 2 });
        expect(at(tiny, 10)).toEqual([{ kind: 'resource', card: '16', seat: 1 }]);
    });

    it('shows a draw for each seat whose hand gained cards, naming the ones the file shows', () => {
        expect(at(tiny, 9)).toEqual(expect.arrayContaining([
            { kind: 'draw', seat: 1, cards: ['16', '17'] },
            { kind: 'draw', seat: 2, cards: ['18', '19'] },
        ]));
        // Seat 2's file: Player 1's regroup draw is a count only.
        expect(at(openVector('tiny.p2'), 9)).toContainEqual({ kind: 'draw', seat: 1, cards: [] });
    });

    it('adds and removes a token badge on its host, and fades a unit that leaves play', () => {
        expect(at(tiny, 6)).toContainEqual({ kind: 'badge', card: '8', token: 'TOKEN:shield#8752877738', delta: 1 });
        expect(at(tiny, 7)).toEqual(expect.arrayContaining([
            { kind: 'badge', card: '8', token: 'TOKEN:shield#8752877738', delta: -1 },
            { kind: 'defeat', card: '8', seat: 2, reason: '' },
        ]));
    });

    it('tucks an upgrade under its host, steals, captures and deploys a pilot leader', () => {
        const a = openVector('attachments.full');
        expect(at(a, 5)).toContainEqual({ kind: 'upgrade', card: '6', seat: 1, host: '5' });
        expect(at(a, 8)).toContainEqual({ kind: 'steal', card: '6', to: 2 });
        expect(at(a, 11)).toContainEqual({ kind: 'upgrade', card: '9', seat: 1, host: '1' });
        expect(at(a, 12)).toContainEqual({ kind: 'capture', card: '5', by: '15' });
        expect(at(a, 15)).toContainEqual({ kind: 'leaderDeploy', card: '2', seat: 1, to: 'spaceArena', pilotHost: '10' });
    });

    it('draws an attack only where a block records one: the lunge owns the pair\'s combat damage', () => {
        const o = openVector('hand-loss-x.full');
        const withBlocks = at(o, 8);
        expect(withBlocks).toContainEqual({ kind: 'attack', atk: '4', def: '6', seat: 2, defenderType: 'unit', survived: false });
        expect(withBlocks.some((t) => t.kind === 'damage')).toBe(false);
        expect(withBlocks).toContainEqual({ kind: 'defeat', card: '6', seat: 1, reason: '' });
        expect(attackOfStep(o.timeline.blocksOf(8))).toEqual({ atk: '4', def: '6' });

        // The same boards with no blocks: the damage flashes where it landed, and nothing lunges.
        const bare = withoutBlocks(o);
        const withoutAttack = at(bare, 8);
        expect(withoutAttack.some((t) => t.kind === 'attack')).toBe(false);
        expect(withoutAttack).toContainEqual(expect.objectContaining({ kind: 'damage', tgt: '4', amt: 5, survived: true }));
        expect(withoutAttack).toContainEqual({ kind: 'defeat', card: '6', seat: 1, reason: '' });
        expect(attackOfStep(bare.timeline.blocksOf(8))).toBeUndefined();
    });

    it('animates a real game from its boards alone: base hits, deploys, exits', () => {
        const real = openReal('full');
        expect(at(real, 91)).toContainEqual({ kind: 'baseHit', seat: 2, amt: 5, hp: 18 });
        expect(at(real, 98)).toContainEqual(expect.objectContaining({ kind: 'leaderDeploy', seat: 1, to: 'groundArena' }));
        expect(at(real, 104)).toContainEqual(expect.objectContaining({ kind: 'leaderReturn', seat: 1 }));
        expect(at(real, 83).filter((t) => t.kind === 'defeat')).toHaveLength(1);
        for (let k = 0; k < real.timeline.length; k++) expect(at(real, k).some((t) => t.kind === 'attack')).toBe(false);
    });

    it('in a perspective file, plays a card the viewer first sees as it lands, from the hidden hand', () => {
        const p2 = openVector('tiny.p2');
        // Player 1's Battlefield Marine: no entity before this step, in the arena after it.
        expect(at(p2, 3)).toEqual([{ kind: 'play', card: '9', seat: 1, to: 'groundArena', token: false }]);
    });
});
