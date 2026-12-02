import type { Board, Entity, Seat, SwuPgnFile } from '@swupgn/format';
import { displayText } from '@/app/_utils/displayText';
import { triggerBlobDownload, sanitizeFilename } from '@/app/_utils/downloadBlob';
import { formatRoundPhase } from '@/app/_utils/replayPosition';
import { beatDurationMs } from '@/app/_utils/replayTiming';
import type { Transition } from '@/app/_utils/replayTransitions';
import { isEffect, seatOf } from '@/app/_utils/swupgnBoardAdapter';
import { cardNames, entityName } from '@/app/_utils/swupgnNames';
import type { StepTimeline } from '@/app/_utils/swupgnTimeline';

// Export a clip [start,end] of steps as a downloadable .webm. We CANNOT capture the live DOM
// board to a canvas — the card images come from an S3 bucket with no CORS header, so a
// DOM->canvas snapshot taints the canvas and captureStream()/toBlob() throw a SecurityError.
// Instead we render our OWN clean scoreboard view of each step's board onto a canvas (text +
// shapes only, zero cross-origin pixels) and record it with the browser-native MediaRecorder.
// No gif encoder dependency; webm is native.

export interface ClipExportOpts {

    /** The file and timeline on screen: a clip of a seat's view records that view, nothing more. */
    file: SwuPgnFile;
    timeline: StepTimeline;

    /** Frame indices, inclusive. */
    start: number;
    end: number;

    /** A step's one-line caption (the story's label). */
    captionOf: (index: number) => string;

    /** What moves going into a step, for how long to hold it. */
    transitionsAt: (index: number) => Transition[];
    // Floor for a step that moves nothing (default 700ms); a step with transitions holds
    // for its own authored duration instead, so the clip paces like autoplay at 1x.
    msPerFrame?: number;
}

/** What the scoreboard draws for one seat, all read off the board. */
export interface SeatScene {
    seat: Seat;
    name: string;
    initiative: boolean;

    /** The base's HP and what is left of it; undefined when the board does not say. */
    baseHp: number | undefined;
    baseLeft: number | undefined;
    resourcesReady: number;
    resourcesExhausted: number;

    /** `handCount`; undefined when the file does not state it. */
    hand: number | undefined;

    /**
     * Cards in the two arenas on the seat's side that no card holds: the units on the table. It
     * is not "in play", which by the zone registry takes in the resource row and the base zone too.
     */
    inArenas: number;
}

export interface ClipScene {
    title: string;
    leaders: string;
    position: string;
    seats: [SeatScene, SeatScene];
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** The scoreboard for a board. Pure, so it is tested without a canvas. */
export function sceneOf(board: Board, file: SwuPgnFile, step: { round?: number; phase?: string }): ClipScene {
    const names = cardNames(file);
    const h = file.header;
    const entities: Entity[] = Object.keys(board.entities).filter((k) => !['g', 'p1', 'p2'].includes(k)).map((k) => board.entities[k]).filter((e) => !isEffect(e));
    const seatScene = (seat: Seat): SeatScene => {
        const mine = entities.filter((e) => seatOf(e) === seat);
        const base = entities.find((e) => e.a.kind === 'base' && e.owner === seat);
        const hp = num(base?.a.hp);
        const row = mine.filter((e) => e.zone === 'resource');
        return {
            seat,
            // File text, drawn as is: neutralise bidi and control characters (SPEC §20).
            name: displayText(seat === 1 ? h.P1 : h.P2) || `Player ${seat}`,
            initiative: board.entities.g?.a.initiative === seat,
            baseHp: hp,
            baseLeft: hp === undefined ? undefined : Math.max(0, hp - (num(base?.a.damage) ?? 0)),
            resourcesReady: row.filter((e) => e.a.exhausted !== true).length,
            resourcesExhausted: row.filter((e) => e.a.exhausted === true).length,
            hand: num(board.entities[`p${seat}`]?.a.handCount),
            inArenas: mine.filter((e) => (e.zone === 'ground' || e.zone === 'space') && e.parent === undefined).length,
        };
    };
    // Each seat's leaders as they read on this board (a deployed leader by the side that is up).
    const leadersOf = (seat: Seat): string => {
        const onBoard = entities.filter((e) => e.a.kind === 'leader' && e.owner === seat).map((e) => entityName(e, names));
        const fromHeader = ((seat === 1 ? h.P1Leader : h.P2Leader) ?? '').split(',').filter(Boolean).map((id) => names.nameOf(id));
        return (onBoard.length ? onBoard : fromHeader).join(' / ');
    };
    const one = seatScene(1);
    const two = seatScene(2);
    return {
        title: `${one.name}  vs  ${two.name}`,
        leaders: `${leadersOf(1)}   ·   ${leadersOf(2)}`,
        position: formatRoundPhase(step),
        seats: [one, two],
    };
}

const W = 1280;
const H = 720;

function drawFrame(ctx: CanvasRenderingContext2D, scene: ClipScene, caption: string, stepNo: number, total: number): void {
    ctx.fillStyle = '#0c0f16';
    ctx.fillRect(0, 0, W, H);

    // Title
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(scene.title, W / 2, 60);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '20px sans-serif';
    ctx.fillText(scene.leaders, W / 2, 92);
    ctx.fillStyle = '#00baff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(scene.position, W / 2, 132);

    // Per-player columns
    scene.seats.forEach((s, i) => {
        const x = i === 0 ? W * 0.27 : W * 0.73;
        ctx.textAlign = 'center';
        ctx.fillStyle = s.initiative ? '#00baff' : '#ffffff';
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(s.name + (s.initiative ? '  ⚡' : ''), x, 210);

        // Base HP bar, when the board states the base's HP.
        if (s.baseHp !== undefined && s.baseLeft !== undefined) {
            const barW = 280;
            const barX = x - barW / 2;
            const pct = s.baseHp > 0 ? Math.min(1, s.baseLeft / s.baseHp) : 0;
            ctx.fillStyle = 'rgba(255,255,255,0.15)';
            ctx.fillRect(barX, 240, barW, 22);
            ctx.fillStyle = pct > 0.4 ? '#39d98a' : pct > 0.2 ? '#ffc857' : '#ff6b6b';
            ctx.fillRect(barX, 240, barW * pct, 22);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 18px sans-serif';
            ctx.fillText(`Base ${s.baseLeft}/${s.baseHp}`, x, 257);
        }

        // Stat lines
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '22px sans-serif';
        const lines = [
            `Resources: ${s.resourcesReady} ready, ${s.resourcesExhausted} exhausted`,
            ...(s.hand !== undefined ? [`Hand: ${s.hand}`] : []),
            `Units: ${s.inArenas}`,
        ];
        lines.forEach((t, k) => ctx.fillText(t, x, 320 + k * 36));
    });

    // Step caption
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(W * 0.1, H - 150, W * 0.8, 60);
    ctx.fillStyle = '#ffffff';
    ctx.font = '26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(caption || '…', W / 2, H - 112, W * 0.78);

    // Step counter
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '18px sans-serif';
    ctx.fillText(`step ${stepNo} / ${total}`, W / 2, H - 50);
}

function pickMime(): string {
    const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const MR = typeof window !== 'undefined' ? window.MediaRecorder : undefined;
    if (MR && typeof MR.isTypeSupported === 'function') {
        for (const m of candidates) if (MR.isTypeSupported(m)) return m;
    }
    return 'video/webm';
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The steps a clip records: `start` to `end` inclusive, in order, clamped to the file. Empty when the range holds none. */
export function clipSteps(length: number, start: number, end: number): number[] {
    const lo = Math.max(0, Math.min(start, end));
    const hi = Math.min(length - 1, Math.max(start, end));
    if (!Number.isInteger(lo) || !Number.isInteger(hi) || hi < lo) return [];
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

/** Render the clip's steps to a .webm Blob. Throws if MediaRecorder is unavailable. */
export async function exportClipWebm(opts: ClipExportOpts): Promise<Blob> {
    if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
        throw new Error('Clip export needs a browser with MediaRecorder support.');
    }
    const { file, timeline, start, end, captionOf, transitionsAt, msPerFrame = 700 } = opts;
    // An empty range would record zero frames and yield a 0-byte, unplayable .webm with no
    // error. Fail clearly instead.
    const steps = clipSteps(timeline.length, start, end);
    if (steps.length === 0) {
        throw new Error('Clip export needs at least one step in range.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get a 2D canvas context.');

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: pickMime() });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });

    // A frame that throws mid-clip must not leave the recorder and the canvas stream running.
    try {
        recorder.start();
        for (const index of steps) {
            const transitions = transitionsAt(index);
            const holdMs = transitions.length ? beatDurationMs(transitions) : Math.max(beatDurationMs([]), msPerFrame);
            drawFrame(ctx, sceneOf(timeline.at(index).board, file, timeline.steps[index]), displayText(captionOf(index)), timeline.steps[index].seq, timeline.steps[timeline.length - 1].seq);
            await sleep(holdMs);
        }
    } finally {
        if (recorder.state !== 'inactive') recorder.stop();
        stream.getTracks().forEach((t) => t.stop());
    }
    await stopped;
    if (chunks.length === 0) {
        throw new Error('Clip export produced no video data.');
    }
    return new Blob(chunks, { type: 'video/webm' });
}

/** Export the clip and trigger a download. */
export async function downloadClipWebm(opts: ClipExportOpts & { filename?: string }): Promise<void> {
    const blob = await exportClipWebm(opts);
    const h = opts.file.header;
    const filename = opts.filename ?? sanitizeFilename(`${h.P1 || 'Player 1'}-vs-${h.P2 || 'Player 2'}-clip.webm`);
    triggerBlobDownload(blob, filename);
}
