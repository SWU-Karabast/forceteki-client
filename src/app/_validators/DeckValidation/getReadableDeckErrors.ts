import { CardPool, CardPoolLabels, FormatLabels, SwuGameFormat } from '@/app/_constants/constants';
import {
    DecklistLocation,
    DeckValidationFailureReason,
    IDeckValidationFailures,
    IllegalInFormatReason
} from '@/app/_validators/DeckValidation/DeckValidationTypes';

function locationToMessage(location: DecklistLocation): string {
    switch (location) {
        case DecklistLocation.Leader:
            return '"leader"';
        case DecklistLocation.Base:
            return '"base"';
        case DecklistLocation.Deck:
            return '"deck" or "sideboard"';
        default:
            return `<error unknown location '${location}'>`;
    }
}

function illegalReasonToSuffix(reason?: IllegalInFormatReason): string {
    switch (reason) {
        case IllegalInFormatReason.NotLegalInFormat:
            return ' (set is not legal in this format)';
        case IllegalInFormatReason.Suspended:
            return ' (card is suspended)';
        case IllegalInFormatReason.UnknownSet:
            return ' (unrecognized set code)';
        default:
            return '';
    }
}

export function getReadableDeckErrors(
    failures: IDeckValidationFailures,
    format?: SwuGameFormat,
    cardPool?: CardPool
): string[] {
    const messages: string[] = [];
    const formatString = format ? FormatLabels[format] : 'the selected format';
    const cardPoolString = cardPool ? `"${CardPoolLabels[cardPool]}" card pool` : 'the selected card pool';
    const twinSunsString = FormatLabels[SwuGameFormat.FauxSuns];

    // A deck with the wrong number of leaders was most likely built for another format. Say so, and leave out the errors
    // that follow from it, such as the deck size and the number of copies.
    if (failures[DeckValidationFailureReason.TooManyLeaders]) {
        return [`This deck has two leaders, so it is a Twin Suns deck. Use it in a ${twinSunsString} lobby, or choose a deck with one leader for ${formatString}.`];
    }

    // The deck may still have two leaders: the server only finds the second where SWUDB puts it (`secondleader`).
    if (failures[DeckValidationFailureReason.MissingSecondLeader]) {
        return [`We couldn't find two leaders in this deck. ${formatString} needs a deck with two leaders. If your deck has two, its deckbuilder may be exporting them in a format we don't support yet.`];
    }

    // Simple booleans (e.g., InvalidDeckData, DuplicateLeaders)
    if (failures[DeckValidationFailureReason.InvalidDeckData]) {
        messages.push('Deck is invalid or missing required fields.');
    }
    if(failures[DeckValidationFailureReason.DeckSetToPrivate]) {
        messages.push('The deck is set to private. Change the deck to unlisted or public.');
    }
    if (failures[DeckValidationFailureReason.DuplicateLeaders]) {
        messages.push(`The two leaders are the same card, but ${formatString} requires them to be different.`);
    }
    if (failures[DeckValidationFailureReason.MixedAlignmentLeaders]) {
        messages.push('Decks cannot pair a Heroism leader with a Villainy leader.');
    }

    // Object-like errors (MinDecklistSizeNotMet, etc.)
    if (failures[DeckValidationFailureReason.MinDecklistSizeNotMet]) {
        const { minDecklistSize, actualDecklistSize } =
            failures[DeckValidationFailureReason.MinDecklistSizeNotMet]!;
        messages.push(
            `Minimum count for main deck + sideboard is ${minDecklistSize} in ${formatString}, this deck only has ${actualDecklistSize} cards.`
        );
    }

    if (failures[DeckValidationFailureReason.MinMainboardSizeNotMet]) {
        const { minBoardedSize, actualBoardedSize } =
            failures[DeckValidationFailureReason.MinMainboardSizeNotMet]!;
        messages.push(
            `Your main deck must have at least ${minBoardedSize} cards in ${formatString}, but currently has ${actualBoardedSize}.`
        );
    }

    if (failures[DeckValidationFailureReason.MaxSideboardSizeExceeded]) {
        const { maxSideboardSize, actualSideboardSize } =
            failures[DeckValidationFailureReason.MaxSideboardSizeExceeded]!;
        messages.push(
            `Sideboard can have at most ${maxSideboardSize} cards in ${formatString}, but the current sideboard has ${actualSideboardSize}.`
        );
    }

    // Arrays (UnknownCardId, TooManyCopiesOfCard, IllegalInFormat, InvalidDecklistLocation)
    const unknownIdList = failures[DeckValidationFailureReason.UnknownCardId] ?? [];
    if (unknownIdList.length > 0) {
        unknownIdList.forEach(({ id }) => {
            messages.push(`Card with ID "${id}" is unknown or doesn't exist yet is contained in the deck.`);
        });
    }

    const illegalInFormatList =
        failures[DeckValidationFailureReason.IllegalInFormat] ?? [];
    if (illegalInFormatList.length > 0) {
        // This error can get very long if the player has a deck from entirely the wrong card pool, so we summarize if there are a lot of offending cards
        if (illegalInFormatList.length > 10) {
            messages.push(
                `Deck contains ${illegalInFormatList.length} cards that are illegal in ${formatString} with ${cardPoolString}, including the following:`
            );

            // Add a truncated list of offending cards for more context (up to 10)
            illegalInFormatList.slice(0, 10).forEach(({ name, id, reason }) => {
                messages.push(`- "${name}" (set: ${id.toUpperCase()})${illegalReasonToSuffix(reason)}`);
            });
        } else {
            illegalInFormatList.forEach(({ name, id, reason }) => {
                messages.push(
                    `Card "${name}" (set: ${id.toUpperCase()}) is illegal in ${formatString} with ${cardPoolString}${illegalReasonToSuffix(reason)}.`
                );
            });
        }
    }

    const tooManyCopiesList =
        failures[DeckValidationFailureReason.TooManyCopiesOfCard] ?? [];
    if (tooManyCopiesList.length > 0) {
        tooManyCopiesList.forEach(({ card, maxCopies, actualCopies }) => {
            messages.push(
                `Card "${card.name}" (id: ${card.id.toUpperCase()}) exceeds the maximum copies allowed (${maxCopies}). The deck contains ${actualCopies}.`
            );
        });
    }

    const invalidDecklistLocationList =
        failures[DeckValidationFailureReason.InvalidDecklistLocation] ?? [];
    if (invalidDecklistLocationList.length > 0) {
        invalidDecklistLocationList.forEach(({ card, location }) => {
            messages.push(
                `Card "${card.name}" (id: ${card.id.toUpperCase()}) is not legal in the ${locationToMessage(location)} part of the decklist.`
            );
        });
    }

    return messages;
}