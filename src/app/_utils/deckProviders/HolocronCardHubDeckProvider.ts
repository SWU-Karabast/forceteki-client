import { DeckSource } from '../deckTypes';
import { DeckProviderBase } from './core/DeckProviderBase';

export class HolocronCardHubDeckProvider extends DeckProviderBase {
    public override readonly source = DeckSource.HolocronCardHub;
    public override readonly displayName = 'holocroncardhub.com';
    // The English (.com) and German (.de) sites serve the same decks under the same ids.
    public override readonly hostNameMatch = 'holocroncardhub.';
    public override readonly tagColor = '#E8A94C';
    public override readonly hiddenFromPublicList = false;
    // Deck links in the form: https://holocroncardhub.com/decklist/${deckId}
    protected override readonly deckIdRegex = /holocroncardhub\.(?:com|de)\/decklist\/([a-z2-9]{8})(?:\/deck\.json)?\/?(?:[?#]|$)/;

    protected override buildApiUrl(deckId: string): string {
        return `https://holocroncardhub.com/decklist/${deckId}/deck.json`;
    }
}
