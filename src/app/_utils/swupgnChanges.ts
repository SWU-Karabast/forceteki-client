import type { Entity, Seat } from '@swupgn/format';
import { displayText, shorten } from './displayText';
import { cardWords, isEffect, isHeldUpgrade, seatOf } from './swupgnBoardAdapter';
import { entityName, UNKNOWN_CARD, type CardNames } from './swupgnNames';
import { isInPlayZone } from './swupgnZones';
import type { StepBoard } from './swupgnTimeline';

/**
 * What changed between the board at one step and the board at the next.
 *
 * Only the board at each step is normative (SPEC §8.2), and a file may hold nothing else: a
 * writer MAY write no block at all ([W-65]), and Karabast's writer writes none yet. So this is
 * what every feature falls back on when a step has no blocks. It says WHAT changed and never
 * WHY: a card that is in a hand on one board and in an arena on the next moved there, but
 * whether it was played, put into play by an ability or returned is not on a board. Nothing
 * here guesses at a trigger, a cost or who chose what; those are in blocks or nowhere.
 *
 * Three things a board does say about what was done, and they are read off it as it states
 * them: the seat whose pass was the last action (`g.lastPass`), the attack being resolved
 * when a seat is asked something (`g.attacker`, `g.defender`), and who took the plan or blast
 * counter (`g.plan`, `g.blast`), SPEC §7.4.
 */
export type BoardChange =

    /** An entity is on this board and was not on the last one. */
    | { kind: 'enter'; key: string; zone: string | undefined; seat: Seat | undefined; host?: string }

    /** An entity was on the last board and is not on this one: it went into a deck, a token left play, or this file's viewer lost track of it. */
    | { kind: 'leave'; key: string; zone: string | undefined; seat: Seat | undefined; host?: string }

    /** A face-down card was revealed where it lies: a new entity in the old one's place ([R-03]). */
    | { kind: 'reveal'; key: string; was: string; zone: string | undefined; seat: Seat | undefined }
    | { kind: 'move'; key: string; from: string | undefined; to: string | undefined; fromSeat: Seat | undefined; seat: Seat | undefined; host?: string; rel?: string }

    /** An entity in play is now held by another one (or by none): an upgrade changes hosts, a pilot gets off. */
    | { kind: 'attach'; key: string; host: string; rel: string | undefined }
    | { kind: 'detach'; key: string; host: string }
    | { kind: 'control'; key: string; from: Seat | undefined; to: Seat | undefined }

    /** `delta` above zero is damage taken, below zero damage removed. `now` is the damage on it. */
    | { kind: 'damage'; key: string; delta: number; now: number; hp: number | undefined; base: boolean }
    | { kind: 'exhaust' | 'ready'; key: string; zone: string | undefined; seat: Seat | undefined }

    /** `gives`: the card is attached to another, so the numbers are what it gives its host, not its own (SPEC §22.1). */
    | { kind: 'stats'; key: string; power: [number, number] | undefined; hp: [number, number] | undefined; gives?: true }

    /**
     * A card that stayed where it lay and was known on both boards has other keywords or traits
     * than it had: what it gained and what it lost. Any card, not only a unit (SPEC §22.1).
     */
    | { kind: 'words'; key: string; attr: 'keywords' | 'traits'; gained: string[]; lost: string[] }

    /** A card became blank, or stopped being blank, where it lay: any card (`blank`). */
    | { kind: 'blank'; key: string; now: boolean }
    | { kind: 'deploy'; key: string; deployed: boolean }
    | { kind: 'flip'; key: string }
    | { kind: 'epic'; key: string }
    | { kind: 'baseDefeated'; key: string; seat: Seat | undefined }
    | { kind: 'effectStart' | 'effectEnd'; key: string; src: string | undefined }
    | { kind: 'hand' | 'deck' | 'credits'; seat: Seat; delta: number; now: number }
    | { kind: 'force'; seat: Seat; now: boolean }
    | { kind: 'round'; now: number }
    | { kind: 'phase'; now: string }
    | { kind: 'turn'; seat: Seat | undefined }
    | { kind: 'initiative'; seat: Seat }
    | { kind: 'initiativeTaken'; now: boolean }

    /** `g.lastPass` names this seat and did not at the step before: its pass was the last action. */
    | { kind: 'pass'; seat: Seat }

    /** An attack is being resolved at this step that was not at the step before: `g.attacker` on `g.defender`. */
    | { kind: 'attack'; atk: string; def: string | undefined }

    /** A seat took the plan or the blast counter, in a format that has one. */
    | { kind: 'counter'; counter: 'plan' | 'blast'; seat: Seat }
    | { kind: 'result'; now: string };

const FIXED = new Set(['g', 'p1', 'p2']);
const SEATS: readonly Seat[] = [1, 2];
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const hostOf = (e: Entity): string | undefined => (e.parent === undefined ? undefined : String(e.parent));

/**
 * The changes from `prev` to `next`. Empty for the first step: an opening board is a state, not
 * a change. They come in the board's own entity order, which is fixed and says nothing about
 * the order things happened in: two boards do not hold that.
 */
export function diffBoards(prev: StepBoard | undefined, next: StepBoard): BoardChange[] {
    if (!prev) return [];
    const a = prev.board.entities;
    const b = next.board.entities;
    const has = (m: Record<string, Entity>, k: string) => Object.prototype.hasOwnProperty.call(m, k);
    const out: BoardChange[] = [];
    const push = (change: BoardChange) => out.push(change);
    const gone = Object.keys(a).filter((k) => !FIXED.has(k) && !has(b, k));
    const revealedFrom = new Set<string>();

    for (const key of Object.keys(b)) {
        if (FIXED.has(key)) continue;
        const now = b[key];
        if (!has(a, key)) {
            if (isEffect(now)) {
                push({ kind: 'effectStart', key, src: now.a.src === undefined ? undefined : String(now.a.src) });
                continue;
            }
            // A face-down card revealed where it lies: the file removed it and created this one together.
            const was = Object.prototype.hasOwnProperty.call(next.revealed, key) ? next.revealed[key] : undefined;
            const lay = was !== undefined && has(a, was) && !has(b, was) ? a[was] : undefined;
            if (was !== undefined && lay && lay.card === undefined && now.card !== undefined && lay.zone === now.zone && lay.owner === now.owner && lay.parent === now.parent) {
                revealedFrom.add(was);
                push({ kind: 'reveal', key, was, zone: now.zone, seat: seatOf(now) });
            } else {
                push({ kind: 'enter', key, zone: now.zone, seat: seatOf(now), ...(hostOf(now) !== undefined ? { host: hostOf(now) } : {}) });
            }
            continue;
        }
        const was = a[key];
        if (isEffect(now) || isEffect(was)) continue;
        const moved = was.zone !== now.zone;
        if (moved) {
            push({
                kind: 'move', key, from: was.zone, to: now.zone, fromSeat: seatOf(was), seat: seatOf(now),
                ...(hostOf(now) !== undefined ? { host: hostOf(now), rel: now.rel } : {}),
            });
        } else if (hostOf(was) !== hostOf(now)) {
            const host = hostOf(now);
            if (host !== undefined) push({ kind: 'attach', key, host, rel: now.rel });
            else push({ kind: 'detach', key, host: hostOf(was) as string });
        }
        if (seatOf(was) !== seatOf(now) && !moved) {
            push({ kind: 'control', key, from: seatOf(was), to: seatOf(now) });
        } else if (seatOf(was) !== seatOf(now) && isInPlayZone(now.zone)) {
            // It changed sides as it moved into a zone that is in play (taken from one arena into another).
            push({ kind: 'control', key, from: seatOf(was), to: seatOf(now) });
        }
        const dWas = num(was.a.damage);
        const dNow = num(now.a.damage);
        if (dWas !== undefined && dNow !== undefined && dWas !== dNow) {
            push({ kind: 'damage', key, delta: dNow - dWas, now: dNow, hp: num(now.a.hp), base: now.a.kind === 'base' });
        }
        // Ready state is compared only where it lies: a card that enters a zone exhausted did not "become exhausted".
        if (!moved && typeof was.a.exhausted === 'boolean' && typeof now.a.exhausted === 'boolean' && was.a.exhausted !== now.a.exhausted) {
            push({ kind: now.a.exhausted ? 'exhaust' : 'ready', key, zone: now.zone, seat: seatOf(now) });
        }
        if (!moved) {
            const p: [number | undefined, number | undefined] = [num(was.a.power), num(now.a.power)];
            const h: [number | undefined, number | undefined] = [num(was.a.hp), num(now.a.hp)];
            const power = p[0] !== undefined && p[1] !== undefined && p[0] !== p[1] ? [p[0], p[1]] as [number, number] : undefined;
            const hp = h[0] !== undefined && h[1] !== undefined && h[0] !== h[1] ? [h[0], h[1]] as [number, number] : undefined;
            // The same card attached and not attached means two things by these numbers, so a change of host is no change of stats.
            if ((power || hp) && isHeldUpgrade(was) === isHeldUpgrade(now)) push({ kind: 'stats', key, power, hp, ...(isHeldUpgrade(now) ? { gives: true as const } : {}) });
        }
        // Keywords, traits and blank are compared only where the card lies and only when the file named it on both
        // boards: a card carries the keywords that work where it is, so a move changes them without anything having
        // happened to the card, and a card the viewer has just been shown gained nothing.
        if (!moved && typeof was.card === 'string' && typeof now.card === 'string' && isHeldUpgrade(was) === isHeldUpgrade(now)) {
            for (const attr of ['keywords', 'traits'] as const) {
                const before = cardWords(was, attr);
                const after = cardWords(now, attr);
                const gained = after.filter((w) => !before.includes(w));
                const lost = before.filter((w) => !after.includes(w));
                if (gained.length || lost.length) push({ kind: 'words', key, attr, gained, lost });
            }
            if ((was.a.blank === true) !== (now.a.blank === true)) push({ kind: 'blank', key, now: now.a.blank === true });
        }
        if (typeof now.a.deployed === 'boolean' && was.a.deployed !== now.a.deployed && typeof was.a.deployed === 'boolean') {
            push({ kind: 'deploy', key, deployed: now.a.deployed });
        }
        if (typeof now.a.onStartingSide === 'boolean' && typeof was.a.onStartingSide === 'boolean' && was.a.onStartingSide !== now.a.onStartingSide) {
            push({ kind: 'flip', key });
        }
        if (now.a.epicActionUsed === true && was.a.epicActionUsed !== true) push({ kind: 'epic', key });
        if (now.a.defeated === true && was.a.defeated !== true) push({ kind: 'baseDefeated', key, seat: seatOf(now) });
    }
    for (const key of gone) {
        if (revealedFrom.has(key)) continue;
        const was = a[key];
        if (isEffect(was)) {
            push({ kind: 'effectEnd', key, src: was.a.src === undefined ? undefined : String(was.a.src) });
        } else {
            push({ kind: 'leave', key, zone: was.zone, seat: seatOf(was), ...(hostOf(was) !== undefined ? { host: hostOf(was) } : {}) });
        }
    }

    for (const seat of SEATS) {
        const was = a[`p${seat}`]?.a ?? {};
        const now = b[`p${seat}`]?.a ?? {};
        for (const [attr, kind] of [['handCount', 'hand'], ['deckCount', 'deck'], ['credits', 'credits']] as const) {
            const x = num(was[attr]);
            const y = num(now[attr]);
            if (x !== undefined && y !== undefined && x !== y) out.push({ kind, seat, delta: y - x, now: y });
        }
        if ((was.force === true) !== (now.force === true)) out.push({ kind: 'force', seat, now: now.force === true });
    }
    const gWas = a.g?.a ?? {};
    const gNow = b.g?.a ?? {};
    if (typeof gNow.round === 'number' && gWas.round !== gNow.round) out.push({ kind: 'round', now: gNow.round });
    if (typeof gNow.phase === 'string' && gWas.phase !== gNow.phase) out.push({ kind: 'phase', now: gNow.phase });
    if ((gNow.initiative === 1 || gNow.initiative === 2) && gWas.initiative !== gNow.initiative) out.push({ kind: 'initiative', seat: gNow.initiative });
    if (typeof gNow.initiativeTaken === 'boolean' && typeof gWas.initiativeTaken === 'boolean' && gWas.initiativeTaken !== gNow.initiativeTaken) {
        out.push({ kind: 'initiativeTaken', now: gNow.initiativeTaken });
    }
    if ((gNow.lastPass === 1 || gNow.lastPass === 2) && gWas.lastPass !== gNow.lastPass) out.push({ kind: 'pass', seat: gNow.lastPass });
    if (gNow.attacker !== undefined && gNow.attacker !== null && (String(gWas.attacker) !== String(gNow.attacker) || String(gWas.defender) !== String(gNow.defender))) {
        out.push({ kind: 'attack', atk: String(gNow.attacker), def: gNow.defender === undefined || gNow.defender === null ? undefined : String(gNow.defender) });
    }
    for (const counter of ['plan', 'blast'] as const) {
        const seat = gNow[counter];
        if ((seat === 1 || seat === 2) && gWas[counter] !== seat) out.push({ kind: 'counter', counter, seat });
    }
    if (gWas.active !== gNow.active) out.push({ kind: 'turn', seat: gNow.active === 1 || gNow.active === 2 ? gNow.active : undefined });
    if (typeof gNow.result === 'string' && gWas.result !== gNow.result) out.push({ kind: 'result', now: gNow.result });
    return out;
}

/** The entity keys a set of changes is about, that exist on the board they lead to. */
export function changedKeys(changes: readonly BoardChange[], next: StepBoard): string[] {
    const out = new Set<string>();
    for (const c of changes) {
        if ('key' in c && c.kind !== 'leave' && c.kind !== 'effectEnd' && c.kind !== 'effectStart' && c.kind !== 'stats') {
            // A resource paying a cost is not what a step is about; a card that moved or was hit is.
            if ((c.kind === 'exhaust' || c.kind === 'ready') && c.zone === 'resource') continue;
            if (Object.prototype.hasOwnProperty.call(next.board.entities, c.key)) out.add(c.key);
        }
    }
    return [...out];
}

export interface WordContext {
    names: CardNames;

    /** A seat's name as the viewer shows it ("Player 1"). */
    seatName: (seat: Seat) => string;
}

const ZONE_WORDS: Record<string, string> = {
    hand: 'hand', deck: 'deck', resource: 'resource row', ground: 'ground arena', space: 'space arena',
    discard: 'discard pile', base: 'base zone', captured: 'captured', setAside: 'set aside',
};

/** A zone in words. A zone this viewer does not know is shown as the file names it. */
const zoneWord = (zone: string | undefined): string => (zone === undefined ? 'nowhere' : Object.prototype.hasOwnProperty.call(ZONE_WORDS, zone) ? ZONE_WORDS[zone] : zone);

/** Zones that belong to a seat ("Player 1's hand"), as opposed to shared words ("captured"). */
const SEAT_ZONES = new Set(['hand', 'deck', 'resource', 'ground', 'space', 'discard', 'base']);

const signed = (n: number): string => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** One line of the board's own story: what changed, in words, and how much it matters for a caption. */
export interface ChangeLine {
    text: string;

    /** 0: a card moved, was hit, changed hands, or the game ended. 1: the phase or round. 2: counts and ready state. 3: the turn passing. */
    weight: 0 | 1 | 2 | 3;
}

/**
 * The changes as lines. Every line is a fact two boards show, worded as a change of state:
 * "X: Player 1's hand → ground arena", never "Player 1 plays X".
 */
export function changeLines(changes: readonly BoardChange[], prev: StepBoard | undefined, next: StepBoard, ctx: WordContext): ChangeLine[] {
    const lines: ChangeLine[] = [];
    const before = prev?.board.entities ?? {};
    const after = next.board.entities;
    const ent = (key: string): Entity | undefined => (Object.prototype.hasOwnProperty.call(after, key) ? after[key] : Object.prototype.hasOwnProperty.call(before, key) ? before[key] : undefined);
    const name = (key: string): string => entityName(ent(key), ctx.names);
    const where = (zone: string | undefined, seat: Seat | undefined): string =>
        (seat !== undefined && zone !== undefined && SEAT_ZONES.has(zone) ? `${ctx.seatName(seat)}'s ${zoneWord(zone)}` : zoneWord(zone));
    const isBase = (key: string): boolean => ent(key)?.a.kind === 'base';
    const baseName = (key: string): string => { const s = seatOf(ent(key)); return s ? `${ctx.seatName(s)}'s base` : name(key); };
    const subject = (key: string): string => (isBase(key) ? baseName(key) : name(key));
    // Where a held card is, said by its holder alone: an upgrade may sit on the other seat's unit.
    const held = (host: string, rel: string | undefined): string =>
        (rel === 'captured' ? `captured by ${subject(host)}` : rel === 'pilot' ? `piloting ${subject(host)}` : `on ${subject(host)}`);
    const place = (zone: string | undefined, seat: Seat | undefined, host: string | undefined, rel: string | undefined): string =>
        (host === undefined ? where(zone, seat) : held(host, rel));

    // Face-down resources and ready-state changes read better counted than listed.
    const resourceReady: Record<Seat, { exhausted: number; readied: number }> = { 1: { exhausted: 0, readied: 0 }, 2: { exhausted: 0, readied: 0 } };
    const counts: Record<Seat, string[]> = { 1: [], 2: [] };

    for (const c of changes) {
        switch (c.kind) {
            case 'move':
                lines.push({ text: `${name(c.key)}: ${where(c.from, c.fromSeat)} → ${place(c.to, c.seat, c.host, c.rel)}`, weight: 0 });
                break;
            case 'enter': {
                // A deck card that is only being looked at is a state for the looker, not a change of the board.
                if (c.zone === 'deck') break;
                const e = ent(c.key);
                const what = e?.card === undefined ? (c.zone === 'resource' ? 'A face-down card' : UNKNOWN_CARD) : name(c.key);
                const verb = c.host === undefined ? `enters ${where(c.zone, c.seat)}` : `is now ${held(c.host, e?.rel)}`;
                lines.push({ text: `${what.charAt(0).toUpperCase()}${what.slice(1)} ${verb}`, weight: c.zone === 'resource' && e?.card === undefined ? 2 : 0 });
                break;
            }
            case 'leave': {
                if (c.zone === 'deck') break;
                const e = ent(c.key);
                const what = e?.card === undefined ? 'A face-down card' : name(c.key);
                lines.push({ text: c.host === undefined ? `${what} leaves ${where(c.zone, c.seat)}` : `${what} is removed from ${subject(c.host)}`, weight: c.zone === 'hand' || e?.card === undefined ? 2 : 0 });
                break;
            }
            case 'reveal':
                lines.push({ text: `A face-down card in ${where(c.zone, c.seat)} is revealed: ${name(c.key)}`, weight: 0 });
                break;
            case 'attach':
                lines.push({ text: `${name(c.key)} is now ${held(c.host, c.rel)}`, weight: 0 });
                break;
            case 'detach':
                lines.push({ text: `${name(c.key)} is no longer on ${subject(c.host)}`, weight: 0 });
                break;
            case 'control':
                lines.push({ text: c.to !== undefined ? `${ctx.seatName(c.to)} now controls ${name(c.key)}` : `${name(c.key)} changes control`, weight: 0 });
                break;
            case 'damage': {
                const total = c.hp !== undefined ? ` (${c.now} of ${c.hp})` : ` (${c.now} on it)`;
                lines.push({ text: c.delta > 0 ? `${subject(c.key)}: ${c.delta} damage${total}` : `${subject(c.key)}: ${-c.delta} damage healed${total}`, weight: 0 });
                break;
            }
            case 'exhaust':
            case 'ready':
                if (c.zone === 'resource' && c.seat !== undefined) resourceReady[c.seat][c.kind === 'exhaust' ? 'exhausted' : 'readied']++;
                else lines.push({ text: `${subject(c.key)} is ${c.kind === 'exhaust' ? 'exhausted' : 'readied'}`, weight: 2 });
                break;
            case 'stats': {
                // On an attached card the numbers are what it gives its host, so they read as modifiers.
                const n = (v: number): string => (c.gives ? signed(v) : String(v));
                const bits = [c.power ? `power ${n(c.power[0])} → ${n(c.power[1])}` : '', c.hp ? `HP ${n(c.hp[0])} → ${n(c.hp[1])}` : ''].filter(Boolean);
                lines.push({ text: `${subject(c.key)}${c.gives ? ' now gives' : ''}: ${bits.join(', ')}`, weight: 2 });
                break;
            }
            case 'words': {
                const noun = (n: number): string => (c.attr === 'keywords' ? '' : n === 1 ? 'the trait ' : 'the traits ');
                const say = (verb: string, list: string[]): string => (list.length ? `${verb} ${noun(list.length)}${list.join(', ')}` : '');
                lines.push({ text: `${subject(c.key)} ${[say('gains', c.gained), say('loses', c.lost)].filter(Boolean).join(', ')}`, weight: 2 });
                break;
            }
            case 'blank':
                lines.push({ text: c.now ? `${subject(c.key)} is blank: it has no abilities` : `${subject(c.key)} is no longer blank`, weight: 2 });
                break;
            case 'deploy':
                lines.push({ text: c.deployed ? `${name(c.key)} is deployed` : `${name(c.key)} is no longer deployed`, weight: 0 });
                break;
            case 'flip':
                lines.push({ text: `${name(c.key)} is turned over`, weight: 0 });
                break;
            case 'epic':
                lines.push({ text: `${subject(c.key)}: Epic Action used`, weight: 0 });
                break;
            case 'baseDefeated':
                lines.push({ text: `${baseName(c.key)} is defeated`, weight: 0 });
                break;
            case 'effectStart':
            case 'effectEnd': {
                // "Appears", not "begins": in a seat's file an effect whose source was hidden is on
                // the board only from the step that source is revealed ([W-31]), which may be later.
                const said = ent(c.key)?.a.text;
                const what = typeof said === 'string' && said.trim() ? `: ${shorten(displayText(said.replace(/[\r\n]+/g, ' ')))}` : '';
                lines.push({ text: `A lasting effect ${c.kind === 'effectStart' ? 'appears' : 'ends'}${c.src !== undefined ? ` (from ${subject(c.src)})` : ''}${what}`, weight: 2 });
                break;
            }
            case 'hand':
            case 'deck':
            case 'credits':
                counts[c.seat].push(`${c.kind === 'credits' ? 'credits' : c.kind} ${signed(c.delta)} (${c.now})`);
                break;
            case 'force':
                lines.push({ text: c.now ? `${ctx.seatName(c.seat)} gains the Force` : `${ctx.seatName(c.seat)} no longer has the Force`, weight: 0 });
                break;
            case 'round':
                lines.push({ text: `Round ${c.now} begins`, weight: 1 });
                break;
            case 'phase':
                lines.push({ text: `The ${zoneWord(c.now)} phase begins`, weight: 1 });
                break;
            case 'initiative':
                lines.push({ text: `${ctx.seatName(c.seat)} holds the initiative`, weight: 1 });
                break;
            case 'initiativeTaken':
                if (c.now) lines.push({ text: 'The initiative is taken', weight: 0 });
                break;
            case 'pass':
                lines.push({ text: `${ctx.seatName(c.seat)} passes`, weight: 0 });
                break;
            case 'attack':
                lines.push({ text: `${subject(c.atk)} is attacking${c.def !== undefined ? ` ${subject(c.def)}` : ''}`, weight: 0 });
                break;
            case 'counter':
                lines.push({ text: `${ctx.seatName(c.seat)} takes the ${c.counter} counter`, weight: 0 });
                break;
            case 'turn':
                if (c.seat !== undefined) lines.push({ text: `${ctx.seatName(c.seat)} to act`, weight: 3 });
                break;
            case 'result':
                lines.push({ text: c.now === 'draw' ? 'The game ends in a draw' : c.now === 'p1' || c.now === 'p2' ? `The game ends: ${ctx.seatName(c.now === 'p1' ? 1 : 2)} wins` : 'The game ends', weight: 0 });
                break;
            default:
                break;
        }
    }
    for (const seat of SEATS) {
        const r = resourceReady[seat];
        const bits = [
            r.exhausted ? `${plural(r.exhausted, 'resource', 'resources')} exhausted` : '',
            r.readied ? `${plural(r.readied, 'resource', 'resources')} readied` : '',
            ...counts[seat],
        ].filter(Boolean);
        if (bits.length) lines.push({ text: `${ctx.seatName(seat)}: ${bits.join(', ')}`, weight: 2 });
    }
    // What moved or was hit first, then the phase, then counts, then whose turn it is; the
    // board's entity order within each (Array.prototype.sort is stable).
    return lines.sort((x, y) => x.weight - y.weight);
}
