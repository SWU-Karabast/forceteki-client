// The MEASUREMENT seam between the live board DOM and the pure animation planner:
// everything `planBeat` needs about where things are on screen, read in one pass
// off a committed frame. Keeping it here (rather than inline in the animator)
// means the data-card-uuid / data-testid / data-card-type selectors live in exactly one place.
import type { Seat } from '@swupgn/format';
import type { Snap } from './animPrimitives';
import type { Snapshot } from './frameAnimationPlan';

export type { Snapshot };

// The copy is taken NOW, not when the clone is built: by then stage.hide may have set the live
// node's opacity to 0, or React may have reused it for another card (a deployed leader's slot).
const rectOf = (el: HTMLElement, copy: boolean): Snap | null => {
    const r = el.getBoundingClientRect();
    return r.width === 0 || r.height === 0 ? null : { x: r.left, y: r.top, w: r.width, h: r.height, copy: copy ? el.cloneNode(true) as Element : null };
};

const esc = (s: string) => CSS.escape(s);

/** The measured rect of an element that is only ever a reference point (no clone). */
export const snapOf = (el: HTMLElement | null): Snap | null => (el ? rectOf(el, false) : null);

export function createBoardGeometry(container: HTMLElement) {
    return {
        measureAll(): Snapshot {
            const m: Snapshot = new Map();
            container.querySelectorAll<HTMLElement>('[data-card-uuid]').forEach((el) => {
                const u = el.getAttribute('data-card-uuid');
                if (!u || m.has(u)) return;                     // first (outermost) wins; clones are cleared before measuring
                const s = rectOf(el, true); if (s) m.set(u, s);
            });
            return m;
        },
        pile(kind: 'resource' | 'discard', playerId: string): Snap | null {
            return snapOf(container.querySelector<HTMLElement>(`[data-testid="${kind}-pile-${esc(playerId)}"]`));
        },
        hidden(playerId: string): Snap[] {
            return [...container.querySelectorAll<HTMLElement>(`[data-card-uuid^="${esc(playerId)}:hand:"]`)].map((el) => rectOf(el, true)).filter((s): s is Snap => !!s);
        },
        arenaBand() {
            const el = container.querySelector<HTMLElement>('[data-testid="gameboard-board-wrapper"]');
            const r = el?.getBoundingClientRect();
            return r ? { top: r.top, bottom: r.bottom } : { top: 0, bottom: 0 };
        },

        /** The two base cards, keyed by seat. A base card renders its SET#NUM id as its
         *  `data-card-uuid`, so the planner's `base@<seat>` has no node of its own to
         *  find: Board lays the opponent's row out first, so the perspective player's
         *  base is the SECOND of the two in DOM order. */
        bases(bottomSeat: Seat): Record<Seat, HTMLElement | null> {
            const els = container.querySelectorAll<HTMLElement>('[data-card-type="base"]');
            const top: Seat = bottomSeat === 1 ? 2 : 1;
            return { [top]: els[0] ?? null, [bottomSeat]: els[1] ?? null } as Record<Seat, HTMLElement | null>;
        },
    };
}
