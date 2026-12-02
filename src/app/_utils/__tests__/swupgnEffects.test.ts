import { describe, it, expect } from 'vitest';
import { parse, type Board } from '@swupgn/format';
import { redact } from '@swupgn/format/writer';
import { abilityNames, activeEffectRows, counterRows, durationWords, effectNotesByEntity, ongoingEffectSummaries, spentAbilityRows } from '../swupgnEffects';
import { changeLines, diffBoards } from '../swupgnChanges';
import { fileNotes } from '../swupgnFileNotes';
import { cardNames } from '../swupgnNames';
import { StepTimeline } from '../swupgnTimeline';
import { editedVectorText, openCurrent, openReal, openText, openVector, seatName, type Opened } from './files';

const ctxOf = (o: Opened) => ({ names: cardNames(o.file), seatName });
const IDS = { 1: 'Player 1', 2: 'Player 2' } as const;

describe('active effects', () => {
    const fx = openVector('effects-and-uses.full');
    const withEffects = (o: Opened): number => {
        for (let k = 0; k < o.timeline.length; k++) if (activeEffectRows(o.timeline.at(k).board, ctxOf(o)).length === 2) return k;
        return -1;
    };

    it('lists each effect entity: its source, its words when the file has them, what it is on and for how long', () => {
        const k = withEffects(fx);
        expect(k).toBeGreaterThan(0);
        const rows = activeEffectRows(fx.timeline.at(k).board, ctxOf(fx)).map((r) => r.text);
        expect(rows).toEqual([
            'Sneak Attack: At the start of the regroup phase, defeat it. — on Liberated Slaves, at a later time',
            'Ahsoka Tano, Fighting For Peace: Sentinel for this phase. — on Liberated Slaves, for this phase',
        ]);
    });

    it('marks the unit an effect applies to with that effect\'s line', () => {
        const k = withEffects(fx);
        const board = fx.timeline.at(k).board;
        const notes = effectNotesByEntity(board, ctxOf(fx));
        expect(notes.size).toBe(1);
        const [target, lines] = [...notes][0];
        expect(board.entities[target].card).toBeDefined();
        expect(lines).toHaveLength(2);
    });

    it('hands the live trays one summary per effect with a card source, and none when the board has none ([W-31])', () => {
        const k = withEffects(fx);
        const summaries = ongoingEffectSummaries(fx.timeline.at(k).board, IDS, ctxOf(fx));
        expect(summaries).toHaveLength(2);
        expect(summaries?.[0].source).toMatchObject({ sourceTitle: 'Sneak Attack', controllerId: 'Player 1', effectDescription: 'At the start of the regroup phase, defeat it.' });
        expect(ongoingEffectSummaries(fx.timeline.at(0).board, IDS, ctxOf(fx))).toEqual([]);
    });

    it('words a real game\'s effects, which carry no text, from source, target and duration alone', () => {
        const real = openReal('full');
        const all = new Set<string>();
        for (let k = 0; k < real.timeline.length; k++) for (const r of activeEffectRows(real.timeline.at(k).board, ctxOf(real))) all.add(r.text);
        expect([...all]).toHaveLength(2);
        for (const text of all) expect(text).toMatch(/^An effect of .+ — on .+, for this phase$/);
    });

    it('words every registered duration, and shows another as written', () => {
        expect(durationWords('attack', undefined)).toBe('for this attack');
        expect(durationWords('whileSourceInPlay', undefined)).toBe('while its source is in play');
        expect(durationWords('until', 'the end of the round')).toBe('until the end of the round');
        expect(durationWords('until', undefined)).toBe('until a condition is met');
        expect(durationWords('constructor', undefined)).toBe('constructor');
        expect(durationWords(undefined, undefined)).toBe('');
    });

    it('lists a limited ability only once it is used up', () => {
        const spent = (k: number) => spentAbilityRows(fx.timeline.at(k).board, ctxOf(fx));
        // Mystic Monastery: used 1 of 3, then 2 of 3. Never spent in this game.
        for (let k = 0; k < fx.timeline.length; k++) expect(spent(k)).toEqual([]);
        const o = openVector('tiny.full');
        const file = { ...o.file, records: [...o.file.records.slice(0, 4), { t: 'set' as const, e: 1, a: { abilityUses: [{ ability: 'x', seat: 1, count: 1, per: 'round', max: 1 }] } }, { t: 'step' as const, seq: 0 }] };
        const one = { file, timeline: new StepTimeline(file) };
        expect(spentAbilityRows(one.timeline.at(0).board, ctxOf(one))).toEqual([{ key: '1:0', seat: 1, text: 'Player 1\'s base: ability used 1 of 1 for this round' }]);
    });
});

describe('fileNotes', () => {
    it('says nothing of a full file with a story, the order of its cards and a named build', () => {
        const o = openVector('zone-order.full');
        expect(fileNotes(o.file, o.timeline, [])).toEqual([]);
    });

    it('says so when a file does not record the order of its cards', () => {
        const o = openVector('tiny.full');
        const notes = fileNotes(o.file, o.timeline, []);
        expect(notes).toHaveLength(1);
        expect(notes[0]).toMatchObject({ severity: 'info' });
        expect(notes[0].text).toMatch(/does not record the order of the cards in a row or a pile/);
        // A view that holds places for some zones and none for a hidden hand records the order.
        for (const profile of ['p1', 'p2', 'public']) {
            const v = openVector(`zone-order.${profile}`);
            expect(fileNotes(v.file, v.timeline, []).some((n) => /does not record the order/.test(n.text))).toBe(false);
        }
    });

    it('says whose view a file is, and that a file with no blocks tells no story', () => {
        const real = openReal('p2');
        const notes = fileNotes(real.file, real.timeline, []);
        // This game was written before the writer recorded `pos`.
        expect(notes.map((n) => n.severity)).toEqual(['info', 'info', 'info']);
        expect(notes[0].text).toMatch(/^Player 2's view: the file holds only what that seat could know/);
        expect(notes[0].text).toMatch(/does not say where in the hand it sits/);
        expect(notes[1].text).toMatch(/does not record the order of the cards/);
        expect(notes[2].text).toMatch(/records the board at each step and no story/);
        expect(fileNotes(openReal('public').file, openReal('public').timeline, [])[0].text).toMatch(/^Public view/);
    });

    it('warns of what the header and the validator report, never showing a message from the file', () => {
        const o = openVector('tiny.full');
        const file = { ...o.file, header: { ...o.file.header, Engine: 'forceteki@abc123-dirty', WriterErrors: '2', Undos: '1' } };
        const notes = fileNotes(file, o.timeline, [
            { code: 'writer-errors', severity: 'warning', line: 3, message: 'SECRET' },
            { code: 'unknown-type', severity: 'warning', line: 40, message: 'SECRET' },
            { code: 'unknown-type', severity: 'warning', line: 41, message: 'SECRET' },
            { code: 'some-new-code', severity: 'warning', message: 'SECRET' },
        ]);
        const text = notes.map((n) => n.text).join('\n');
        expect(text).toContain('The writer reports 2 changes it failed to record');
        expect(text).toContain('2 records are of a type this viewer does not know');
        expect(text).toContain('The validator warns: some-new-code.');
        expect(text).toContain('development build with uncommitted changes');
        expect(text).toContain('1 decision was taken back');
        expect(text).not.toContain('SECRET');
        expect(notes.filter((n) => n.severity === 'warning')).toHaveLength(4);
        const unknown = fileNotes({ ...o.file, header: { ...o.file.header, Engine: 'forceteki@unknown' } }, o.timeline, []);
        expect(unknown[0].text).toMatch(/could not name its own build/);
    });
});

describe('what each effect does (text is required, [W-31])', () => {
    it('shows the words Karabast\'s writer gives each effect of a real game, in the list and in the tray', () => {
        const o = openCurrent('full');
        const rowsAt = (k: number) => activeEffectRows(o.timeline.at(k).board, ctxOf(o)).map((r) => r.text);
        expect(rowsAt(27)).toEqual(['Force Lightning: blank — on Guardian of the Whills, for this phase']);
        expect(rowsAt(33)).toEqual(['SpecForce Soldier: lose keyword — on Guardian of the Whills, for this phase']);
        expect(rowsAt(48)).toEqual(['Regional Governor: ability restrictions — on Player 1, while its source is in play']);
        expect(ongoingEffectSummaries(o.timeline.at(48).board, IDS, ctxOf(o))[0].source).toMatchObject({ sourceTitle: 'Regional Governor', effectDescription: 'ability restrictions' });
        // Every effect entity of the game says what it does.
        for (let k = 0; k < o.timeline.length; k++) {
            for (const e of Object.values(o.timeline.at(k).board.entities)) if (e.a.kind === 'effect') expect(typeof e.a.text === 'string' && e.a.text.length > 0, `step ${k}`).toBe(true);
        }
    });
});

describe('an effect that a seat\'s file shows later than it began (a reveal with no card, [W-31])', () => {
    // effects-and-uses: Ahsoka Tano's effect (entity 17) is public from the start. Here it is
    // made known to Player 1 only, and revealed to all a step later, as when its source is hidden.
    const text = editedVectorText('effects-and-uses.full', [
        ['{"t":"create","e":17,"owner":1,"to":"all","a":{"kind":"effect","src":2,"targets":[7],"duration":"phase","ability":"ahsoka-tano/action","text":"Sentinel for this phase."}}',
            '{"t":"create","e":17,"owner":1,"to":[1],"a":{"kind":"effect","src":2,"targets":[7],"duration":"phase","ability":"ahsoka-tano/action","text":"Sentinel for this phase."}}'],
        ['{"t":"block","id":16,"kind":"ability","p":1,"src":1}', '{"t":"reveal","e":17,"to":"all"}\n{"t":"block","id":16,"kind":"ability","p":1,"src":1}'],
    ]);
    const full = openText(text);
    const made = full.file.records.findIndex((r) => r.t === 'create' && r.e === 17);
    const shown = full.file.records.findIndex((r) => r.t === 'reveal' && r.e === 17 && r.card === undefined);
    const stepOf = (o: Opened, record: number): number => o.timeline.steps.findIndex((s) => s.first <= record && record <= s.last);
    const effectsAt = (o: Opened, k: number) => activeEffectRows(o.timeline.at(k).board, ctxOf(o)).map((r) => r.text);

    it('applies in a full file: the effect is on the board from the step it began, and its audience widens', () => {
        const began = stepOf(full, made);
        const widened = stepOf(full, shown);
        expect(widened).toBeGreaterThan(began);
        expect(effectsAt(full, began).some((t) => t.includes('Sentinel for this phase.'))).toBe(true);
        const key = Object.keys(full.timeline.at(began).board.entities).find((k) => full.timeline.at(began).board.entities[k].a.text === 'Sentinel for this phase.') as string;
        expect(full.timeline.at(began).board.entities[key].to).toEqual([1]);
        expect(full.timeline.at(widened).board.entities[key].to).toBe('all');
    });

    it('is on Player 2\'s board only from the step it is revealed, and the story says it appears, not that it begins', () => {
        const file = redact(parse(text), 2);
        const o: Opened = { file, timeline: new StepTimeline(file) };
        const began = stepOf(full, made);
        const widened = stepOf(full, shown);
        // Every view of a game has the same steps ([R-10]).
        expect(o.timeline.length).toBe(full.timeline.length);
        expect(effectsAt(o, began).some((t) => t.includes('Sentinel'))).toBe(false);
        expect(effectsAt(o, widened).some((t) => t.includes('Sentinel for this phase.'))).toBe(true);
        const lines = changeLines(diffBoards(o.timeline.at(widened - 1), o.timeline.at(widened)), o.timeline.at(widened - 1), o.timeline.at(widened), ctxOf(o)).map((l) => l.text);
        expect(lines.some((l) => /^A lasting effect appears \(from Ahsoka Tano.*\): Sentinel for this phase\.$/.test(l))).toBe(true);
        expect(lines.join(' ')).not.toContain('begins');
    });
});

describe('abilityNames: a block tied to a limited use and to an effect by its ability id', () => {
    const text = editedVectorText('effects-and-uses.full', [
        ['{"t":"block","id":9,"kind":"ability","p":1,"src":1}', '{"t":"block","id":9,"kind":"ability","p":1,"src":1,"ability":"mystic-monastery/action","text":"Epic Action"}'],
        ['{"t":"block","id":14,"kind":"ability","p":1,"src":2,"targets":[7]}', '{"t":"block","id":14,"kind":"ability","p":1,"src":2,"targets":[7],"ability":"ahsoka-tano/action","text":"Action"}'],
    ]);
    const o = openText(text);
    const ctx = { ...ctxOf(o), abilityName: abilityNames(o.timeline) };

    it('finds the name a block gives an ability, by the id and the source card together', () => {
        const name = abilityNames(o.timeline);
        expect(name(1, 'mystic-monastery/action')).toBe('Epic Action');
        expect(name(2, 'ahsoka-tano/action')).toBe('Action');
        // The same id on another card, another id on the same card, no id: no name.
        expect(name(2, 'mystic-monastery/action')).toBeUndefined();
        expect(name(1, 'sneak-attack/delayed')).toBeUndefined();
        expect(name(1, undefined)).toBeUndefined();
        expect(abilityNames(openVector('effects-and-uses.full').timeline)(1, 'mystic-monastery/action')).toBeUndefined();
    });

    it('calls an effect and a used-up ability by that name, and never shows the id', () => {
        const all = new Set<string>();
        for (let k = 0; k < o.timeline.length; k++) for (const r of activeEffectRows(o.timeline.at(k).board, ctx)) all.add(r.text);
        // The vector's Mystic Monastery is used 2 of 3 and never used up. Here it is, on its last board.
        const board = JSON.parse(JSON.stringify(o.timeline.at(o.timeline.length - 1).board)) as Board;
        board.entities['1'].a.abilityUses = [{ ability: 'mystic-monastery/action', seat: 1, count: 3, per: 'game', max: 3 }];
        for (const r of spentAbilityRows(board, ctx)) all.add(r.text);
        const lines = [...all];
        expect(lines.some((l) => /^Ahsoka Tano.* \(Action\): Sentinel for this phase\./.test(l))).toBe(true);
        expect(lines.some((l) => /: Epic Action used 3 of 3 for this game$/.test(l))).toBe(true);
        expect(lines.join('\n')).not.toMatch(/mystic-monastery|ahsoka-tano\//);
        // Without a block that names it, the wording is what it was.
        expect(spentAbilityRows(board, ctxOf(o)).some((r) => /: ability used 3 of 3 for this game$/.test(r.text))).toBe(true);
    });

    it('words the uses of a limited effect as its source\'s', () => {
        const board = JSON.parse(JSON.stringify(o.timeline.at(o.timeline.length - 1).board)) as Board;
        board.entities['900'] = { owner: 1, to: 'all', a: { kind: 'effect', src: 1, targets: ['p1'], duration: 'round', text: 'The next two cards cost 1 less.', abilityUses: [{ ability: 'x/discount', seat: 1, count: 2, per: 'round', max: 2 }] } };
        const rows = spentAbilityRows(board, ctxOf(o)).map((r) => r.text);
        expect(rows.some((l) => /^An effect of .*: it used 2 of 2 for this round$/.test(l))).toBe(true);
    });
});

describe('the plan and blast counters (g.plan, g.blast)', () => {
    it('lists a counter a seat has taken this round, and none that nobody has', () => {
        const o = openVector('tiny.full');
        const board = JSON.parse(JSON.stringify(o.timeline.at(5).board)) as Board;
        expect(counterRows(board, ctxOf(o))).toEqual([]);
        board.entities.g.a.plan = 2;
        expect(counterRows(board, ctxOf(o))).toEqual([{ key: 'g:plan', seat: 2, text: 'The plan counter: taken by Player 2 this round' }]);
        board.entities.g.a.blast = 1;
        expect(counterRows(board, ctxOf(o)).map((r) => r.text)).toEqual(['The plan counter: taken by Player 2 this round', 'The blast counter: taken by Player 1 this round']);
        // Anything that is not a seat is not a counter taken.
        board.entities.g.a.plan = 'p2';
        expect(counterRows(board, ctxOf(o)).map((r) => r.key)).toEqual(['g:blast']);
    });

    it('is on the board from the step a writer sets it until the step it clears it', () => {
        const o = openVector('tiny.full');
        const at = (k: number): number => o.file.records.findIndex((r) => r.t === 'step' && r.seq === k);
        const records = [...o.file.records];
        // Written back to front so the earlier index stays right.
        records.splice(at(9), 0, { t: 'set', e: 'g', a: { plan: null } });
        records.splice(at(5), 0, { t: 'block', id: 9001, kind: 'plan', p: 1 }, { t: 'set', e: 'g', a: { plan: 1 } });
        const file = { ...o.file, records };
        const edited: Opened = { file, timeline: new StepTimeline(file) };
        const taken = (k: number) => counterRows(edited.timeline.at(k).board, ctxOf(edited)).map((r) => r.text);
        expect(taken(4)).toEqual([]);
        for (const k of [5, 6, 7, 8]) expect(taken(k), `step ${k}`).toEqual(['The plan counter: taken by Player 1 this round']);
        expect(taken(9)).toEqual([]);
    });
});
