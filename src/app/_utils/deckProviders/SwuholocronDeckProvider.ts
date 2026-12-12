import { DeckSource } from '../deckTypes';
import { DeckProviderBase, IStatusErrorOverride } from './core/DeckProviderBase';
import { DeckFetchErrorReason } from './core/types';

export class SwuholocronDeckProvider extends DeckProviderBase {
    public override readonly source = DeckSource.SWUHolocron;
    public override readonly displayName = 'swuholocron.com';
    public override readonly hostNameMatch = 'swuholocron.com';
    public override readonly tagColor = '#38BDF8';
    public override readonly hiddenFromPublicList = false;
    // Deck links in the form: https://swuholocron.com/deck/${deckId}
    protected override readonly deckIdRegex = /swuholocron\.com\/deck\/([A-Za-z0-9_-]{6,64})(?:\.json)?\/?(?:[?#]|$)/;

    // SWU Holocron returns 404 when a deck does not exist or is set to Private.
    protected override readonly statusErrorOverrides: Partial<Record<number, IStatusErrorOverride>> = {
        404: {
            reason: DeckFetchErrorReason.Private,
            message: 'Deck not found. Make sure the deck is set to Public on swuholocron.com.',
        },
    };

    protected override buildApiUrl(deckId: string): string {
        return `https://swuholocron.com/api/public/deck/${deckId}`;
    }
}
