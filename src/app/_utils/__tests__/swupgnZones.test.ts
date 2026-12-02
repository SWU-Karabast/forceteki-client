import { describe, it, expect } from 'vitest';
import { ZONES } from '@swupgn/format';
import { isInPlayZone } from '../swupgnZones';

describe('isInPlayZone', () => {
    it('is the zone registry\'s own flag for every zone it lists (SPEC §22.2)', () => {
        for (const z of ZONES) expect(isInPlayZone(z.name), z.name).toBe(z.inPlay);
        // What the registry says today, so a change to it is seen here.
        expect(ZONES.filter((z) => z.inPlay).map((z) => z.name).sort()).toEqual(['base', 'ground', 'resource', 'space']);
    });

    it('is false for a zone the registry does not list, and for no zone', () => {
        expect(isInPlayZone('limbo')).toBe(false);
        expect(isInPlayZone(undefined)).toBe(false);
        expect(isInPlayZone('constructor')).toBe(false);
    });
});
