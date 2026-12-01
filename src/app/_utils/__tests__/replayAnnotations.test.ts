import { describe, it, expect } from 'vitest';
import { parse, serialize } from '@swupgn/format';
import { mergeForExport, toAnnotation, type WorkingAnnotation } from '../replayAnnotations';
import { openReplay } from '../swupgnOpen';
import { realGameText } from './files';
import { vectorText } from './vectors';

const note = (over: Partial<WorkingAnnotation>): WorkingAnnotation => ({ _id: 'w1', seq: 3, ...over });

describe('toAnnotation', () => {
    it('writes only the fields the format defines, the client id as the note\'s id', () => {
        expect(toAnnotation(note({ text: 'Why this one?', nag: '?', by: 'Reviewer', ts: 1796160000000, parent: 'p0' })))
            .toEqual({ seq: 3, text: 'Why this one?', nag: '?', by: 'Reviewer', id: 'w1', parent: 'p0' });
        expect(toAnnotation(note({ id: 'kept' }))).toEqual({ seq: 3, id: 'kept' });
    });

    it('writes text and author in Unicode NFC', () => {
        const decomposed = 'Café';
        expect(toAnnotation(note({ text: decomposed, by: decomposed }))).toMatchObject({ text: 'Café', by: 'Café' });
    });
});

describe('exporting a file with notes', () => {
    it('is still a valid file the viewer opens, with the notes on their steps', async () => {
        const text = realGameText('p1');
        const file = parse(text);
        const out = serialize(mergeForExport(file, [
            note({ _id: 'a', seq: 83, text: 'The Gunship trade.', nag: '!?', by: 'Reviewer', ts: 5 }),
            note({ _id: 'b', seq: 83, text: 'Agreed.', parent: 'a', ts: 6 }),
        ]));
        const reopened = await openReplay(out);
        expect(reopened.warnings).toEqual([]);
        expect(reopened.file.annotations).toEqual([
            { seq: 83, text: 'The Gunship trade.', nag: '!?', by: 'Reviewer', id: 'a' },
            { seq: 83, text: 'Agreed.', id: 'b', parent: 'a' },
        ]);
        // Nothing else in the file changed: same header, decks, cards and records.
        expect({ ...reopened.file, annotations: [] }).toEqual({ ...file, annotations: [] });
        expect(reopened.timeline.length).toBe(178);
    });

    it('keeps the file\'s own notes first and unchanged, and its story and unknown sections', async () => {
        const text = vectorText('effects-and-uses.full.swupgn');
        const file = parse(text);
        expect(file.annotations.length).toBeGreaterThan(0);
        const out = serialize(mergeForExport(file, [note({ _id: 'mine', seq: 2, text: 'Added later.' })]));
        const again = parse(out);
        expect(again.annotations.slice(0, file.annotations.length)).toEqual(file.annotations);
        expect(again.annotations.at(-1)).toEqual({ seq: 2, text: 'Added later.', id: 'mine' });
        expect(again.story).toBe(file.story);
        expect(again.unknownSections).toEqual(file.unknownSections);
        expect((await openReplay(out)).file.annotations).toHaveLength(file.annotations.length + 1);
    });

    it('is a fixed point: exporting an export with no new notes changes nothing', () => {
        const once = serialize(mergeForExport(parse(realGameText('full')), [note({ _id: 'a', seq: 1, text: 'x' })]));
        expect(serialize(mergeForExport(parse(once), []))).toBe(once);
    });
});
