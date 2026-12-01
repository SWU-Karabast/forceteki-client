'use client';
import React, { useMemo, useRef, useEffect } from 'react';
import { Box, Typography } from '@mui/material';
import { useReplay } from '@/app/_contexts/Replay.context';
import { displayText } from '@/app/_utils/displayText';
import type { IStoryStepProps } from './ReplayTypes';

/**
 * The game as prose, step by step.
 *
 * When the file has blocks, the lines are the SDK's own `render` of them (SPEC §13, §15),
 * read back per step, so this tab says what any other reader of the file says. When it has
 * none, the lines are what changed on the board between one step and the next, and the tab
 * says so: those are facts about two boards, not an account of who did what.
 *
 * A step's header is the seek target. The file's own `STORY` section, when it has one, is
 * shown as written: its wording is the writer's and no rule depends on it (§13.3).
 */

/** One step of the story. Memoised with stable props (`onSeek` is the context's
 *  `useCallback`'d `seekTo`), so a playback tick re-renders only the steps whose `isCurrent`
 *  flips, not the whole story. */
const StoryStep = React.memo(React.forwardRef<HTMLDivElement, IStoryStepProps>(function StoryStep(
    { step, header, banner, isCurrent, onSeek }, ref,
) {
    return (
        <>
            {banner && <Box component="div" sx={styles.banner}>{banner}</Box>}
            <Box
                ref={ref}
                component="div"
                role="button"
                tabIndex={0}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onSeek(step.index)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSeek(step.index); } }}
                sx={styles.stepHeader(isCurrent)}
            >
                {header}
            </Box>
            {step.lines.map((line, i) => (
                <Box key={i} component="div" sx={styles.line(line.depth)}>{displayText(line.text) || ' '}</Box>
            ))}
        </>
    );
}));

const StoryTab: React.FC = () => {
    const { story, timeline, source, currentIndex, seekTo, positionLabel } = useReplay();

    // A banner at the first step of each round, as the SDK's story has.
    const banners = useMemo(() => {
        const out = new Map<number, string>();
        let round: number | undefined;
        timeline.steps.forEach((s, i) => {
            if (s.round !== undefined && s.round !== round && s.phase !== 'setup') {
                round = s.round;
                out.set(i, `=== Round ${round} ===`);
            }
        });
        return out;
    }, [timeline]);

    const activeRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        activeRef.current?.scrollIntoView({ block: 'nearest' });
    }, [currentIndex]);

    // The opened file's own STORY, shown as written; never the on-screen view's, which has none
    // (a redactor does not copy prose, [R-13]).
    const own = source.file.story;

    return (
        <Box sx={styles.container}>
            {!timeline.hasBlocks && (
                <Typography variant="caption" sx={styles.rebuiltNotice}>
                    This file records the board at each step and no story. The lines below say what changed on the board, not why.
                </Typography>
            )}
            {own && (
                <Box component="details" sx={styles.own}>
                    <Typography component="summary" variant="caption">The story as the file&apos;s writer wrote it</Typography>
                    <Box component="pre" sx={styles.story}>{displayText(own)}</Box>
                </Box>
            )}
            {/* Below md the theme's root font is 10-12px, which takes 0.72rem to about 7px
                on a phone; the 11px floor applies only there. */}
            <Box
                component="div"
                aria-label="Game story"
                sx={styles.story}
            >
                {story.map((step) => {
                    const where = positionLabel(step.index);
                    return (
                        <StoryStep
                            key={step.index}
                            ref={step.index === currentIndex ? activeRef : undefined}
                            step={step}
                            header={`Step ${timeline.steps[step.index].seq}${where ? ` · ${where}` : ''}`}
                            banner={banners.get(step.index)}
                            isCurrent={step.index === currentIndex}
                            onSeek={seekTo}
                        />
                    );
                })}
            </Box>
        </Box>
    );
};

export default StoryTab;

// ----------------Styles----------------//
const styles = {
    line: (depth: number) => ({
        pl: `${1.5 + depth * 1.5}ch`,
        color: depth > 0 ? 'rgba(255,255,255,0.55)' : undefined,
    }),
    banner: {
        color: 'var(--initiative-blue)',
        fontWeight: 700,
        mt: 1,
    },
    stepHeader: (isCurrent: boolean) => ({
        cursor: 'pointer', borderRadius: '3px', mt: 0.5,
        color: isCurrent ? 'white' : 'rgba(255,255,255,0.55)',
        backgroundColor: isCurrent ? 'rgba(255,255,255,0.12)' : 'transparent',
        '&:hover': { backgroundColor: 'rgba(255,255,255,0.07)' },
        '&:focus-visible': { outline: '2px solid var(--selection-blue)', outlineOffset: '-2px' },
    }),
    own: {
        mb: 1.5,
        color: 'rgba(255,255,255,0.7)',
        '& summary': { cursor: 'pointer', color: 'rgba(255,255,255,0.85)' },
    },
    actionLine: (isCurrent: boolean) => ({
        cursor: 'pointer', borderRadius: '3px',
        backgroundColor: isCurrent ? 'rgba(255,255,255,0.12)' : 'transparent',
        '&:hover': { backgroundColor: 'rgba(255,255,255,0.07)' },
        '&:focus-visible': { outline: '2px solid var(--selection-blue)', outlineOffset: '-2px' },
    }),
    container: {
        p: 1.5,
    },
    story: {
        m: 0, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: { xs: 'max(11px, 0.72rem)', md: '0.72rem' }, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
        overflowX: 'auto', color: 'rgba(255,255,255,0.8)',
    },
    rebuiltNotice: {
        color: 'rgba(255,200,87,0.9)',
        display: 'block',
        mb: 1,
    },
};
