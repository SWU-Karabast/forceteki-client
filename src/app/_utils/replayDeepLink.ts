/** What a deep link is resolved against: the file's steps, by `seq`. */
export interface StepIndex {
    indexOfSeq(seq: number): number | undefined;
}

/**
 * Resolve a deep-link reference (`?t=`, `?from=`, `?to=`) to a frame index, or null when it
 * names no step of this file.
 *
 * A reference is a step's `seq` (SPEC §18: a step's `seq` names the board at that step), the
 * same in every profile of one game, since a redactor copies each `step` unchanged ([R-10]).
 * A link made against a 1.0 pilot file carries a record seq such as `R4.A.8u`, which names
 * nothing here: the viewer then opens at the start, as §18 says to.
 */
export function resolveStepRef(steps: StepIndex, value: string | number | null | undefined): number | null {
    if (value == null || value === '') return null;
    const text = String(value);
    if (!/^\d+$/.test(text)) return null;
    const seq = Number(text);
    return Number.isSafeInteger(seq) ? steps.indexOfSeq(seq) ?? null : null;
}

/**
 * Whether a link's moment belongs to this file when its bytes do not hash to the link's id (the
 * download with notes, or another profile of the same game): the link names the file's
 * `GameId` (`g`) and every `t`/`from`/`to` it carries is a step this file has. Steps alone
 * prove nothing -- every game has a step 3 -- so a link without `g` is matched by its id alone.
 */
export function linkRefsFound(
    gameIdParam: string | null | undefined, header: { GameId?: unknown },
    steps: StepIndex, refs: readonly (string | null | undefined)[],
): boolean {
    if (!gameIdParam || header.GameId !== gameIdParam) return false;
    const given = refs.filter((r): r is string => r != null && r !== '');
    return given.length > 0 && given.every((r) => resolveStepRef(steps, r) !== null);
}
