import { describe, it, expect } from 'vitest';
import { linkRefsFound, resolveStepRef, type StepIndex } from '../replayDeepLink';

// Four steps, seq 0 to 3.
const steps: StepIndex = { indexOfSeq: (seq) => (seq >= 0 && seq <= 3 ? seq : undefined) };

describe('resolveStepRef', () => {
    it('resolves a step seq to its frame', () => {
        expect(resolveStepRef(steps, '3')).toBe(3);
        expect(resolveStepRef(steps, 0)).toBe(0);
    });

    it('returns null for a seq no step has', () => {
        expect(resolveStepRef(steps, '4')).toBeNull();
        expect(resolveStepRef(steps, '99999999999999999999')).toBeNull();
    });

    it('returns null for anything that is not a step seq: a 1.0 record seq, a fraction, a sign', () => {
        expect(resolveStepRef(steps, 'R1.A.2u')).toBeNull();
        expect(resolveStepRef(steps, '1.5')).toBeNull();
        expect(resolveStepRef(steps, '-1')).toBeNull();
        expect(resolveStepRef(steps, '1e0')).toBeNull();
    });

    it('returns null for an empty or missing value', () => {
        expect(resolveStepRef(steps, '')).toBeNull();
        expect(resolveStepRef(steps, null)).toBeNull();
        expect(resolveStepRef(steps, undefined)).toBeNull();
    });
});

describe('linkRefsFound', () => {
    const header = { GameId: 'game-1' };

    it('matches when the link names this game and every ref is one of its steps', () => {
        expect(linkRefsFound('game-1', header, steps, ['2', null, undefined])).toBe(true);
        expect(linkRefsFound('game-1', header, steps, [null, '1', '3'])).toBe(true);
    });

    it('does not match another game, a link with no game, or a ref this file has no step for', () => {
        expect(linkRefsFound('game-2', header, steps, ['2'])).toBe(false);
        expect(linkRefsFound(null, header, steps, ['2'])).toBe(false);
        expect(linkRefsFound('game-1', header, steps, ['2', '9'])).toBe(false);
        expect(linkRefsFound('game-1', header, steps, ['R1.A.2u'])).toBe(false);
    });

    it('does not match a link that names no moment at all', () => {
        expect(linkRefsFound('game-1', header, steps, [null, '', undefined])).toBe(false);
    });
});
