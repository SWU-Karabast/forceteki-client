import type { Board, Entity, Seat } from '@swupgn/format';
import type { IOngoingEffectSummary } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import { displayText, shorten } from './displayText';
import { parseSetId, seatOf } from './swupgnBoardAdapter';
import { entityName, type CardNames } from './swupgnNames';
import type { StepTimeline } from './swupgnTimeline';

/**
 * The lasting effects and spent limited abilities on a board.
 *
 * A lasting or delayed effect is an entity with `kind` `effect` and no zone (SPEC §7.3): its
 * `src` is the card whose ability made it, its `targets` what it applies to, its `duration`
 * how long. A writer MUST write every one while it lasts ([W-31]), so a board with no effect
 * entity is a board with no lasting or delayed effect in force, and the viewer says so. In a
 * perspective or public file that is "none this view can see": an effect whose source the
 * file's viewer never knew is not in that viewer's file (§10.4).
 *
 * `text` and `untilText` are free text off the file: shown made safe, never interpreted.
 * `ability` is the writer's opaque id for an ability, and is never shown or branched on. It is
 * used for one thing: an `ability` or `trigger` block carries the same id and the ability's
 * name (its `text`), so a limited use or an effect that carries the id can be called by that
 * name (SPEC §13.1). `abilityNames` makes that tie, by equality of the id and of the source card.
 */
export interface EffectRow { key: string; text: string; seat: Seat | undefined }
export interface SpentAbilityRow { key: string; seat: Seat | undefined; text: string }

const DURATION_WORDS: Record<string, string> = {
    attack: 'for this attack', phase: 'for this phase', round: 'for this round',
    whileSourceInPlay: 'while its source is in play', delayed: 'at a later time', game: 'for the rest of the game',
};

/** An effect's `duration` in words (the registry's seven values; any other is shown as written). */
export function durationWords(duration: unknown, untilText: unknown): string {
    if (duration === 'until') {
        const until = typeof untilText === 'string' && untilText.trim() ? shorten(displayText(untilText)) : '';
        return until ? `until ${until}` : 'until a condition is met';
    }
    if (typeof duration !== 'string' || !duration) return '';
    return Object.prototype.hasOwnProperty.call(DURATION_WORDS, duration) ? DURATION_WORDS[duration] : shorten(displayText(duration));
}

interface Ctx {
    names: CardNames;
    seatName: (seat: Seat) => string;

    /** The name a block of this file gives the ability with this id on this source card, when one does. */
    abilityName?: (src: unknown, ability: unknown) => string | undefined;
}

const namesCache = new WeakMap<StepTimeline, (src: unknown, ability: unknown) => string | undefined>();

/**
 * The ability names a file's blocks give: for each `ability` or `trigger` block that carries
 * both an `ability` id and a `text`, that text, keyed by the block's `src` and the id. Entity
 * ids are per file, so the lookup is good for this file's boards only.
 */
export function abilityNames(timeline: StepTimeline): (src: unknown, ability: unknown) => string | undefined {
    const cached = namesCache.get(timeline);
    if (cached) return cached;
    const byKey = new Map<string, string>();
    for (let index = 0; index < timeline.length && timeline.hasBlocks; index++) {
        for (const b of timeline.blocksOf(index)) {
            if ((b.kind !== 'ability' && b.kind !== 'trigger') || typeof b.ability !== 'string' || typeof b.text !== 'string' || !b.text.trim() || b.src === undefined) continue;
            const key = `${String(b.src)}\n${b.ability}`;
            if (!byKey.has(key)) byKey.set(key, shorten(displayText(b.text.replace(/[\r\n]+/g, ' '))));
        }
    }
    const lookup = (src: unknown, ability: unknown): string | undefined => (typeof ability === 'string' && src !== undefined ? byKey.get(`${String(src)}\n${ability}`) : undefined);
    namesCache.set(timeline, lookup);
    return lookup;
}

const get = (board: Board, ref: unknown): Entity | undefined => {
    const key = String(ref);
    return Object.prototype.hasOwnProperty.call(board.entities, key) ? board.entities[key] : undefined;
};

/** What an effect reference points at, in words: a seat, a seat's base, or a card. */
function refName(board: Board, ref: unknown, ctx: Ctx): string {
    if (ref === 'p1' || ref === 'p2') return ctx.seatName(ref === 'p1' ? 1 : 2);
    const e = get(board, ref);
    const seat = seatOf(e);
    return e?.a.kind === 'base' && seat ? `${ctx.seatName(seat)}'s base` : entityName(e, ctx.names);
}

const effectKeys = (board: Board): string[] => Object.keys(board.entities).filter((k) => board.entities[k].a.kind === 'effect');
const targetsOf = (e: Entity): unknown[] => (Array.isArray(e.a.targets) ? e.a.targets.slice(0, 50) : []);

/** One line per effect on the board: its source, what it does when the file says, what it applies to, and for how long. */
export function activeEffectRows(board: Board, ctx: Ctx): EffectRow[] {
    return effectKeys(board).map((key) => {
        const e = board.entities[key];
        const src = e.a.src === undefined ? '' : refName(board, e.a.src, ctx);
        const text = typeof e.a.text === 'string' && e.a.text.trim() ? shorten(displayText(e.a.text.replace(/[\r\n]+/g, ' '))) : '';
        const targets = targetsOf(e).map((t) => refName(board, t, ctx));
        const on = targets.length ? `on ${targets.join(', ')}` : '';
        const how = durationWords(e.a.duration, e.a.untilText);
        const named = ctx.abilityName?.(e.a.src, e.a.ability);
        const from = src && named ? `${src} (${named})` : src;
        const head = from ? (text ? `${from}: ${text}` : `An effect of ${from}`) : (text || 'An effect');
        return { key, text: [head, [on, how].filter(Boolean).join(', ')].filter(Boolean).join(' — '), seat: seatOf(e) };
    });
}

/** Entity key -> the effect lines that apply to it, for the mark on a unit. */
export function effectNotesByEntity(board: Board, ctx: Ctx): Map<string, string[]> {
    const out = new Map<string, string[]>();
    const rows = new Map(activeEffectRows(board, ctx).map((r) => [r.key, r.text]));
    for (const key of effectKeys(board)) {
        for (const t of targetsOf(board.entities[key])) {
            const target = String(t);
            if (target === 'p1' || target === 'p2' || !get(board, target)) continue;
            out.set(target, [...(out.get(target) ?? []), rows.get(key) ?? '']);
        }
    }
    return out;
}

/**
 * The plan and the blast counter, where a seat has taken one this round (`g.plan`, `g.blast`, SPEC
 * §22.1): the counters of a two-seat Twin Suns game. The attribute is null while a counter is
 * available and absent in a format that has none, and a board holds neither case: so a counter
 * nobody has taken has no row, and nothing here says a game has counters at all.
 */
export function counterRows(board: Board, ctx: Ctx): EffectRow[] {
    const g = board.entities.g?.a ?? {};
    const out: EffectRow[] = [];
    for (const counter of ['plan', 'blast'] as const) {
        const seat = g[counter];
        if (seat === 1 || seat === 2) out.push({ key: `g:${counter}`, seat, text: `The ${counter} counter: taken by ${ctx.seatName(seat)} this round` });
    }
    return out;
}

/** Limited abilities used up: an `abilityUses` entry whose count has reached its max (SPEC §22.1). */
export function spentAbilityRows(board: Board, ctx: Ctx): SpentAbilityRow[] {
    const out: SpentAbilityRow[] = [];
    for (const [key, e] of Object.entries(board.entities)) {
        const uses = Array.isArray(e.a.abilityUses) ? e.a.abilityUses.slice(0, 20) : [];
        uses.forEach((u, i) => {
            if (!u || typeof u !== 'object' || Array.isArray(u)) return;
            const { count, max, per, seat, ability } = u as Record<string, unknown>;
            if (typeof count !== 'number' || typeof max !== 'number' || count < max) return;
            const span = per === 'phase' || per === 'round' || per === 'game' ? ` for this ${per}` : '';
            // A limited effect carries its uses too (a discount on the next two cards played): it is its source's.
            const effect = e.a.kind === 'effect';
            const card = effect ? e.a.src : key;
            const who = card === undefined ? 'An effect' : effect ? `An effect of ${refName(board, card, ctx)}` : refName(board, card, ctx);
            const what = ctx.abilityName?.(card, ability) ?? (effect ? 'it' : 'ability');
            out.push({ key: `${key}:${i}`, seat: seat === 1 || seat === 2 ? seat : seatOf(e), text: `${who}: ${what} used ${count} of ${max}${span}` });
        });
    }
    return out;
}

/**
 * The board's effects in the live trays' own shape (one thumbnail per source card, its targets
 * highlighted on hover). Empty when the board holds no effect entity: the tray then says "No
 * active effects", as it does in a live game.
 */
export function ongoingEffectSummaries(board: Board, seatId: Record<Seat, string>, ctx: Ctx): IOngoingEffectSummary[] {
    const out: IOngoingEffectSummary[] = [];
    for (const key of effectKeys(board)) {
        const e = board.entities[key];
        const src = get(board, e.a.src);
        const setId = parseSetId(src?.card);
        if (e.a.src === undefined || !src || !setId) continue;
        const [title, ...rest] = entityName(src, ctx.names).split(', ');
        const text = typeof e.a.text === 'string' && e.a.text.trim() ? shorten(displayText(e.a.text.replace(/[\r\n]+/g, ' '))) : '';
        out.push({
            sourceCardUuid: String(e.a.src),
            source: {
                setId,
                ...(src.a.kind === 'base' ? { type: 'base' } : {}),
                controllerId: seatId[seatOf(e) ?? 1],
                sourceTitle: title,
                ...(rest.length ? { sourceSubtitle: rest.join(', ') } : {}),
                ...(text ? { effectDescription: text } : {}),
            },
            targets: targetsOf(e).map(String).filter((t) => t !== 'p1' && t !== 'p2' && get(board, t)?.a.kind !== 'base'),
        } as IOngoingEffectSummary);
    }
    return out;
}
