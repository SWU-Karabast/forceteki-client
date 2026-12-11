import { DeckSource } from '../deckTypes';
import { DeckProviderBase, IStatusErrorOverride } from './core/DeckProviderBase';
import { DeckFetchErrorReason } from './core/types';

export class TcgbeaverDeckProvider extends DeckProviderBase {
    public override readonly source = DeckSource.TCGBeaver;
    public override readonly displayName = 'tcgbeaver.com';
    public override readonly hostNameMatch = 'tcgbeaver.com';
    public override readonly tagColor = '#6FB8CF';
    public override readonly hiddenFromPublicList = false;
    // Deck links in the form: https://www.tcgbeaver.com/api/play/karabast/${deckId} (an unguessable 43-char code)
    protected override readonly deckIdRegex = /tcgbeaver\.com\/api\/play\/karabast\/([A-Za-z0-9_-]{43})\/?$/;

    // TCG Beaver returns 404 for an unknown link, and for a public link once its deck has been unpublished.
    protected override readonly statusErrorOverrides: Partial<Record<number, IStatusErrorOverride>> = {
        404: {
            reason: DeckFetchErrorReason.Private,
            message: 'Deck not found. Copy the link again from the deck\'s Actions menu on tcgbeaver.com.',
        },
    };

    protected override buildApiUrl(deckId: string): string {
        return `https://www.tcgbeaver.com/api/play/karabast/${deckId}`;
    }
}
