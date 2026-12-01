import type React from 'react';
import type { SxProps, Theme } from '@mui/material';
import type { Annotation, Seat } from '@swupgn/format';
import type { ThreadNode } from '@/app/_utils/annotationThreads';
import type { OpenedReplay } from '@/app/_utils/swupgnOpen';
import type { StepStory } from '@/app/_utils/swupgnStory';
import type { RoundResourcing } from '@/app/_utils/replayInsights';

export interface IAnnotationBadgeProps {
    nag?: string;
    size?: number;
}

export interface IFileUploadProps {
    onReplayLoaded: (replay: OpenedReplay, content: string) => void;
}

export interface IPlaybackOptionsProps {
    anchorEl: HTMLElement | null;
    onClose: () => void;
}

export interface ISeekRowProps {
    onClick: () => void;
    disabled?: boolean;
    label?: string;

    /** A row that toggles something on and off (a reveal, a filter) rather than seeking. */
    pressed?: boolean;

    /** A row that opens and closes a detail panel below it. */
    expanded?: boolean;
    sx?: SxProps<Theme>;
    children: React.ReactNode;
}

export interface IMoveRowProps {
    step: StepStory;
    isCurrent: boolean;
    annotated: boolean;
    onSeek: (index: number) => void;
}

export interface IStoryStepProps {
    step: StepStory;

    /** "Step 12 · Round 2, Action Phase": the line that seeks to the step. */
    header: string;

    /** A round banner to print above the step, when it opens a round. */
    banner?: string;
    isCurrent: boolean;
    onSeek: (index: number) => void;
}

export interface ILastActionCaptionProps {

    /** The side panel is open; from md up it sits beside the board, so the caption centres on the board. */
    panelOpen: boolean;
}

export interface IReplayAnimatorProps {
    containerRef: React.RefObject<HTMLElement | null>;
}

// The replay page owns `collapsed`, so the board can make room for the open panel.
export interface IReplayPanelProps {
    collapsed: boolean;
    setCollapsed: (collapsed: boolean) => void;
}

export interface ISeatDeckProps {
    seat: Seat;
    name: string;
    reveal: boolean;
}

// A note carries a client `_id` and `ts` while in the working copy; a file's note carries neither.
export type Note = Annotation & { _id?: string; ts?: number };

export interface INagPickerProps {
    value: string;
    onChange: (v: string) => void;
}

export interface IComposerProps {

    /** The step the playhead is on: where an empty draft would be posted. */
    seq: number;
    onSubmit: (text: string, nag: string, seq: number) => void;
    withNag?: boolean;
    placeholder: string;
    compact?: boolean;
}

export interface INoteCardProps {
    node: ThreadNode<Note>;
    onReply: (parentId: string, seq: number, text: string) => void;
    onDelete: (id: string) => void;
    depth?: number;
}

export interface IPlayerColumnProps {
    seat: Seat;
    name: string;
    rows: RoundResourcing[];

    /** Whether the file has blocks, and so the counts of plays, payments and draws. */
    hasCounts: boolean;
    onSeek: (index: number) => void;
}
