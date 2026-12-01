import { describe, it, expect } from 'vitest';
import { groupReplays, matchHeading } from '../replayGroups';
import { idHeader, storedMeta } from '../replayHandoff';
import type { StoredReplayMeta } from '../replayStorage';
import { openReal, openVector } from './files';

const M1 = 'sha256:207aa8a730e124ddb6648550a5780b24e524bafbab3add47821284349a71097a';
const M2 = 'sha256:9d7b02c7bae98bfba41807570bb67e721ce502abcfa3a8f31126311a8ae27e75';
const meta = (id: string, over: Partial<StoredReplayMeta>): StoredReplayMeta =>
    ({ id, player1: 'Player 1', player2: 'Player 2', result: 'P1', savedAt: 1, visibility: 'perspective:1', ...over });

describe('groupReplays', () => {
    it('puts the games of one match together, in game order, and shows the game number', () => {
        const groups = groupReplays([
            meta('c', { match: M1, gameNumber: 3, savedAt: 30, result: 'P2' }),
            meta('a', { match: M1, gameNumber: 1, savedAt: 10 }),
            meta('x', { match: M2, gameNumber: 1, savedAt: 50, visibility: 'full' }),
            meta('b', { match: M1, gameNumber: 2, savedAt: 20, result: 'Draw' }),
        ]);
        expect(groups.map((g) => g.rows.map((r) => r.meta.id))).toEqual([['x'], ['a', 'b', 'c']]);
        expect(groups[1].isMatch).toBe(true);
        expect(groups[0].isMatch).toBe(false);
        expect(groups[1].rows.map((r) => r.detail)).toEqual([
            'Game 1 · Player 1\'s view · Player 1 wins',
            'Game 2 · Player 1\'s view · Draw',
            'Game 3 · Player 1\'s view · Player 2 wins',
        ]);
        expect(matchHeading(groups[1])).toBe('One match · 3 games');
    });

    it('never shows the match hash, in a heading or a row', () => {
        const groups = groupReplays([meta('a', { match: M1, gameNumber: 1 }), meta('b', { match: M1, gameNumber: 2 })]);
        const shown = [matchHeading(groups[0]), ...groups[0].rows.map((r) => r.detail)].join(' ');
        expect(shown).not.toMatch(/sha256|207aa8a|[0-9a-f]{7,}/);
    });

    it('lists two views of one game as two rows of that game, each on its own', () => {
        const groups = groupReplays([
            meta('p2', { match: M1, gameNumber: 1, visibility: 'perspective:2' }),
            meta('p1', { match: M1, gameNumber: 1, visibility: 'perspective:1' }),
        ]);
        expect(groups).toHaveLength(1);
        expect(groups[0].rows.map((r) => r.meta.id)).toEqual(['p1', 'p2']);
        expect(groups[0].rows.map((r) => r.detail)).toEqual(['Game 1 · Player 1\'s view · Player 1 wins', 'Game 1 · Player 2\'s view · Player 1 wins']);
        expect(matchHeading(groups[0])).toBe('One game · several views');
    });

    it('leaves a file with no Match on its own, and says nothing of a game number without one', () => {
        const groups = groupReplays([meta('v', { visibility: 'full', result: 'Incomplete' }), meta('g', { gameNumber: 2 })]);
        expect(groups.map((g) => g.isMatch)).toEqual([false, false]);
        expect(groups.flatMap((g) => g.rows.map((r) => r.detail)).sort()).toEqual(['Full record · Incomplete', 'Player 1\'s view · Player 1 wins']);
    });

    it('marks a replay stored before 0.1 as a legacy pilot file that cannot be read', () => {
        const [group] = groupReplays([{ id: 'old', player1: 'A', player2: 'B', result: 'P1', savedAt: 5 }]);
        expect(group.rows[0]).toMatchObject({ legacy: true, detail: 'Legacy 1.0 pilot file: cannot be read' });
    });
});

describe('what a stored replay keeps from its header', () => {
    it('keeps Match and GameNumber from a real lobby game, and whose view the file is', () => {
        const p1 = storedMeta(openReal('p1').file.header, 7);
        const p2 = storedMeta(openReal('p2').file.header, 8);
        expect(p1).toMatchObject({ visibility: 'perspective:1', gameNumber: 1, result: 'P1', savedAt: 7 });
        expect(p1.match).toMatch(/^sha256:[0-9a-f]{64}$/);
        expect(p2.match).toBe(p1.match);
        const [group] = groupReplays([{ id: 'a', ...p1 }, { id: 'b', ...p2 }]);
        expect(group.rows.map((r) => r.detail)).toEqual(['Game 1 · Player 1\'s view · Player 1 wins', 'Game 1 · Player 2\'s view · Player 1 wins']);
    });

    it('keeps no match for a file that has none, and ids a replay by its own header and bytes', () => {
        const tiny = openVector('tiny.full').file.header;
        expect(storedMeta(tiny, 1)).not.toHaveProperty('match');
        expect(storedMeta(tiny, 1)).not.toHaveProperty('gameNumber');
        expect(idHeader(tiny)).toEqual({ p1: 'Player 1', p2: 'Player 2', date: '2026-11-03T12:00:00Z', result: 'Incomplete', p1Leader: 'SOR#005', p2Leader: 'SOR#010' });
    });
});
