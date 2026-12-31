/**
 * Whether anonymous players may play a best-of-three set, as the game server's `allowAnonymousBestOfThree` decides it:
 * only a local development server allows it, unless its `FORCE_BLOCK_BO3_ANON_LOCAL` is set. The client cannot read the
 * server's setting, so it assumes a development client talks to a development server and reads
 * `NEXT_PUBLIC_FORCE_BLOCK_BO3_ANON_LOCAL`, which should be set to match.
 */
export const isAnonymousBestOfThreeAllowed = (): boolean =>
    process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_FORCE_BLOCK_BO3_ANON_LOCAL !== 'true';
