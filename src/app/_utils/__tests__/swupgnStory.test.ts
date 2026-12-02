import { describe, it, expect } from 'vitest';
import { parse, render, type SwuPgnFile, type SwuRecord } from '@swupgn/format';
import { buildStory, renderedLines, storyText, NO_CHANGE, OPENING } from '../swupgnStory';
import { blockDetails } from '../swupgnBlockWords';
import { openReplay } from '../swupgnOpen';
import { StepTimeline } from '../swupgnTimeline';
import { positiveFiles } from './vectors';
import { editedVectorText, openCurrent, openReal, openVector, seatName, withoutBlocks } from './files';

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

describe('what render leaves out: the ability\'s name, the way it happened, who chose', () => {
    it('adds nothing to a file whose blocks carry none of them: the lines are render\'s own', () => {
        const plain = positiveFiles.filter((name) => openVector(name).file.records.every((r) => r.t !== 'block' || blockDetails(r, seatName).length === 0));
        // real-game carries ability names, `how` and `by`, so it is not one of them.
        expect(plain).toContain('tiny.full');
        expect(plain).not.toContain('real-game.full');
        for (const name of plain) {
            const o = openVector(name);
            expect(renderedLines(o.file).join('\n'), name).toBe(render(o.file));
        }
    });

    it('puts each block\'s details on that block\'s own line, however the blocks nest', () => {
        // Each block in turn is given a kind render does not know, which render prints as written,
        // and a seat that chose. The line that shows the kind must be the line that says who chose.
        for (const name of positiveFiles.filter((n) => n.endsWith('.full'))) {
            const o = openVector(name);
            const at = o.file.records.map((r, i) => (r.t === 'block' ? i : -1)).filter((i) => i !== -1);
            // A file may have blocks with a `by` of their own: the edited block adds one line that says who chose.
            const before = renderedLines(o.file).filter((l) => l.includes('chose)')).length;
            for (const i of at) {
                const records = o.file.records.map((r, k): SwuRecord => (k === i && r.t === 'block' ? { ...r, kind: `zz${i}`, p: 1, by: 2 } : r));
                const lines = renderedLines({ ...o.file, records } as SwuPgnFile);
                const was = o.file.records[i] as { by?: unknown; p?: unknown };
                const had = was.by === 2 && was.p !== 2 ? 1 : 0;
                expect(lines.filter((l) => l.includes('chose)')), `${name} record ${i}`).toHaveLength(before + 1 - had);
                const own = lines.filter((l) => l.includes(`zz${i}`));
                expect(own, `${name} record ${i}`).toHaveLength(1);
                expect(own[0], `${name} record ${i}`).toContain('Player 2 chose)');
            }
        }
    });

    it('says how a card was defeated and who chose it, in the story, the caption and the text log', async () => {
        // tiny step 7: New Tactics defeats the Shield. The edit adds what the vector does not carry.
        const text = editedVectorText('tiny.full', [[
            '{"t":"block","id":22,"kind":"defeat","p":1,"src":6,"targets":[12],"parent":20}',
            '{"t":"block","id":22,"kind":"defeat","p":1,"src":6,"targets":[12],"parent":20,"by":2,"how":"effect"}',
        ]]);
        // The file is still one the viewer opens: the validator knows both fields.
        const o = await openReplay(text);
        const story = buildStory(o.file, o.timeline, seatName);
        const lines = story[7].lines.map((l) => l.text);
        expect(lines).toContain('Shield is defeated by New Tactics (by an effect; Player 2 chose).');
        expect(lines.filter((l) => l.includes('chose'))).toHaveLength(1);
        expect(storyText(o.file, o.timeline, story)).toContain('Shield is defeated by New Tactics (by an effect; Player 2 chose).');
        // Every other line of the game is render's own.
        const plain = render(parse(text)).split('\n');
        expect(renderedLines(o.file).filter((l, k) => l !== plain[k])).toHaveLength(1);
    });

    it('names the ability of an ability and a trigger block', async () => {
        const text = editedVectorText('effects-and-uses.full', [
            ['{"t":"block","id":14,"kind":"ability","p":1,"src":2,"targets":[7]}', '{"t":"block","id":14,"kind":"ability","p":1,"src":2,"targets":[7],"ability":"ahsoka-tano/action","text":"Action"}'],
            ['{"t":"block","id":20,"kind":"trigger","p":1,"src":6,"targets":[7],"parent":19}', '{"t":"block","id":20,"kind":"trigger","p":1,"src":6,"targets":[7],"parent":19,"ability":"sneak-attack/delayed","text":"Delayed effect"}'],
        ]);
        const o = await openReplay(text);
        const all = buildStory(o.file, o.timeline, seatName).flatMap((s) => s.lines.map((l) => l.text));
        expect(all.filter((l) => l.endsWith('(Action).'))).toHaveLength(1);
        expect(all.filter((l) => l.endsWith('(Delayed effect).'))).toHaveLength(1);
        expect(all.find((l) => l.endsWith('(Action).'))).toMatch(/^Player 1 uses Ahsoka Tano.*'s ability on /);
        // The opaque ability id is never shown.
        expect(all.join('\n')).not.toContain('ahsoka-tano/action');
    });

    it('still tells a block of a kind it does not know, and a plan and a blast block', () => {
        const o = openVector('tiny.full');
        const last = o.file.records.length - 1;
        const extra: SwuRecord[] = [
            { t: 'block', id: 9001, kind: 'plan', p: 1 } as SwuRecord,
            { t: 'block', id: 9002, kind: 'blast', p: 2 } as SwuRecord,
            { t: 'block', id: 9003, kind: 'x_orbit', p: 1, how: 'slowly' } as SwuRecord,
        ];
        const file: SwuPgnFile = { ...o.file, records: [...o.file.records.slice(0, last), ...extra, o.file.records[last]] };
        const lines = renderedLines(file);
        expect(lines.some((l) => l.endsWith('Player 1 takes the plan counter.'))).toBe(true);
        expect(lines.some((l) => l.endsWith('Player 2 takes the blast counter.'))).toBe(true);
        expect(lines.some((l) => l.endsWith('Player 1: x_orbit (slowly).'))).toBe(true);
    });
});

describe('buildStory: a real file of the current writer, from its boards', () => {
    const o = openCurrent('full');
    const story = buildStory(o.file, o.timeline, seatName);
    const textOf = (k: number): string[] => story[k].lines.map((l) => l.text);

    it('says a seat passed, which the board now states (g.lastPass)', () => {
        expect(o.timeline.at(6).board.entities.g.a.lastPass).toBe(2);
        expect(story[6].label).toBe('Player 2 passes');
        expect(story[17].label).toBe('Player 1 passes');
    });

    it('says which unit is attacking what while the board shows an attack being resolved', () => {
        expect(story[88].label).toBe('Luke Skywalker, Faithful Friend is attacking Player 2\'s base');
        expect(story[103].label).toBe('Darth Vader, Dark Lord of the Sith is attacking Luke Skywalker, Faithful Friend');
    });

    it('says what an effect does when it appears and when it ends', () => {
        expect(textOf(27)).toContain('A lasting effect appears (from Force Lightning): blank');
        expect(textOf(28)).toContain('A lasting effect ends (from Force Lightning): blank');
    });
});

describe('the token, plan and blast kinds in the story', () => {
    it('tells a token block in words, in every view of the game', () => {
        for (const view of ['full', 'p1', 'p2', 'public']) {
            const o = openVector(`tiny.${view}`);
            const lines = buildStory(o.file, o.timeline, seatName).flatMap((s) => s.lines.map((l) => l.text));
            expect(lines.filter((l) => l === 'Player 2 creates Shield with Trust Yourself.'), view).toHaveLength(1);
            // Never as a kind written out the way an unknown one is.
            expect(lines.some((l) => /: token\b/.test(l)), view).toBe(false);
        }
    });

    it('nests what a plan and a blast block cause under it, as its children', () => {
        const o = openVector('tiny.full');
        const last = o.file.records.length - 1;
        const extra: SwuRecord[] = [
            { t: 'block', id: 9001, kind: 'plan', p: 1 } as SwuRecord,
            { t: 'block', id: 9002, kind: 'draw', p: 1, amount: 1, parent: 9001 } as SwuRecord,
            { t: 'block', id: 9003, kind: 'blast', p: 2 } as SwuRecord,
            { t: 'block', id: 9004, kind: 'damage', p: 2, targets: ['p1'], amount: 1, parent: 9003 } as SwuRecord,
        ];
        const file: SwuPgnFile = { ...o.file, records: [...o.file.records.slice(0, last), ...extra, o.file.records[last]] };
        const lines = renderedLines(file);
        const plan = lines.findIndex((l) => l.endsWith('Player 1 takes the plan counter.'));
        const blast = lines.findIndex((l) => l.endsWith('Player 2 takes the blast counter.'));
        expect(plan).toBeGreaterThan(-1);
        expect(blast).toBeGreaterThan(plan);
        const indent = (l: string): number => l.length - l.trimStart().length;
        expect(indent(lines[plan + 1])).toBeGreaterThan(indent(lines[plan]));
        expect(lines[plan + 1]).toMatch(/Player 1 draws/);
        expect(indent(lines[blast + 1])).toBeGreaterThan(indent(lines[blast]));
        expect(lines[blast + 1]).toMatch(/damage/);
    });
});
