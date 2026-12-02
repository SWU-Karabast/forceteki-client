import { describe, it, expect } from 'vitest';
import type { BlockRecord } from '@swupgn/format';
import { BLOCK_KINDS } from '@swupgn/format';
import { blockDetails, howWords, withDetails } from '../swupgnBlockWords';
import { seatName } from './files';

const block = (b: Partial<BlockRecord> & { kind: string }): BlockRecord => ({ t: 'block', id: 1, ...b }) as BlockRecord;

describe('howWords: the way something happened (SPEC §13.1, §22.4)', () => {
    it('has words for every value a registered kind\'s contract gives, but a deck block\'s end, which its line already says', () => {
        for (const kind of BLOCK_KINDS) {
            for (const value of kind.fields.how?.values ?? []) {
                const words = howWords(kind.name, value);
                expect(words, `${kind.name}/${value}`).toBeTruthy();
                // Words, not the bare value: a value this table lacks would come back as written.
                if (kind.name !== 'deck') expect(words, `${kind.name}/${value}`).not.toBe(value);
            }
        }
        expect(howWords('damage', 'combat')).toBe('combat damage');
        expect(howWords('play', 'smuggle')).toBe('with Smuggle');
        expect(howWords('defeat', 'unique')).toBe('by the uniqueness rule');
    });

    it('shows a value it does not know as the file writes it, made safe, and never drops it', () => {
        expect(howWords('damage', 'splash')).toBe('splash');
        expect(howWords('some-new-kind', 'sideways')).toBe('sideways');
        expect(howWords('play', 'combat')).toBe('combat');
        expect(howWords('play', 'a\u202Eb\nc')).toBe('ab c');
        expect(howWords('play', '__proto__')).toBe('__proto__');
        expect(howWords('constructor', 'x')).toBe('x');
    });

    it('is undefined for a block that carries none', () => {
        expect(howWords('play', undefined)).toBeUndefined();
        expect(howWords('play', '')).toBeUndefined();
        expect(howWords('play', 3)).toBeUndefined();
    });
});

describe('blockDetails: what a block says that its render line does not', () => {
    it('names the ability of an ability or a trigger block', () => {
        expect(blockDetails(block({ kind: 'trigger', p: 1, src: 5, text: 'When Played' }), seatName)).toEqual(['When Played']);
        expect(blockDetails(block({ kind: 'ability', p: 2, src: 5, text: 'Epic Action', ability: 'x/epic' }), seatName)).toEqual(['Epic Action']);
        // A choice's option and a chosen name are in the line already.
        expect(blockDetails(block({ kind: 'choice', p: 1, text: 'Top of the deck' }), seatName)).toEqual([]);
        expect(blockDetails(block({ kind: 'name', p: 1, src: 5, text: 'Wampa' }), seatName)).toEqual([]);
    });

    it('says who chose when it is not the seat that acted, and nothing when it is', () => {
        expect(blockDetails(block({ kind: 'defeat', p: 1, src: 5, targets: [7], how: 'effect', by: 2 }), seatName)).toEqual(['by an effect', 'Player 2 chose']);
        expect(blockDetails(block({ kind: 'damage', targets: [7], amount: 3, how: 'indirect', by: 2 }), seatName)).toEqual(['indirect damage', 'Player 2 chose']);
        expect(blockDetails(block({ kind: 'discard', p: 1, amount: 1, by: 1 }), seatName)).toEqual([]);
    });

    it('says who won a game and how it ended', () => {
        expect(blockDetails(block({ kind: 'gameEnd', p: 2, how: 'concede' }), seatName)).toEqual(['Player 2 wins', 'a player conceded']);
        expect(blockDetails(block({ kind: 'gameEnd' }), seatName)).toEqual([]);
    });

    it('does not repeat the end of a deck its line names, and never shows the opaque ability id', () => {
        expect(blockDetails(block({ kind: 'deck', p: 1, targets: [7], amount: 1, how: 'top' }), seatName)).toEqual([]);
        expect(blockDetails(block({ kind: 'deck', p: 1, targets: [7], amount: 1, how: 'middle' }), seatName)).toEqual(['middle']);
        expect(blockDetails(block({ kind: 'trigger', p: 1, src: 5, ability: 'secret-id/3' }), seatName)).toEqual([]);
    });

    it('adds the details to the end of a line, before its full stop', () => {
        expect(withDetails('1. Shield is defeated by New Tactics.', ['by an effect', 'Player 2 chose'])).toBe('1. Shield is defeated by New Tactics (by an effect; Player 2 chose).');
        expect(withDetails('1. Player 1 passes.', [])).toBe('1. Player 1 passes.');
        expect(withDetails('no stop', ['x'])).toBe('no stop (x)');
    });
});
