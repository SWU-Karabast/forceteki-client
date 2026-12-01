import type { Board, Entity, Seat } from '@swupgn/format';
import type { IOngoingEffectSummary } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import { displayText, shorten } from './displayText';
import { parseSetId, seatOf } from './swupgnBoardAdapter';
import { entityName, type CardNames } from './swupgnNames';

/**
 * The lasting effects and spent limited abilities on a board.
 *
 * A lasting or delayed effect is an entity with `kind` `effect` and no zone (SPEC §7.3): its
 * `src` is the card whose ability made it, its `targets` what it applies to, its `duration`
 * how long. A writer SHOULD write them ([W-31]) and need not; and an effect whose source the
 * file's viewer never knew is not in that viewer's file at all. So "none listed" is never
 * shown as "no effects": the viewer lists what the board holds and says nothing else.
 *
 * `text`, `untilText` and `ability` are free text off the file: shown made safe, never
 * interpreted, and `ability` (an opaque id, "for display, never for branching") not at all.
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

interface Ctx { names: CardNames; seatName: (seat: Seat) => string }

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
        const head = src ? (text ? `${src}: ${text}` : `An effect of ${src}`) : (text || 'An effect');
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

/** Limited abilities used up: an `abilityUses` entry whose count has reached its max (SPEC §22.1). */
export function spentAbilityRows(board: Board, ctx: Ctx): SpentAbilityRow[] {
    const out: SpentAbilityRow[] = [];
    for (const [key, e] of Object.entries(board.entities)) {
        const uses = Array.isArray(e.a.abilityUses) ? e.a.abilityUses.slice(0, 20) : [];
        uses.forEach((u, i) => {
            if (!u || typeof u !== 'object' || Array.isArray(u)) return;
            const { count, max, per, seat } = u as Record<string, unknown>;
            if (typeof count !== 'number' || typeof max !== 'number' || count < max) return;
            const span = per === 'phase' || per === 'round' || per === 'game' ? ` for this ${per}` : '';
            out.push({ key: `${key}:${i}`, seat: seat === 1 || seat === 2 ? seat : seatOf(e), text: `${refName(board, key, ctx)}: ability used ${count} of ${max}${span}` });
        });
    }
    return out;
}

/**
 * The board's effects in the live trays' own shape (one thumbnail per source card, its targets
 * highlighted on hover). `null` when the board holds no effect entity: the tray then says
 * nothing, where an empty list would claim "No active effects", which a file cannot.
 */
export function ongoingEffectSummaries(board: Board, seatId: Record<Seat, string>, ctx: Ctx): IOngoingEffectSummary[] | null {
    const keys = effectKeys(board);
    if (keys.length === 0) return null;
    const out: IOngoingEffectSummary[] = [];
    for (const key of keys) {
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
