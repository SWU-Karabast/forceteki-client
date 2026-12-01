'use client';
import React, { useEffect, useCallback, useMemo, useState } from 'react';
import { Box, IconButton, MenuItem, Select, Slider, Tooltip, Typography, ToggleButton, ToggleButtonGroup } from '@mui/material';
import {
    PlayArrow,
    Pause,
    SkipPrevious,
    SkipNext,
    SwapHoriz,
    Tune,
} from '@mui/icons-material';
import { useReplay } from '@/app/_contexts/Replay.context';
import type { FileView } from '@/app/_utils/swupgnOpen';
import { SPEEDS } from '@/app/_utils/replayTiming';
import PlaybackOptions from './PlaybackOptions';
import { REPLAY_TRANSPORT_HEIGHT } from '@/app/_constants/replayLayout';

/** A view in words (SPEC §10.1). A seat's view holds only what that seat could know. */
const VIEW_LABEL: Record<`${FileView}`, string> = {
    full: 'Full record',
    1: 'Player 1\'s view',
    2: 'Player 2\'s view',
    public: 'Public view',
};

const TransportControls: React.FC = () => {
    const {
        isPlaying,
        play,
        pause,
        stepForward,
        stepBack,
        speed,
        setSpeed,
        currentIndex,
        totalFrames,
        chapterMarks,
        positionLabel,
        seekTo,
        togglePerspective,
        currentPerspective,
        view,
        viewChoices,
        setView,
    } = useReplay();

    const [optionsAnchor, setOptionsAnchor] = useState<HTMLElement | null>(null);
    const currentRound = positionLabel(currentIndex);

    // One DOM node per mark. A file with thousands of rounds is hostile, not a game; keep the
    // landmarks legible and bounded. The marks carry frame indices, the slider's own unit.
    const roundMarks = useMemo(() => chapterMarks.filter((m) => m.kind === 'round'), [chapterMarks]);
    const phaseMarks = useMemo(() => chapterMarks.filter((m) => m.kind === 'phase'), [chapterMarks]);
    const sliderMarks = useMemo(() => {
        const MAX_MARKS = 100;
        return roundMarks.length <= MAX_MARKS
            ? roundMarks
            : roundMarks.filter((_, i) => i % Math.ceil(roundMarks.length / MAX_MARKS) === 0);
    }, [roundMarks]);

    const formatPosition = (value: number) => positionLabel(value) || `${value + 1} / ${totalFrames}`;

    const handlePlayPause = useCallback(() => {
        if (isPlaying) pause();
        else play();
    }, [isPlaying, play, pause]);

    const handleSpeedChange = useCallback((_: React.MouseEvent<HTMLElement>, newSpeed: number | null) => {
        if (newSpeed !== null) setSpeed(newSpeed);
    }, [setSpeed]);

    const handleSliderChange = useCallback((_: Event, value: number | number[]) => {
        seekTo(value as number);
    }, [seekTo]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Global shortcuts apply only when nothing interactive has focus. Arrows only
            // back off for an actual text/slider control — a focused move row (a SeekRow,
            // role="button") used to swallow them too, which is why clicking a row then
            // pressing an arrow did nothing.
            const target = e.target as HTMLElement | null;
            // [role="tab"] stays in this list (unlike [role="button"], deliberately excluded
            // above) so the panel's tablist (ReplayPanel.tsx) can roll its own ArrowLeft/Right
            // without a global step also firing. .MuiPopover-root covers the playback-options
            // popover so arrows don't step the replay while it has focus.
            if (target?.closest?.('input, textarea, select, [role="slider"], [role="tab"], [role="dialog"], .MuiPopover-root, [contenteditable="true"]')) return;
            // Space still backs off a focused button/link/tab so it activates that control
            // instead of double-firing play/pause.
            if (e.key === ' ' && target?.closest?.('button, [role="button"], a[href], [role="tab"]')) return;
            // Alt/Cmd/Ctrl chords are the browser's (Back, line start).
            if (e.altKey || e.metaKey || e.ctrlKey) return;

            switch (e.key) {
                case ' ':
                    e.preventDefault();
                    handlePlayPause();
                    break;
                case 'ArrowLeft':
                    e.preventDefault();
                    stepBack();
                    break;
                case 'ArrowRight':
                    e.preventDefault();
                    stepForward();
                    break;
                case '[': {
                    const currentSpeedIdx = (SPEEDS as readonly number[]).indexOf(speed);
                    if (currentSpeedIdx > 0) setSpeed(SPEEDS[currentSpeedIdx - 1]);
                    break;
                }
                case ']': {
                    const currentSpeedIdx = (SPEEDS as readonly number[]).indexOf(speed);
                    if (currentSpeedIdx < SPEEDS.length - 1) setSpeed(SPEEDS[currentSpeedIdx + 1]);
                    break;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handlePlayPause, stepBack, stepForward, speed, setSpeed]);

    return (
        <Box
            sx={styles.bar}
        >
            <Tooltip title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}>
                <IconButton aria-label={isPlaying ? 'Pause' : 'Play'} onClick={handlePlayPause} sx={styles.iconButton}>
                    {isPlaying ? <Pause /> : <PlayArrow />}
                </IconButton>
            </Tooltip>

            <Tooltip title="Step back (←)">
                <span>
                    <IconButton aria-label="Step back" onClick={stepBack} disabled={currentIndex === 0} sx={styles.iconButton}>
                        <SkipPrevious />
                    </IconButton>
                </span>
            </Tooltip>

            <Tooltip title="Step forward (→)">
                <span>
                    <IconButton aria-label="Step forward" onClick={stepForward} disabled={currentIndex >= totalFrames - 1} sx={styles.iconButton}>
                        <SkipNext />
                    </IconButton>
                </span>
            </Tooltip>

            {/* Visually hidden, but the units matter: MUI's sx reads a bare 0-1 number on
                width/height as a PERCENTAGE, so `width: 1` was 100% — a 375px child inside a
                375px bar that already had padding, pushing scrollWidth to 381 and giving the
                fixed bar a horizontal overflow on a phone. `clip` hid it, so it only showed
                up as a bar that could be nudged sideways. */}
            <Box aria-live="polite" sx={styles.liveRegion}>
                {/* Silent during autoplay: at 8x that was several announcements a second, and
                    a screen reader never finished one before the next arrived. */}
                {isPlaying ? '' : `Step ${currentIndex + 1} of ${totalFrames}${currentRound ? `, ${currentRound}` : ''}`}
            </Box>
            <Box sx={styles.sliderWrap}>
                <Slider
                    aria-label="Replay position"
                    getAriaValueText={formatPosition}
                    value={currentIndex}
                    min={0}
                    max={Math.max(0, totalFrames - 1)}
                    marks={sliderMarks}
                    onChange={handleSliderChange}
                    valueLabelDisplay="auto"
                    valueLabelFormat={formatPosition}
                    sx={styles.slider}
                />
                {/* Phase ticks: a second row under the track. MUI marks are one style for the
                    whole slider, so a round mark (10px, labelled) and a phase tick (5px, bare)
                    can't share the `marks` prop -- these are plain positioned divs instead. */}
                <Box aria-hidden sx={styles.phaseTicks}>
                    {phaseMarks.map((m) => (
                        <Box
                            key={m.value}
                            sx={styles.phaseTick(totalFrames > 1 ? (m.value / (totalFrames - 1)) * 100 : 0)}
                        />
                    ))}
                </Box>
            </Box>

            {/* Everything below is hidden on a phone. The bar is a fixed 60px row, and at
                375px the labels + speed group leave the slider about 45px — narrow enough
                that the round marks collapse into each other and scrubbing is guesswork.
                Nothing here is the only copy of its information: position and round both
                ride the slider's value label, and the perspective is in the swap button's
                aria-label. Playback speed is the one real loss; stepping and scrubbing
                still work, and a speed picker that survives 375px needs a menu, not a row.
                The row returns at md (900px), not sm: at 600px it squeezes the scrubber. */}
            <Typography variant="body2" sx={styles.position}>
                {currentIndex + 1} / {totalFrames}
            </Typography>

            {currentRound && (
                <Typography variant="body2" sx={styles.round}>
                    {currentRound}
                </Typography>
            )}

            <ToggleButtonGroup
                aria-label="Playback speed"
                value={speed}
                exclusive
                onChange={handleSpeedChange}
                size="small"
                sx={styles.speedGroup}
            >
                {SPEEDS.map((s) => (
                    <ToggleButton key={s} value={s} aria-label={`${s} times speed`}>
                        {s}x
                    </ToggleButton>
                ))}
            </ToggleButtonGroup>

            {/* Whose view of the game is on screen. Only a full record holds enough to be shown
                as another view; any other file is its own view and says which. */}
            {viewChoices.length > 1 ? (
                <Select
                    size="small"
                    value={String(view)}
                    onChange={(e) => setView(viewChoices.find((v) => String(v) === e.target.value) ?? view)}
                    inputProps={{ 'aria-label': 'Whose view of the game to show' }}
                    MenuProps={{ sx: styles.viewMenu }}
                    sx={styles.viewSelect}
                >
                    {viewChoices.map((v) => (
                        <MenuItem key={String(v)} value={String(v)}>{VIEW_LABEL[String(v) as keyof typeof VIEW_LABEL]}</MenuItem>
                    ))}
                </Select>
            ) : (
                <Typography variant="body2" sx={styles.viewLabel}>
                    {VIEW_LABEL[String(view) as keyof typeof VIEW_LABEL]}
                </Typography>
            )}
            <Tooltip title={`${currentPerspective} is at the bottom — turn the table`}>
                <IconButton
                    aria-label={`${currentPerspective} is at the bottom. Turn the table`}
                    onClick={togglePerspective}
                    sx={styles.iconButton}
                >
                    <SwapHoriz />
                </IconButton>
            </Tooltip>

            {/* Visible at every breakpoint since it's the phone's only route to playback
                options once the speed group hides. */}
            <Tooltip title="Playback options">
                <IconButton aria-label="Playback options" onClick={(e) => setOptionsAnchor(e.currentTarget)} sx={styles.iconButton}>
                    <Tune />
                </IconButton>
            </Tooltip>
            <PlaybackOptions anchorEl={optionsAnchor} onClose={() => setOptionsAnchor(null)} />
        </Box>
    );
};

export default TransportControls;

// ----------------Styles----------------//
const styles = {
    bar: {
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        height: `${REPLAY_TRANSPORT_HEIGHT}px`,
        backgroundColor: 'rgba(0, 0, 0, 0.85)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        px: { xs: 0.75, sm: 2 },
        gap: { xs: 0.25, sm: 1.5 },
        zIndex: 1300,
        borderTop: '1px solid rgba(255,255,255,0.1)',
    },
    iconButton: {
        color: 'white',
    },
    liveRegion: {
        position: 'absolute', width: '1px', height: '1px', overflow: 'hidden',
        clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap',
    },
    sliderWrap: {
        position: 'relative',
        flex: 1,
        mx: { xs: 0.5, sm: 1 },
    },
    slider: {
        color: 'var(--initiative-blue)',
        '& .MuiSlider-thumb': { width: 14, height: 14 },
        '& .MuiSlider-mark': {
            width: '3px',
            height: '10px',
            borderRadius: 1,
            backgroundColor: 'rgba(255,255,255,0.5)',
        },
        '& .MuiSlider-markActive': { backgroundColor: 'var(--selection-blue)' },
        '& .MuiSlider-valueLabel': {
            backgroundColor: 'rgba(0,0,0,0.85)',
            fontSize: { xs: 'max(11px, 0.7rem)', md: '0.7rem' },
        },
    },
    phaseTicks: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: '22px',
        height: '5px',
        pointerEvents: 'none',
    },
    phaseTick: (leftPercent: number) => ({
        position: 'absolute',
        left: `${leftPercent}%`,
        width: '1px',
        height: '5px',
        backgroundColor: 'rgba(255,255,255,0.35)',
        transform: 'translateX(-50%)',
    }),
    position: {
        display: { xs: 'none', md: 'block' },
        color: 'rgba(255,255,255,0.7)', minWidth: '70px', textAlign: 'center',
    },
    round: {
        display: { xs: 'none', md: 'block' },
        color: 'rgba(255,255,255,0.5)', minWidth: '140px', textAlign: 'center',
    },
    speedGroup: {
        display: { xs: 'none', md: 'flex' },
        '& .MuiToggleButton-root': {
            color: 'rgba(255,255,255,0.5)',
            borderColor: 'rgba(255,255,255,0.2)',
            px: 1,
            py: 0.25,
            fontSize: '0.75rem',
            '&.Mui-selected': {
                color: 'var(--initiative-blue)',
                backgroundColor: 'rgba(0,186,255,0.15)',
            },
        },
    },
    viewLabel: {
        display: { xs: 'none', md: 'block' },
        color: 'rgba(255,255,255,0.7)', minWidth: '96px', textAlign: 'right', whiteSpace: 'nowrap',
    },
    viewSelect: {
        display: { xs: 'none', md: 'inline-flex' },
        color: 'rgba(255,255,255,0.85)',
        fontSize: '0.8rem',
        minWidth: '132px',
        '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.2)' },
        '& .MuiSelect-icon': { color: 'rgba(255,255,255,0.6)' },
    },
    // Above the transport bar (1300) and the replay panel (1305), like the playback options.
    viewMenu: {
        zIndex: 1400,
    },
};
