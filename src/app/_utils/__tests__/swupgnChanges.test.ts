import { describe, it, expect } from 'vitest';
import type { SwuRecord } from '@swupgn/format';
import { changedKeys, changeLines, diffBoards, type BoardChange } from '../swupgnChanges';
import { cardNames } from '../swupgnNames';
import { StepTimeline } from '../swupgnTimeline';
import { openReal, openVector, seatName, withoutBlocks, type Opened } from './files';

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
