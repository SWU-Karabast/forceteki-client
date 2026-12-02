/* eslint-disable @typescript-eslint/no-explicit-any */
// This adapter produces the live board's gameState, which is typed `any`
// (IBoardState.gameState: any, see Game.context.tsx which disables the same rule).
// Typing these returns would mean typing the entire live board state — out of scope.
import type { Board, Entity, Header, Seat, SwuPgnFile } from '@swupgn/format';
import { displayText, shorten } from './displayText';
import { cardNames, entityName, type CardNames } from './swupgnNames';
import type { StepBoard } from './swupgnTimeline';

/**
 * From a SWU-PGN 0.1 board to the game-state shape the live board components read.
 *
 * The board is the file's: every card and token is an entity with a zone, an owner, a
 * controller, a parent and attributes (SPEC §7), and the game and the two seats are the
 * entities `g`, `p1` and `p2`. Nothing here is derived from card data or from rules: power,
 * HP, keywords, costs and aspects are the attributes the writer wrote, and a card the file
 * does not identify is drawn face down. An entity id is opaque: it is used as the card's key
 * on the board and for nothing else.
 */

/** The card shape the board reads. Replay is read-only, so selection fields are inert. */
export interface AdaptedCard {
    uuid: string;

    /** Absent for a card the file does not identify: the board then draws the card back. */
    setId?: { set: string; number: number };

    /** A token's numeric card id, which its art is addressed by (SPEC §6.1). */
    id?: string;
    name?: string;
    zone: string;
    controllerId: string;
    ownerId: string;
    type: string;
    cost?: number;
    power?: number;
    hp?: number;
    damage: number;
    exhausted: boolean;
    selected: boolean;
    selectable: boolean;
    parentCardId?: string;
    aspects?: string[];

    /** The card's current keywords, as the file lists them, on whatever kind of card (SPEC §22.1 `keywords`). */
    keywords?: string[];

    /** GameCard's own Sentinel icon flag, set from `keywords`. */
    sentinel?: boolean;

    /** A spent Epic Action (`epicActionUsed`), on a leader or a base. */
    epicActionSpent?: boolean;

    /** Which side of a double-sided leader is up. Absent on every other card; absent is never "back side". */
    onStartingSide?: boolean;

    /** The live board's attack and defend arrows: the attack being resolved at this step (`g.attacker`, `g.defender`). */
    isAttacker?: boolean;
    isDefender?: boolean;

    /**
     * On a card attached to another: what it gives its host ("+2/+1"). `power` and `hp` on such
     * a card are a modifier, not a total (SPEC §22.1), so it carries no `power` or `hp` of its own here.
     */
    statModifier?: string;

    /** The card has lost its abilities (`blank`): any card, not only a unit. */
    isBlanked?: boolean;

    /** The card's current traits, as the file lists them, on whatever kind of card (SPEC §22.1 `traits`). */
    traits?: string[];

    /**
     * What the file says of this card that its picture may not: its current keywords and traits,
     * and that it is blank (`cardFacts`). Shown under the card's hover preview, which every card
     * in every zone has: a card in a hand, a resource, an upgrade, a base, a card in a pile.
     */
    fileFacts?: string;

    /** A base defeated, with or without lethal damage (`defeated`). */
    defeated?: boolean;

    /** A copy of another card (`copyOf`, CR 8.5): GameCard draws the copied card's art and name. */
    clonedCardId?: { set: string; number: number };
    clonedCardName?: string;

    /** Replay-only: the lasting effects that apply to this card, in words. */
    effectNotes?: string[];

    /** A base's Fortify upgrades, as cards. */
    upgrades?: AdaptedCard[];
}

export type { Seat };
export type SeatToPlayerId = Record<Seat, string>;

/** What the replay layers onto a board before it is drawn. All keyed by entity key. */
export interface AdaptOptions {

    /** Entities to glow: what acted or changed in this step. */
    highlight?: ReadonlySet<string>;

    /** The card last played, previewed in the opponent tray as the live board does. */
    lastPlayedCard?: { set: string; number: number };

    /** The lasting effects on each entity, in words. */
    effectNotes?: ReadonlyMap<string, readonly string[]>;
}

/** A pile is only ever drawn, so a count off the file is bounded by what can be shown. */
const MAX_PILE = 200;
const MAX_KEYWORDS = 20;
const SEATS: readonly Seat[] = [1, 2];
const FIXED = new Set(['g', 'p1', 'p2']);
const ARENA: Record<string, string> = { ground: 'groundArena', space: 'spaceArena' };

const isSeat = (v: unknown): v is Seat => v === 1 || v === 2;
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const count = (v: unknown): number => Math.min(Math.max(0, Math.trunc(num(v) ?? 0)), MAX_PILE);
const strings = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max) : []);

/** A card's keywords or traits as the file lists them, made safe to show. Any card may carry them (SPEC §22.1). */
export const cardWords = (e: Entity | undefined, attr: 'keywords' | 'traits'): string[] =>
    strings(e?.a[attr], MAX_KEYWORDS).map((w) => shorten(displayText(w))).filter((w) => w.length > 0);

/**
 * What the file says of a card beyond its picture, in one line: "Keywords: piloting · Traits:
 * pilot, rebel · Blank: it has no abilities". Undefined when the file says none of it. The file
 * holds a card's current keywords and traits, not its printed ones, and on a card that is not a
 * unit in play only the keywords that work where it is.
 */
export function cardFacts(e: Entity): string | undefined {
    const keywords = cardWords(e, 'keywords');
    const traits = cardWords(e, 'traits');
    const parts = [
        keywords.length ? `Keywords: ${keywords.join(', ')}` : '',
        traits.length ? `Traits: ${traits.join(', ')}` : '',
        e.a.blank === true ? 'Blank: it has no abilities' : '',
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : undefined;
}

/**
 * A printed card's set and number from its card id (`SET#NUM`, SPEC §6.1), or undefined for
 * anything else. The id comes from an untrusted file, and `set` lands unencoded in art paths
 * the board wraps in CSS `url(...)`: an id of any other shape names no art.
 */
export function parseSetId(cardId: unknown): { set: string; number: number } | undefined {
    const m = typeof cardId === 'string' ? /^([A-Z0-9]+)#(\d{1,6})$/.exec(cardId) : null;
    return m ? { set: m[1], number: Number(m[2]) } : undefined;
}

/** A token's numeric card id (`TOKEN:<name>#<cardId>`), which addresses its art; undefined when the id carries none. */
export function tokenArtId(cardId: unknown): string | undefined {
    const m = typeof cardId === 'string' ? /^TOKEN:[a-z0-9-]+#(\d{1,20})$/.exec(cardId) : null;
    return m ? m[1] : undefined;
}

const isTokenId = (cardId: unknown): boolean => typeof cardId === 'string' && cardId.startsWith('TOKEN:');

/** The seat whose side an entity is on: its controller, or its owner when it has none (SPEC §7.2). */
export function seatOf(e: Entity | undefined): Seat | undefined {
    return e ? (isSeat(e.controller) ? e.controller : isSeat(e.owner) ? e.owner : undefined) : undefined;
}

/**
 * Entity keys in the order a viewer shows them: by `pos`, an entity's place among the entities
 * that share its zone, its seat and its parent (SPEC §7.3, [W-68]). In a row place 0 is the first
 * card; in a pile (the discard pile) place 0 is the bottom card, so the top card comes last.
 *
 * An entity with no place comes after those that have one, in the order `keys` gives. A file
 * gives none to a card in a hand its viewer cannot see into ([R-18]), and a writer may write
 * none at all: such cards are in a fixed order that says nothing about the game.
 */
export function byPlace(entities: Readonly<Record<string, Entity>>, keys: readonly string[]): string[] {
    const place = (k: string): number => num(entities[k]?.a.pos) ?? Number.POSITIVE_INFINITY;
    return [...keys].sort((x, y) => {
        const a = place(x);
        const b = place(y);
        return a === b ? 0 : a < b ? -1 : 1;
    });
}

/** Whether an entity is a lasting effect, not a card: `kind` `effect`, or no zone at all (SPEC §7.3). */
export function isEffect(e: Entity): boolean {
    return e.a.kind === 'effect' || e.zone === undefined;
}

/**
 * Whether an entity is attached to another as an upgrade or a pilot: the registry's "upgrade"
 * (SPEC §7.3). Its `power` and `hp` are then what it gives its host. A captured card is held
 * too, and is not one.
 */
export function isHeldUpgrade(e: Entity | undefined): boolean {
    return e !== undefined && e.parent !== undefined && (e.rel === 'attached' || e.rel === 'pilot');
}

const signed = (n: number): string => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/**
 * What an attached card gives its host, as the file states it: "+2/+1", or one number when the
 * file holds only one. Undefined when the file states neither, and for a card that gives 0 and 0
 * (a Shield token): there is no modifier to show.
 */
export function statModifierOf(e: Entity): string | undefined {
    const power = num(e.a.power);
    const hp = num(e.a.hp);
    if (power === 0 && hp === 0) return undefined;
    if (power !== undefined && hp !== undefined) return `${signed(power)}/${signed(hp)}`;
    if (power !== undefined) return `${signed(power)} power`;
    return hp !== undefined ? `${signed(hp)} HP` : undefined;
}

/** The board's `type` for an entity. Art needs only "token or not" and "leader"; the rest is the writer's `kind`. */
function typeOf(e: Entity): string {
    const kind = typeof e.a.kind === 'string' ? e.a.kind : undefined;
    if (kind === 'token' || (kind === undefined && isTokenId(e.card))) {
        return e.parent === undefined ? 'tokenUnit' : 'token';
    }
    return kind ?? 'unit';
}

interface CardContext {
    names: CardNames;
    seatToId: SeatToPlayerId;
    opts: AdaptOptions;

    /** The attack being resolved at this step, as entity keys: `g.attacker` and `g.defender`. */
    attack: { atk?: string; def?: string };
}

/** One entity as a board card in `zone`. An entity with no identity becomes a face-down card. */
function cardOf(key: string, e: Entity, zone: string, ctx: CardContext): AdaptedCard {
    const owner = isSeat(e.owner) ? e.owner : 1;
    const side = seatOf(e) ?? owner;
    const known = typeof e.card === 'string';
    const a = e.a;
    const setId = known ? parseSetId(e.card) : undefined;
    const tokenId = known ? tokenArtId(e.card) : undefined;
    const keywords = cardWords(e, 'keywords');
    const traits = cardWords(e, 'traits');
    const facts = cardFacts(e);
    const aspects = strings(a.aspects, 8);
    const held = isHeldUpgrade(e);
    const power = held ? undefined : num(a.power);
    const hp = held ? undefined : num(a.hp);
    const modifier = held ? statModifierOf(e) : undefined;
    const cost = num(a.cost);
    const copy = typeof a.copyOf === 'string' ? parseSetId(a.copyOf) : undefined;
    const notes = ctx.opts.effectNotes?.get(key);
    const card: AdaptedCard = {
        uuid: key,
        ...(setId ? { setId } : {}),
        ...(tokenId ? { id: tokenId } : {}),
        ...(known ? { name: entityName(e, ctx.names) } : {}),
        zone,
        controllerId: ctx.seatToId[side],
        ownerId: ctx.seatToId[owner],
        // A face-down card has no kind in the file (only `exhausted` survives redaction, SPEC
        // §7.3); the board draws the card back for any card with no set and no id.
        type: known ? typeOf(e) : 'unit',
        ...(cost !== undefined ? { cost } : {}),
        ...(power !== undefined ? { power } : {}),
        ...(hp !== undefined ? { hp } : {}),
        ...(modifier !== undefined ? { statModifier: modifier } : {}),
        damage: Math.max(0, num(a.damage) ?? 0),
        exhausted: a.exhausted === true,
        selected: ctx.opts.highlight?.has(key) === true,
        selectable: false,
        ...(aspects.length ? { aspects } : {}),
        ...(keywords.length ? { keywords, sentinel: keywords.some((k) => k === 'sentinel') } : {}),
        ...(a.blank === true ? { isBlanked: true } : {}),
        ...(traits.length ? { traits } : {}),
        ...(facts !== undefined ? { fileFacts: facts } : {}),
        ...(a.epicActionUsed === true ? { epicActionSpent: true } : {}),
        ...(typeof a.onStartingSide === 'boolean' ? { onStartingSide: a.onStartingSide } : {}),
        ...(a.defeated === true ? { defeated: true } : {}),
        // A copy goes by the card it copies (CR 8.5): its art by `copyOf`, its name by `name`.
        ...(copy ? { clonedCardId: copy, clonedCardName: entityName(e, ctx.names) } : {}),
        ...(notes?.length ? { effectNotes: [...notes] } : {}),
    };
    if (ctx.attack.atk === key) card.isAttacker = true;
    if (ctx.attack.def === key) card.isDefender = true;
    return card;
}

/** N face-down placeholders: the part of a hand the file gives only as a count, or a credit pile. */
function facedownStack(n: number, zone: string, owner: string): AdaptedCard[] {
    return Array.from({ length: count(n) }, (_, i) => ({
        uuid: `${owner}:${zone}:${i}`,
        zone, controllerId: owner, ownerId: owner, type: 'unit',
        damage: 0, exhausted: false, selected: false, selectable: false,
    }));
}

/** A seat's leader or base named only by the header, for a board that holds no entity for it. */
function headerCard(cardId: string | undefined, type: 'leader' | 'base', playerId: string, names: CardNames): AdaptedCard {
    const setId = parseSetId(cardId);
    return {
        uuid: `${playerId}:${type}`,
        ...(setId ? { setId } : {}),
        ...(cardId ? { name: names.nameOf(cardId) } : {}),
        zone: 'base', controllerId: playerId, ownerId: playerId, type,
        damage: 0, exhausted: false, selected: false, selectable: false,
    };
}

interface SeatPiles {
    hand: AdaptedCard[];
    discard: AdaptedCard[];
    groundArena: AdaptedCard[];
    spaceArena: AdaptedCard[];
    resources: AdaptedCard[];
    capturedZone: AdaptedCard[];
    leaders: AdaptedCard[];
    bases: AdaptedCard[];
    baseUpgrades: AdaptedCard[];
}

const emptyPiles = (): SeatPiles => ({ hand: [], discard: [], groundArena: [], spaceArena: [], resources: [], capturedZone: [], leaders: [], bases: [], baseUpgrades: [] });

/** The header's leaders and base for a seat, as card ids. */
function headerIds(h: Header, seat: Seat): { leaders: string[]; base: string | undefined } {
    const leaders = (seat === 1 ? h.P1Leader : h.P2Leader) ?? '';
    return { leaders: leaders.split(',').filter((id) => id !== ''), base: seat === 1 ? h.P1Base : h.P2Base };
}

/** Whether an entity is a seat's leader or base: by its `kind` when the writer wrote one ([W-62] is a SHOULD), else by the header. */
function roleOf(e: Entity, h: Header): 'leader' | 'base' | undefined {
    if (e.a.kind === 'leader' || e.a.kind === 'base') return e.a.kind;
    if (e.a.kind !== undefined || typeof e.card !== 'string' || e.zone !== 'base' || e.parent !== undefined || !isSeat(e.owner)) return undefined;
    const ids = headerIds(h, e.owner);
    return e.card === ids.base ? 'base' : ids.leaders.includes(e.card) ? 'leader' : undefined;
}

/**
 * Map a board to the live board's gameState.
 *
 * Each row and pile is laid out by the place the file gives each card (`byPlace`). `seatToId`
 * names the two players to the board components.
 */
export function adaptBoard(sb: StepBoard, file: SwuPgnFile, seatToId: SeatToPlayerId, opts: AdaptOptions = {}): any {
    const board: Board = sb.board;
    const g = board.entities.g?.a ?? {};
    // The arrows are the board's own: an attack is on it only while it is being resolved at a
    // step (SPEC §22.1). One that began and ended inside a step is in its blocks, not here.
    const ref = (v: unknown): string | undefined => (typeof v === 'number' || typeof v === 'string' ? String(v) : undefined);
    const attack = { atk: ref(g.attacker), def: ref(g.defender) };
    const ctx: CardContext = { names: cardNames(file), seatToId, opts, attack };
    const piles: Record<Seat, SeatPiles> = { 1: emptyPiles(), 2: emptyPiles() };
    const get = (id: unknown): Entity | undefined => {
        const key = String(id);
        return Object.prototype.hasOwnProperty.call(board.entities, key) ? board.entities[key] : undefined;
    };

    // One sort for the whole board: each pile below takes its own cards out of it in order.
    const keys = byPlace(board.entities, Object.keys(board.entities).filter((k) => !FIXED.has(k) && !isEffect(board.entities[k])));

    for (const key of keys) {
        const e = board.entities[key];
        const side = seatOf(e);
        if (!side || !isSeat(e.owner)) continue;
        const parent = e.parent !== undefined ? get(e.parent) : undefined;
        const parentKey = e.parent !== undefined ? String(e.parent) : undefined;

        const role = roleOf(e, file.header);
        if (role === 'base') {
            piles[e.owner].bases.push(cardOf(key, e, 'base', ctx));
            continue;
        }
        if (role === 'leader') {
            // LeaderBaseCard reads "deployed" off `zone !== 'base'`. A deployed leader is also in
            // its arena, as a unit or riding a vehicle as its pilot, and is drawn there too.
            const undeployed = e.zone === 'base' && e.parent === undefined;
            piles[e.owner].leaders.push(cardOf(key, e, undeployed ? 'base' : 'leader', ctx));
            if (undeployed) continue;
        }

        // Held by another card: an upgrade or a pilot on its host, a captive under its captor.
        // It is drawn with its host, on the host's side of the board, whoever controls it.
        if (parent && parentKey !== undefined) {
            const hostSide = seatOf(parent) ?? side;
            const onBase = roleOf(parent, file.header) === 'base';
            if (e.rel === 'captured') {
                piles[hostSide].capturedZone.push({ ...cardOf(key, e, 'capturedZone', ctx), parentCardId: parentKey });
            } else if (onBase) {
                piles[hostSide].baseUpgrades.push({ ...cardOf(key, e, 'base', ctx), parentCardId: parentKey });
            } else if (parent.zone !== undefined && ARENA[parent.zone]) {
                const arena = ARENA[parent.zone] as 'groundArena' | 'spaceArena';
                piles[hostSide][arena].push({ ...cardOf(key, e, arena, ctx), parentCardId: parentKey });
            }
            continue;
        }

        switch (e.zone) {
            case 'ground':
            case 'space':
                piles[side][ARENA[e.zone] as 'groundArena' | 'spaceArena'].push(cardOf(key, e, ARENA[e.zone], ctx));
                break;
            case 'hand':
                piles[side].hand.push(cardOf(key, e, 'hand', ctx));
                break;
            case 'resource':
                piles[side].resources.push(cardOf(key, e, 'resources', ctx));
                break;
            case 'discard':
                // A discard pile is its owner's, whoever controlled the card when it left play.
                piles[e.owner].discard.push(cardOf(key, e, 'discard', ctx));
                break;
            default:
                // `deck` (a card being looked at), `setAside`, a captive whose captor has left
                // play, and any zone this viewer does not know: on the board, but in no pile it draws.
                break;
        }
    }

    const players: Record<string, any> = {};
    for (const seat of SEATS) {
        const playerId = seatToId[seat];
        const p = board.entities[`p${seat}`]?.a ?? {};
        const mine = piles[seat];
        const ids = headerIds(file.header, seat);
        const leaders = mine.leaders.length ? mine.leaders : [headerCard(ids.leaders[0], 'leader', playerId, ctx.names)];
        const base = mine.bases[0] ?? headerCard(ids.base, 'base', playerId, ctx.names);
        if (attack.def === `p${seat}`) base.isDefender = true;
        // Credit tokens and the Force token are never entities: they are the seat's `credits` and
        // `force` (SPEC §7.4), read below and looked for nowhere else.
        // `handCount` is every card in the hand, known or not (SPEC §22.1); the entities are the
        // ones this file identifies. A hand the viewer sees into is all entities, each with its
        // place. In one it does not, a known card has no place ([R-18]): the known cards are
        // shown together ahead of the face-down ones, which is a grouping and not where they sit.
        const handCount = num(p.handCount);
        const hand = handCount === undefined
            ? mine.hand
            : [...mine.hand, ...facedownStack(handCount - mine.hand.length, 'hand', playerId)];
        const deck = num(p.deckCount);
        players[playerId] = {
            id: playerId,
            // The board reads the player's aspects (leaders + base) to pick the Force token's art.
            aspects: [...leaders, base].flatMap((c) => c.aspects ?? []),
            user: { username: playerId },
            // Matches the live gameState, where a player carries an array of leaders.
            leaders,
            base: { ...base, upgrades: mine.baseUpgrades },
            hasInitiative: g.initiative === seat,
            isActionPhaseActivePlayer: g.phase === 'action' && g.active === seat,
            // The live board reads `promptState.<field>` without null-guarding promptState. Replay
            // has no prompts, but the object must exist so those reads return undefined.
            promptState: {},
            availableResources: mine.resources.filter((c) => !c.exhausted).length,
            // Absent is "not recorded", never zero: the tray then shows nothing.
            numCardsInDeck: deck === undefined ? undefined : Math.max(0, Math.trunc(deck)),
            forceToken: { active: p.force === true, uuid: `${playerId}:force` },
            cardPiles: {
                hand,
                discard: mine.discard,
                groundArena: mine.groundArena,
                spaceArena: mine.spaceArena,
                resources: mine.resources,
                credits: facedownStack(num(p.credits) ?? 0, 'credits', playerId),
                capturedZone: mine.capturedZone,
            },
        };
    }
    return {
        players,
        phase: typeof g.phase === 'string' ? g.phase : undefined,
        initiativeClaimed: g.initiativeTaken === true,
        // The live board previews the last card played in the opponent tray.
        clientUIProperties: opts.lastPlayedCard ? { lastPlayedCard: opts.lastPlayedCard } : {},
        winners: [],
    };
}
