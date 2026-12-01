import { displayText } from './displayText';
import type { StepInfo } from './swupgnTimeline';

/** A phase as the file names it (`g.phase`: setup, action or regroup), for a label. */
export function phaseLabel(phase: string | undefined): string {
    switch (phase) {
        case 'setup': return 'Setup';
        case 'action': return 'Action';
        case 'regroup': return 'Regroup';
        // An open vocabulary a later version may add to: shown as written, made safe.
        default: return phase ? displayText(phase) : '';
    }
}

/** "Round 2, Action Phase" for a step, from the board's own `g.round` and `g.phase`. Empty when the file states neither. */
export function formatRoundPhase(step: Pick<StepInfo, 'round' | 'phase'> | undefined): string {
    if (!step) return '';
    const phase = phaseLabel(step.phase);
    // Setup is before round 1 whatever number the writer gives it (the registry says 0, and a
    // writer may already say 1): "Setup" alone reads right for both.
    if (step.phase === 'setup') return 'Setup';
    const round = step.round !== undefined ? `Round ${step.round}` : '';
    return [round, phase ? `${phase} Phase` : ''].filter(Boolean).join(', ');
}

export interface ChapterMark { value: number; label: string; kind: 'round' | 'phase' }

/**
 * Scrubber landmarks: a mark at the first step of each round and a tick at the first step of
 * each phase, as frame indices. Read off the boards (`g.round`, `g.phase`), so a file with no
 * story has them too.
 */
export function chapterMarks(steps: readonly Pick<StepInfo, 'round' | 'phase'>[]): ChapterMark[] {
    const out: ChapterMark[] = [];
    let round: number | undefined;
    let phase: string | undefined;
    steps.forEach((s, i) => {
        // Setup belongs to no round on the scrubber: its mark is the phase tick.
        if (s.round !== undefined && s.round !== round && s.phase !== 'setup') {
            out.push({ value: i, label: `R${s.round}`, kind: 'round' });
            round = s.round;
        }
        if (s.phase !== undefined && s.phase !== phase) {
            out.push({ value: i, label: phaseLabel(s.phase), kind: 'phase' });
            phase = s.phase;
        }
    });
    return out;
}
