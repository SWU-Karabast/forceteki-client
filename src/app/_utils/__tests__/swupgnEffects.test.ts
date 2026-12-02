import { describe, it, expect } from 'vitest';
import { activeEffectRows, durationWords, effectNotesByEntity, ongoingEffectSummaries, spentAbilityRows } from '../swupgnEffects';
import { fileNotes } from '../swupgnFileNotes';
import { cardNames } from '../swupgnNames';
import { StepTimeline } from '../swupgnTimeline';
import { openReal, openVector, seatName, type Opened } from './files';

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
