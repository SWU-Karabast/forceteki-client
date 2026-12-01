import type React from 'react';
import type { SxProps, Theme } from '@mui/material';
import type { OpenedReplay } from '@/app/_utils/swupgnOpen';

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
