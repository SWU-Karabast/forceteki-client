import { DeckValidationFailureReason, IDeckValidationFailures } from '@/app/_validators/DeckValidation/DeckValidationTypes';

/** Shown when a deck has an error from {@link sideboardingErrors}, which the player mends by moving cards. */
export const sideboardingErrorText = 'Sideboarding restrictions not met';

/**
 * The deck errors that moving cards between the deck and the sideboard in the lobby makes and mends. The server starts no
 * game with a deck that has one, and refuses its player's ready status.
 */
const sideboardingErrors: string[] = [
    DeckValidationFailureReason.MinMainboardSizeNotMet,
    DeckValidationFailureReason.MaxSideboardSizeExceeded,
];

export const hasSideboardingError = (deckErrors?: IDeckValidationFailures | null): boolean =>
    Object.keys(deckErrors ?? {}).some((reason) => sideboardingErrors.includes(reason));

/** Whether the deck has an error that moving cards between the deck and the sideboard cannot mend. */
export const hasNonSideboardingError = (deckErrors?: IDeckValidationFailures | null): boolean =>
    Object.keys(deckErrors ?? {}).some((reason) => !sideboardingErrors.includes(reason));
