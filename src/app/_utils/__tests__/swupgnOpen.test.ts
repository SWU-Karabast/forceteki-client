import { describe, it, expect } from 'vitest';
import { isLegacyPilotFile, openReplay, viewOf } from '../swupgnOpen';
import { LEGACY_MESSAGE, ReplayRefusedError, replayErrorMessage } from '../replayRefusal';
import { editedVectorText } from './files';
import { vectorText } from './vectors';

const refusal = async (text: string): Promise<ReplayRefusedError> => {
    const err = await openReplay(text).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(ReplayRefusedError);
    return err as ReplayRefusedError;
};

// The head of a file the 1.0 pilot writer produced. Nothing below the Game tag is read.
const pilot = '[Game "SWU-PGN/1.0"]\n[GameId "sha256:abc"]\n[WriterRevision "6"]\n\n%%% SETUP\n{"t":"INIT","seq":"R0.S.0"}\n\n%%% EVENTS\n{"t":"ROUND_START","seq":"R1.S.start","round":1}\n';

describe('a SWU-PGN 1.0 pilot file', () => {
    it('is refused as a legacy pilot file that cannot be read, with no converter', async () => {
        const err = await refusal(pilot);
        expect(err.reason).toBe('legacy');
        // Still the parser's refusal ([P-20]); the viewer only names it.
        expect({ code: err.code, line: err.line }).toEqual({ code: 'unsupported-major', line: 1 });
        expect(err.message).toBe(LEGACY_MESSAGE);
        expect(replayErrorMessage(err)).toMatch(/legacy SWU-PGN 1\.0 pilot file/);
        expect(replayErrorMessage(err)).toMatch(/cannot be read/);
        expect(replayErrorMessage(err)).toMatch(/no converter/i);
    });

    it('is recognised by its Game tag: any 1.x, behind a byte order mark or blank lines', async () => {
        const bom = String.fromCharCode(0xFEFF);
        expect(isLegacyPilotFile(pilot)).toBe(true);
        expect(isLegacyPilotFile(`${bom}${pilot}`)).toBe(true);
        expect(isLegacyPilotFile(`\n\n${pilot}`)).toBe(true);
        expect(isLegacyPilotFile(pilot.replace('1.0', '1.7'))).toBe(true);
        expect((await refusal(`${bom}${pilot}`)).reason).toBe('legacy');
    });

    it('is not what another major version or a 0.1 file is called', async () => {
        expect(isLegacyPilotFile(vectorText('tiny.full.swupgn'))).toBe(false);
        expect(isLegacyPilotFile(pilot.replace('1.0', '2.0'))).toBe(false);
        expect(isLegacyPilotFile(pilot.replace('1.0', '10.0'))).toBe(false);
        const newer = await refusal(pilot.replace('1.0', '2.0'));
        expect(newer.reason).toBe('malformed');
        expect(newer.code).toBe('unsupported-major');
        expect(newer.message).not.toMatch(/legacy/);
    });
});

describe('openReplay', () => {
    it('opens a valid 0.1 file: the parsed file, one frame per step, and whose view it is', async () => {
        const full = await openReplay(vectorText('tiny.full.swupgn'));
        expect(full.timeline.length).toBe(11);
        expect(full.timeline.hasBlocks).toBe(true);
        expect(full.warnings).toEqual([]);
        expect(viewOf(full.file)).toBe('full');
        expect(viewOf((await openReplay(vectorText('tiny.p2.swupgn'))).file)).toBe(2);
        expect(viewOf((await openReplay(vectorText('tiny.public.swupgn'))).file)).toBe('public');
    });

    it('refuses text that is not a SWU-PGN file, and an empty one', async () => {
        for (const text of ['', 'hello', '{"t":"step","seq":0}']) {
            const err = await refusal(text);
            expect(err.reason).toBe('malformed');
            expect(err.code).toBe('not-swupgn');
        }
    });

    it('refuses a valid file that has no step: no board is promised anywhere in it', async () => {
        const text = vectorText('tiny.full.swupgn');
        const head = text.slice(0, text.indexOf('%%% RECORDS'));
        const err = await refusal(`${head}%%% RECORDS\n`);
        expect(err.reason).toBe('no-steps');
    });
});

describe('a block field value the installed reader does not know', () => {
    const DEFEAT = '{"t":"block","id":22,"kind":"defeat","p":1,"src":6,"targets":[12],"parent":20}';

    it('opens a file whose `how` is one the kind\'s contract gives', async () => {
        const o = await openReplay(editedVectorText('tiny.full', [[DEFEAT, DEFEAT.replace('}', ',"how":"unique"}')]]));
        expect(o.timeline.length).toBeGreaterThan(0);
    });

    it('refuses a file whose `how` the contract does not give: the validator calls it block-fields ([V-16])', async () => {
        // The wording accepts any value (swupgnBlockWords). The file does not get that far: a
        // value registered after the SDK tarball was packed is refused until the tarball is updated.
        const err = await refusal(editedVectorText('tiny.full', [[DEFEAT, DEFEAT.replace('}', ',"how":"sacrificed"}')]]));
        expect(err.reason).toBe('invalid');
        expect(err.code).toBe('block-fields');
    });
});
