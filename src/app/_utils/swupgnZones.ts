import { ZONES } from '@swupgn/format';

/**
 * Which zones are in play is the zone registry's own flag (SPEC §22.2, CR 4.9.1): the resource
 * row, both arenas and the base zone today. The viewer keeps no list of its own. A zone the
 * registry does not list is not in play.
 */
const IN_PLAY: ReadonlySet<string> = new Set(ZONES.filter((z) => z.inPlay === true).map((z) => z.name));

export const isInPlayZone = (zone: string | undefined): boolean => zone !== undefined && IN_PLAY.has(zone);
