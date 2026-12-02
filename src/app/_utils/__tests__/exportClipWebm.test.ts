import { describe, it, expect } from 'vitest';
import { clipSteps, sceneOf } from '../exportClipWebm';
import { openReal, openVector } from './files';

describe('sceneOf: the clip\'s scoreboard, read off a board', () => {
    it('shows a real game\'s bases, resources, hands and units at a step', () => {
        const real = openReal('full');
        const scene = sceneOf(real.timeline.at(91).board, real.file, real.timeline.steps[91]);
        expect(scene.title).toBe('Player 1  vs  Player 2');
        expect(scene.leaders).toBe('Luke Skywalker, Faithful Friend   ·   Darth Vader, Dark Lord of the Sith');
        expect(scene.position).toBe('Round 8, Action Phase');
        const [one, two] = scene.seats;
        expect(two).toMatchObject({ seat: 2, baseHp: 30, baseLeft: 18 });
        expect(one.baseHp).toBe(30);
        const row = Object.values(real.timeline.at(91).board.entities).filter((e) => e.zone === 'resource' && e.owner === 1).length;
        expect(one.resourcesReady + one.resourcesExhausted).toBe(row);
        expect(row).toBeGreaterThan(0);
        expect(typeof one.hand).toBe('number');
        expect(one.inArenas).toBeGreaterThan(0);
        expect(one.initiative !== two.initiative).toBe(true);
    });

    it('counts units, not what is attached to them', () => {
        const a = openVector('attachments.full');
        // Step 5: one unit with one upgrade on it.
        expect(sceneOf(a.timeline.at(5).board, a.file, a.timeline.steps[5]).seats[0].inArenas).toBe(1);
    });

    it('shows the other seat\'s hand as its count in a perspective file, and says Setup before round 1', () => {
        const p2 = openVector('tiny.p2');
        const scene = sceneOf(p2.timeline.at(0).board, p2.file, p2.timeline.steps[0]);
        expect(scene.position).toBe('Setup');
        expect(scene.seats.map((s) => s.hand)).toEqual([3, 2]);
        expect(scene.seats[0].resourcesReady).toBe(0);
    });
});

describe('clipSteps', () => {
    it('is the steps from start to end inclusive, either way round, clamped to the file', () => {
        expect(clipSteps(10, 2, 4)).toEqual([2, 3, 4]);
        expect(clipSteps(10, 4, 2)).toEqual([2, 3, 4]);
        expect(clipSteps(3, -5, 99)).toEqual([0, 1, 2]);
        expect(clipSteps(3, 1, 1)).toEqual([1]);
    });

    it('is empty when the file has no step in range', () => {
        expect(clipSteps(0, 0, 0)).toEqual([]);
        expect(clipSteps(3, 5, 9)).toEqual([]);
        expect(clipSteps(3, 0.5, 2)).toEqual([]);
    });
});
