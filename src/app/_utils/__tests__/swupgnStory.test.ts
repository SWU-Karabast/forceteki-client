import { describe, it, expect } from 'vitest';
import { render } from '@swupgn/format';
import { buildStory, storyText, NO_CHANGE, OPENING } from '../swupgnStory';
import { StepTimeline } from '../swupgnTimeline';
import { positiveFiles } from './vectors';
import { openReal, openVector, seatName, withoutBlocks } from './files';

describe('buildStory: a file with blocks', () => {
    it('tells each step in the SDK\'s own words, read back from render', () => {
        const o = openVector('tiny.full');
        const story = buildStory(o.file, o.timeline, seatName);
        expect(story).toHaveLength(o.timeline.length);
        expect(story[3]).toMatchObject({ index: 3, source: 'blocks', label: 'Player 1 plays Battlefield Marine.', extra: 0, turn: 1 });
        expect(story[4].lines).toEqual([
            { text: 'Player 2 plays Bodhi Rook, Imperial Defector.', depth: 0 },
            { text: 'Player 2\'s Bodhi Rook, Imperial Defector triggers.', depth: 1 },
            { text: 'Player 2 looks at New Tactics and Rebel Assault.', depth: 2 },
            { text: 'Player 1 discards Rebel Assault.', depth: 2 },
        ]);
        // Setup: two shuffles and two draws are four top-level lines; the caption shows one and counts the rest.
        expect(story[0]).toMatchObject({ source: 'blocks', extra: 3 });
        expect(story[0].turn).toBeUndefined();
    });

    it('puts every line of the SDK\'s render under the step it belongs to, for every vector', () => {
        for (const name of positiveFiles) {
            const o = openVector(name);
            const story = buildStory(o.file, o.timeline, seatName);
            for (let k = 0; k < o.timeline.length; k++) {
                const blocks = o.timeline.blocksOf(k);
                if (blocks.length === 0) {
                    expect(story[k].source, `${name} step ${k}`).toBe('boards');
                    continue;
                }
                expect(story[k].source, `${name} step ${k}`).toBe('blocks');
                // A block whose parent is in an earlier step is still told under its own step.
                expect(story[k].lines, `${name} step ${k}`).toHaveLength(blocks.length);
            }
            const told = story.filter((s) => s.source === 'blocks').reduce((n, s) => n + s.lines.length, 0);
            const rendered = render(o.file).split('\n').filter((l) => /^\s*(\d+|[a-z]+)\. /.test(l)).length;
            expect(told, name).toBe(rendered);
        }
    });

    it('falls back to the board for a step no block was written in', () => {
        const o = openVector('effects-and-uses.full');
        const story = buildStory(o.file, o.timeline, seatName);
        const bare = story.filter((s) => s.source === 'boards');
        for (const s of bare) expect(o.timeline.blocksOf(s.index)).toEqual([]);
    });

    it('cannot be made to file a line under another step by text in the file', () => {
        const o = openVector('tiny.full');
        const file = {
            ...o.file,
            cards: o.file.cards.map((c) => (c.id === 'SOR#095' ? { ...c, name: 'Marine\nStep 9\n1. Forged line' } : c)),
            records: o.file.records.map((r) => (r.t === 'block' && r.kind === 'choice' ? { ...r, text: 'Top\nStep 2\n1. forged' } : r)),
        };
        const story = buildStory(file, new StepTimeline(file), seatName);
        const clean = buildStory(o.file, o.timeline, seatName);
        expect(story.map((s) => s.lines.length)).toEqual(clean.map((s) => s.lines.length));
        expect(story[3].label).toBe('Player 1 plays Marine Step 9 1. Forged line.');
    });
});

describe('buildStory: a file with no blocks', () => {
    it('tells every step from the boards, and says so in the text log', () => {
        const o = openReal('full');
        const story = buildStory(o.file, o.timeline, seatName);
        expect(story.every((s) => s.source === 'boards')).toBe(true);
        expect(story[0]).toMatchObject({ label: OPENING, lines: [{ text: OPENING, depth: 0 }] });
        expect(story[83]).toMatchObject({ label: 'Smuggling Compartment: Player 2\'s space arena → Player 2\'s discard pile', extra: 3, turn: 2 });
        // A decision that changed nothing on the board is a step all the same.
        expect(story[7]).toMatchObject({ label: NO_CHANGE, extra: 0, lines: [{ text: NO_CHANGE, depth: 0 }] });
        const text = storyText(o.file, o.timeline, story);
        expect(text.split('\n')[0]).toMatch(/records the board at each step and no story/);
        expect(text).toContain('=== Round 8 ===\nStep 77 (Round 8, Action Phase)\n1. The Ghost, Spectre Home Base: Player 1\'s hand → Player 1\'s resource row');
        expect(text.endsWith('\n')).toBe(true);
    });

    it('a step whose only change is the turn passing reads as no change, not as a move', () => {
        const o = withoutBlocks(openVector('tiny.full'));
        const story = buildStory(o.file, o.timeline, seatName);
        expect(story.every((s) => s.source === 'boards')).toBe(true);
        // Step 5: Player 1 passes. The board shows only whose turn it is.
        expect(story[5]).toMatchObject({ label: NO_CHANGE, extra: 0, lines: [{ text: 'Player 2 to act', depth: 0 }] });
        expect(story[3].label).toBe('Battlefield Marine: Player 1\'s hand → Player 1\'s ground arena');
    });

    it('tells a perspective file with only what that file holds', () => {
        const full = buildStory(openReal('full').file, openReal('full').timeline, seatName);
        const p2 = openReal('p2');
        const story = buildStory(p2.file, p2.timeline, seatName);
        expect(story).toHaveLength(full.length);
        const names = new Set(p2.file.cards.map((c) => c.name));
        // Every card name the full story tells that the seat-2 file does not list is absent from the seat-2 story.
        const hidden = openReal('full').file.cards.map((c) => c.name).filter((n) => !names.has(n));
        const told = story.flatMap((s) => s.lines.map((l) => l.text)).join('\n');
        for (const name of hidden) expect(told).not.toContain(name);
    });
});

describe('storyText: a file with blocks', () => {
    it('is the SDK\'s render, untouched', () => {
        const o = openVector('hand-loss-x.full');
        expect(storyText(o.file, o.timeline, buildStory(o.file, o.timeline, seatName))).toBe(render(o.file));
    });
});
