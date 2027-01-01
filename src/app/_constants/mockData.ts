import { IAnnouncement, IArticle } from '@/app/_components/HomePage/HomePageTypes';

export const playerMatches = [
    {
        player1: {
            playerImage: 'leaders/iden.webp',
            hexagonColors: ['#4689E1', '#454545', '#298F4A'],
        },
        player2: {
            playerImage: 'leaders/boba.webp',
            hexagonColors: ['#F7B440', '#454545', '#298F4A'],
        },
    },
    {
        player1: {
            playerImage: 'leaders/han.webp',
            hexagonColors: ['#F7B440', '#FAFADB', '#F7B440'],
        },
        player2: {
            playerImage: 'leaders/leia.webp',
            hexagonColors: ['#298F4A', '#FAFADB', '#C82134'],
        },
    },
    {
        player1: {
            playerImage: 'leaders/luke.webp',
            hexagonColors: ['#4689E1', '#FAFADB', '#4689E1'],
        },
        player2: {
            playerImage: 'leaders/palpatine.webp',
            hexagonColors: ['#298F4A', '#454545', '#3357FF'],
        },
    },
    {
        player1: {
            playerImage: 'leaders/sabine.webp',
            hexagonColors: ['#C82134', '#FAFADB', '#298F4A'],
        },
        player2: {
            playerImage: 'leaders/vader.webp',
            hexagonColors: ['#C82134', '#454545', '#298F4A'],
        },
    },
    {
        player1: {
            playerImage: 'leaders/leia.webp',
            hexagonColors: ['#298F4A', '#FAFADB', '#FF3357'],
        },
        player2: {
            playerImage: 'leaders/luke.webp',
            hexagonColors: ['#4689E1', '#FAFADB', '#298F4A'],
        },
    },
    {
        player1: {
            playerImage: 'leaders/boba.webp',
            hexagonColors: ['#F7B440', '#454545', '#F7B440'],
        },
        player2: {
            playerImage: 'leaders/iden.webp',
            hexagonColors: ['#4689E1', '#454545', '#298F4A'],
        },
    },
    {
        player1: {
            playerImage: 'leaders/leia.webp',
            hexagonColors: ['#298F4A', '#FAFADB', '#298F4A'],
        },
        player2: {
            playerImage: 'leaders/boba.webp',
            hexagonColors: ['#F7B440', '#454545', '#298F4A'],
        },
    },
    {
        player1: {
            playerImage: 'leaders/sabine.webp',
            hexagonColors: ['#C82134', '#FAFADB', '#F7B440'],
        },
        player2: {
            playerImage: 'leaders/boba.webp',
            hexagonColors: ['#F7B440', '#454545', '#F7B440'],
        },
    },
];

export const articles: IArticle[] = [
    {
        title: 'Introducing 1v1 Twin Suns',
        content: `
        <p><strong>1v1 Twin Suns</strong> is now available to everyone. It is a <strong>1v1 format</strong>: one player against another.</p>

        <ul>
            <li>Decks follow Twin Suns deckbuilding rules</li>
            <li>The <strong>Plan</strong> and <strong>Blast</strong> counters are added to the game</li>
            <li>All cards are available</li>
        </ul>

        <p>To play, open the <em>Create Lobby</em> tab and choose <em>1v1 Twin Suns</em> as the format.</p>

        <p>Join our <a target="_blank" href="https://discord.gg/hKRaqHND4v" style="color:lightblue;">Discord</a> with any questions or feedback.</p>

        <p style="margin-bottom:0;"><strong>Note:</strong> 4 player Twin Suns is not yet supported.</p><p></p>
	  `,
        date: '1/1/27',
        image: '/1v1-twin-suns.webp',
        imageAlt: '1v1 Twin Suns key art: Captain Rex and Ahsoka Tano facing Savage Opress and Darth Maul',
    },
    {
        title: 'Icons Joins Premier',
        content: `
        <p>Icons 2027 Edition cards are now legal in the <strong>Premier</strong> format. Decks that include Icons cards no longer need the Next Set Preview card pool.</p>

        <p style="margin-bottom:0;">Join our <a target="_blank" href="https://discord.gg/hKRaqHND4v" style="color:lightblue;">Discord</a> with any questions or feedback.</p><p></p>
	  `,
        date: '11/23/26',
        image: '/icons-preview.webp',
        imageAlt: 'Icons 2027 Edition key art: Kylo Ren and Rey dueling with lightsabers',
        imagePosition: 'center 40%',
    },
    {
        title: 'Homeworlds Suspensions: A Brightening Reality',
        content: `
        <p>In line with the recent suspension announcement, the following cards are suspended in the <strong>Premier</strong> format, effective immediately:</p>

        <ul>
            <li>Chimaera, A Frightening Reality</li>
            <li>Koska Reeves, Warrior of Mandalore</li>
            <li>Neel, The Cutest Boy</li>
            <li>Aggressive Negotiations</li>
        </ul>

        <p style="margin-bottom:0;">Decks that include a suspended card can no longer be used in Premier. Join our <a target="_blank" href="https://discord.gg/hKRaqHND4v" style="color:lightblue;">Discord</a> with any questions. Have fun in the new meta!</p><p></p>
	  `,
        date: '11/9/26',
        image: '/homeworlds-suspension.webp',
        imageAlt: 'Suspended immediately: Chimaera, Koska Reeves, Neel and Aggressive Negotiations',
        imagePosition: 'center top',
    },
];

export const announcement: IAnnouncement = {
    key:'introduce1v1TwinSuns',
    title: 'Introducing 1v1 Twin Suns',
    content:`
    <p>A new way to play is now available to everyone: <strong>1v1 Twin Suns</strong>. Note that this is a <strong>1v1 format</strong>: one player against another.</p>

    <p>
    <ul>
        <li>Decks follow Twin Suns deckbuilding rules</li>
        <li>The <strong>Plan</strong> and <strong>Blast</strong> counters are added to the game</li>
        <li>All cards are available</li>
    </ul>
    </p>

    <p><strong>How to play:</strong> Open the <em>Create Lobby</em> tab, choose <em>1v1 Twin Suns</em> as the format, and play in a public or private lobby.</p>

    <p>Join our <a target="_blank" href="https://discord.gg/hKRaqHND4v" style="color:lightblue;">Discord</a> with any questions or feedback.</p>

    <p style="margin-bottom:0;"><strong>Note:</strong> 4 player Twin Suns is not yet supported.</p>`,
    endDate: '2027-01-31', // The date should be year-month-day
    image: '/1v1-twin-suns.webp',
    imageAlt: '1v1 Twin Suns key art: Captain Rex and Ahsoka Tano facing Savage Opress and Darth Maul',
}
