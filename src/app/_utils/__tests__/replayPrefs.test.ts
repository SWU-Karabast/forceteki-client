import { describe, it, expect } from 'vitest';
import { readPrefs, DEFAULT_PREFS } from '../replayPrefs';

describe('replayPrefs', () => {
    it('round-trips', () => expect(readPrefs(JSON.stringify({ speed: 1.5, animate: false }))).toEqual({ speed: 1.5, animate: false }));
    it('falls back per field on junk', () => {
        expect(readPrefs(null)).toEqual(DEFAULT_PREFS);
        expect(readPrefs('{"speed":99,"animate":"no"}')).toEqual(DEFAULT_PREFS);
        expect(readPrefs('not json')).toEqual(DEFAULT_PREFS);
    });
    it('ignores the step unit an earlier viewer stored: a 0.1 file steps by step only', () => {
        expect(readPrefs(JSON.stringify({ speed: 2, stepBy: 'record', animate: true }))).toEqual({ speed: 2, animate: true });
    });
});
