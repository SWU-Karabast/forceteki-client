import { describe, it, expect } from 'vitest';
import { BLOCK_KINDS, type BlockRecord, type Seat } from '@swupgn/format';
import { adaptBoard, type AdaptedCard, type SeatToPlayerId } from '../swupgnBoardAdapter';
import { diffBoards, changeLines } from '../swupgnChanges';
import { seatDeck } from '../swupgnDeck';
import { abilityNames, activeEffectRows, counterRows, effectNotesByEntity, ongoingEffectSummaries, spentAbilityRows } from '../swupgnEffects';
import { cardNames } from '../swupgnNames';
import { openReplay } from '../swupgnOpen';
import { buildStory, storyText } from '../swupgnStory';
import { stepTransitions } from '../replayTransitions';
import { keyMoments, madeCounts, recordedChoices, roundDigests, howCounts } from '../replayInsights';
import { editedVectorText, seatName } from './files';
import { vectorText } from './vectors';

// The `real-game` conformance vector: a whole game the engine played (7 rounds, 114 steps), with
// blocks, in all four profiles. The conformance suite checks each frame's board against its
// boards.jsonl; this file checks that everything the viewer draws and says from it works at
// every step, says every block kind in words, and names in a seat's or the public file no card
// that file does not hold.

const PROFILES = ['full', 'p1', 'p2', 'public'] as const;
const IDS: SeatToPlayerId = { 1: 'Player 1', 2: 'Player 2' };
const open = (profile: string) => openReplay(vectorText(`real-game.${profile}.swupgn`));
const blocksOf = (records: readonly unknown[]): BlockRecord[] => records.filter((r): r is BlockRecord => (r as { t?: unknown }).t === 'block');

/** Every word the viewer shows for a file, at every step: story, text log, review tabs, effects, decks, transitions and the board's cards. */
async function everythingShown(profile: string): Promise<{ steps: number; text: string }> {
    const { file, timeline } = await open(profile);
    const names = cardNames(file);
    const words = { names, seatName, abilityName: abilityNames(timeline) };
    const seatId: Record<Seat, string> = { 1: IDS[1], 2: IDS[2] };
    const out: string[] = [];
    const story = buildStory(file, timeline, seatName);
    out.push(storyText(file, timeline, story));
    out.push(JSON.stringify([recordedChoices(file, timeline, seatName), keyMoments(file, timeline, seatName), roundDigests(file, timeline, seatName), howCounts(timeline), madeCounts(timeline)]));
    for (let k = 0; k < timeline.length; k++) {
        const now = timeline.at(k);
        const board = now.board;
        out.push(JSON.stringify(adaptBoard(now, file, IDS)));
        out.push(JSON.stringify([activeEffectRows(board, words), counterRows(board, words), spentAbilityRows(board, words), ongoingEffectSummaries(board, seatId, words), [...effectNotesByEntity(board, words)]]));
        out.push(JSON.stringify([seatDeck(file, timeline, k, 1), seatDeck(file, timeline, k, 2)]));
        if (k > 0) {
            const before = timeline.at(k - 1);
            out.push(JSON.stringify(changeLines(diffBoards(before, now), before, now, { names, seatName })));
            out.push(JSON.stringify(stepTransitions(diffBoards(before, now), timeline.blocksOf(k), before, now)));
        }
        expect(story[k].lines.length, `${profile} step ${k}`).toBeGreaterThan(0);
    }
    return { steps: timeline.length, text: out.join('\n') };
}

describe('the real-game vector, in all four profiles', () => {
    it.each(PROFILES)('%s: opens, and every step draws and tells without error', async (profile) => {
        const { steps, text } = await everythingShown(profile);
        expect(steps).toBe(114);
        expect(text).not.toMatch(/undefined|NaN|\[object Object\]/);
    });

    it.each(PROFILES)('%s: says every block kind in words, never as the kind written', async (profile) => {
        const { file, timeline } = await open(profile);
        const kinds = [...new Set(blocksOf(file.records).map((b) => String(b.kind)))].sort();
        expect(kinds).toEqual([
            'ability', 'attack', 'capture', 'choice', 'damage', 'deck', 'defeat', 'deploy', 'discard', 'draw', 'exhaust', 'gameEnd', 'heal',
            'initiative', 'look', 'mulligan', 'name', 'pass', 'play', 'ready', 'regroup', 'rescue', 'resource', 'return', 'shuffle', 'trigger',
        ]);
        const registered = new Set(BLOCK_KINDS.map((k) => k.name));
        for (const kind of kinds) expect(registered.has(kind), kind).toBe(true);
        // `render` writes a kind it does not know as "Player 1: kind (...)". No line of this file is one.
        const lines = buildStory(file, timeline, seatName).flatMap((s) => s.lines.map((l) => l.text));
        for (const kind of kinds) {
            const asWritten = new RegExp(`^(?:[^:]+: )?${kind}(?: \\(|\\.|:)`);
            expect(lines.filter((l) => asWritten.test(l)), kind).toEqual([]);
        }
    });

    it.each(['p1', 'p2', 'public'] as const)('%s: names no card its CARDS section does not hold, but for the name a name block said aloud', async (profile) => {
        const full = await open('full');
        const { file } = await open(profile);
        const held = new Set(file.cards.map((c) => c.name));
        const hidden = full.file.cards.map((c) => c.name).filter((n) => !held.has(n));
        const said = blocksOf(file.records).filter((b) => b.kind === 'name' && typeof b.text === 'string').map((b) => b.text as string);
        let { text } = await everythingShown(profile);
        for (const name of said) text = text.split(`names \\"${name}\\"`).join('').split(`names "${name}"`).join('');
        for (const name of hidden) expect(text, `${profile} names ${name}`).not.toContain(name);
        // The game this file tells has cards that only one seat ever saw.
        if (profile !== 'p1') expect(hidden.length).toBeGreaterThan(0);
    });
});

describe('the real-game vector: what its blocks say', () => {
    it.each(PROFILES)('%s: the name said aloud, the seat chosen for the initiative and each option chosen', async (profile) => {
        const { file, timeline } = await open(profile);
        const story = buildStory(file, timeline, seatName);
        const at = (k: number) => story[k].lines.map((l) => l.text);
        // Round 5: Regional Governor names Open Fire, in every view (W-54).
        expect(at(66)).toContain('Player 2 names "Open Fire".');
        // Setup: a seat choice has targets ["p1"] and no text.
        expect(at(1)[0]).toBe('Player 1 chooses Player 1.');
        // Round 2: Leia's mode, and in round 7 each choice of Don't Get Cocky, in the words both seats were shown.
        expect(at(17)[0]).toBe('Player 1 chooses: Ready a friendly resource.');
        expect(at(106)[0]).toBe('Player 1 chooses: Stop revealing cards.');
        // A deck block with no targets: the cards a look showed are no entities when they go back (§22.4).
        expect(at(106)).toContain('3 cards go on the bottom of Player 1\'s deck by Don\'t Get Cocky.');
        const choices = recordedChoices(file, timeline, seatName)?.map((c) => c.text);
        expect(choices).toContain('Player 1 chooses (Leia Organa, Defiant Princess): “Ready a friendly resource”');
        // The text log puts each later choice under the block its parent is, with its step.
        expect(storyText(file, timeline, story)).toContain('   a. (step 17) Player 1 chooses: Ready a friendly resource.\n   b. (step 17) Player 1\'s Leia Organa, Defiant Princess triggers (When Played).');
    });

    it('files a line under the step of the line it is told under, when that line is a later step\'s', async () => {
        // Step 13: Snowtrooper Lieutenant is played; its When Played (step 14) makes the TIE attack (step 15), and the damage is under that attack.
        const { file, timeline } = await open('full');
        const story = buildStory(file, timeline, seatName);
        expect(story[13].lines).toEqual([{ text: 'Player 2 plays Snowtrooper Lieutenant for 2 resources.', depth: 0 }]);
        expect(story[14].lines).toEqual([{ text: 'Player 2\'s Snowtrooper Lieutenant triggers on TIE/ln Fighter (When Played).', depth: 0 }]);
        expect(story[15].lines).toEqual([
            { text: 'Player 2 attacks Chopper Base with TIE/ln Fighter using Snowtrooper Lieutenant.', depth: 0 },
            { text: '4 damage is dealt to Chopper Base by TIE/ln Fighter (combat damage).', depth: 1 },
        ]);
    });

    it('shows the keywords a resource carries in the file of the seat that sees it: Smuggler\'s Aid has smuggle', async () => {
        for (const profile of ['full', 'p1'] as const) {
            const { file, timeline } = await open(profile);
            const state = adaptBoard(timeline.at(3), file, IDS);
            const aid = (state.players['Player 1'].cardPiles.resources as AdaptedCard[]).find((c) => c.name === 'Smuggler\'s Aid');
            expect(aid?.keywords, profile).toEqual(['smuggle']);
            expect(aid?.fileFacts, profile).toBe('Keywords: smuggle · Traits: supply');
        }
    });
});

describe('a block whose card had left the board (W-72), and a deck block that names some of its cards', () => {
    // The vector writes no such block: these lines are rewritten. A trigger, a ready and a name
    // lose their src, and the deck block names one of the three cards it puts back.
    const text = editedVectorText('real-game.full', [
        ['{"t":"remove","e":50}', '{"t":"set","e":50,"a":{"pos":0}}'],
        ['{"t":"block","id":171,"kind":"deck","p":1,"src":40,"amount":3,"how":"bottom","parent":160}', '{"t":"block","id":171,"kind":"deck","p":1,"src":40,"targets":[50],"amount":3,"how":"bottom","parent":160}\n{"t":"remove","e":50}'],
        ['{"t":"block","id":86,"kind":"trigger","p":2,"src":23,"parent":85,"ability":"superlaser-technician_triggered_0","text":"When Defeated"}', '{"t":"block","id":86,"kind":"trigger","p":2,"parent":85,"ability":"superlaser-technician_triggered_0","text":"When Defeated"}'],
        ['{"t":"block","id":88,"kind":"ready","p":2,"src":23,"targets":[23],"parent":86}', '{"t":"block","id":88,"kind":"ready","p":2,"targets":[23],"parent":86}'],
        ['{"t":"block","id":110,"kind":"name","p":2,"src":32,"parent":109,"text":"Open Fire"}', '{"t":"block","id":110,"kind":"name","p":2,"parent":109,"text":"Open Fire"}'],
    ]);

    it('names the card from the block its parent leads to, under that parent, and never leaves a blank', async () => {
        const { file, timeline, warnings } = await openReplay(text);
        expect(warnings).toEqual([]);
        const story = buildStory(file, timeline, seatName);
        // The trigger's parent is the defeat that named the Technician; the ready's parent is the trigger.
        expect(story[52].lines).toEqual([
            { text: 'Player 2 resolves a triggered ability (Superlaser Technician, which had left the board; When Defeated).', depth: 0 },
            { text: 'Player 2 resources Superlaser Technician.', depth: 1 },
            { text: 'Superlaser Technician is readied (by Superlaser Technician, which had left the board).', depth: 1 },
        ]);
        // The name's parent is the play of Regional Governor.
        expect(story[66].lines[0].text).toBe('Player 2 names "Open Fire" (by Regional Governor, which had left the board).');
        expect(storyText(file, timeline, story)).not.toMatch(/ by \.|'s triggers|\(\)/);
    });

    it('counts the cards a deck block puts back from its amount, and names only its targets', async () => {
        const { file, timeline } = await openReplay(text);
        const story = buildStory(file, timeline, seatName);
        expect(story[106].lines.map((l) => l.text)).toContain('Battlefield Marine goes on the bottom of Player 1\'s deck by Don\'t Get Cocky (3 cards in all).');
    });
});
