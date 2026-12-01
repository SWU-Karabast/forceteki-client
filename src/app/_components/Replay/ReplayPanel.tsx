'use client';
import React, { useState } from 'react';
import { Box, Typography, IconButton, Tooltip, Snackbar, CircularProgress, Button } from '@mui/material';
import {
    ChevronRight, ChevronLeft, FormatListBulleted, BarChartOutlined, CallSplitOutlined, MenuBookOutlined, StyleOutlined,
    ViewDayOutlined, ChatBubbleOutline,
    LinkOutlined, FileDownloadOutlined, DescriptionOutlined,
    ContentCut, FirstPage, LastPage, MovieCreationOutlined,
} from '@mui/icons-material';
import { useReplay } from '@/app/_contexts/Replay.context';
import { useReplayAnnotations } from '@/app/_contexts/ReplayAnnotations.context';
import { downloadClipWebm } from '@/app/_utils/exportClipWebm';
import MovesTab from './MovesTab';
import FileHealth from './FileHealth';
import ActiveEffects from './ActiveEffects';
import DeckTab from './DeckTab';
import StoryTab from './StoryTab';
import ResourcingReport from './ResourcingReport';
import DecisionReview from './DecisionReview';
import TurnDigests from './TurnDigests';
import DiscussionTab from './DiscussionTab';
import { formatGameMeta } from '@/app/_utils/replayHeader';
import { displayText } from '@/app/_utils/displayText';
import { REPLAY_HEADER_HEIGHT, REPLAY_PANEL_WIDTH, REPLAY_TRANSPORT_HEIGHT } from '@/app/_constants/replayLayout';
import type { IReplayPanelProps } from './ReplayTypes';

type TabKey = 'story' | 'moves' | 'deck' | 'resourcing' | 'decisions' | 'digest' | 'discussion';
// `short` is the name printed under the icon in the open panel (7 columns of ~40px on a phone);
// `label` is the full name for the tooltip and screen readers.
const TABS: { key: TabKey; label: string; short: string; Icon: React.ElementType; Body: React.FC }[] = [
    { key: 'story', label: 'Story', short: 'Story', Icon: MenuBookOutlined, Body: StoryTab },
    { key: 'moves', label: 'Moves', short: 'Moves', Icon: FormatListBulleted, Body: MovesTab },
    { key: 'deck', label: 'Deck', short: 'Deck', Icon: StyleOutlined, Body: DeckTab },
    { key: 'resourcing', label: 'Resourcing', short: 'Res.', Icon: BarChartOutlined, Body: ResourcingReport },
    { key: 'decisions', label: 'Decisions', short: 'Picks', Icon: CallSplitOutlined, Body: DecisionReview },
    { key: 'digest', label: 'Digest', short: 'Digest', Icon: ViewDayOutlined, Body: TurnDigests },
    { key: 'discussion', label: 'Discussion', short: 'Notes', Icon: ChatBubbleOutline, Body: DiscussionTab },
];

const PANEL_BG = 'rgba(8,11,17,0.94)';
const BORDER = '1px solid rgba(255,255,255,0.1)';

const ReplayPanel: React.FC<IReplayPanelProps> = ({ collapsed, setCollapsed }) => {
    const {
        source, file, totalFrames, replayId, currentIndex, timeline, downloadTextLog,
        clip, setClipStart, setClipEnd, clearClip, story, transitionsAt,
    } = useReplay();
    const { downloadWithAnnotations } = useReplayAnnotations();
    // The opened file's header: a share link and the file's meta line are about the file, not the view on screen.
    const header = source.file.header;
    const gameMeta = formatGameMeta(header);
    const [tab, setTab] = useState<TabKey>('moves');
    const [snack, setSnack] = useState<string | null>(null);
    const [recording, setRecording] = useState(false);

    if (totalFrames === 0) return null;

    const copy = (url: string, msg: string) => {
        navigator.clipboard?.writeText(url).then(() => setSnack(msg)).catch(() => setSnack('Copy failed'));
    };
    // A link names the stored copy; without one (the IndexedDB save failed) it would open nothing.
    const linkable = () => {
        if (!replayId) setSnack('Not saved in this browser, so a link would not open this replay');
        return !!replayId;
    };
    // The GameId rides along so a recipient's copy whose bytes differ (the download with notes,
    // or another view of the same game) still matches the link's moment.
    const linkBase = () => `${window.location.origin}/Replay?id=${encodeURIComponent(replayId!)}${header.GameId ? `&g=${encodeURIComponent(String(header.GameId))}` : ''}`;
    // A moment is a step's `seq` (SPEC §18), the same number in every view of the game.
    const seqOf = (i: number) => encodeURIComponent(String(timeline.steps[i]?.seq ?? i));
    const shareMoment = () => {
        if (!linkable()) return;
        copy(`${linkBase()}&t=${seqOf(currentIndex)}`,
            'Link copied — send the .swupgn with it, the replay lives in your browser');
    };
    const copyClipLink = () => {
        if (!clip || !linkable()) return;
        copy(`${linkBase()}&from=${seqOf(clip.start)}&to=${seqOf(clip.end)}`,
            'Clip link copied — send the .swupgn with it, the replay lives in your browser');
    };
    const downloadNotes = () => downloadWithAnnotations();
    // The clip records the view on screen: a seat's view of a full record exports that view.
    const exportWebm = async () => {
        if (recording) return;
        setRecording(true);
        try {
            await downloadClipWebm({
                file, timeline, start: clip?.start ?? 0, end: clip?.end ?? totalFrames - 1,
                captionOf: (i) => story[i]?.label ?? '', transitionsAt,
            });
        } catch (e) {
            setSnack(e instanceof Error ? e.message : 'Clip export failed');
        } finally {
            setRecording(false);
        }
    };

    // Collapsed: a thin rail of tab icons on the right edge; clicking opens to that tab.
    if (collapsed) {
        return (
            <Box sx={styles.rail}>
                <Tooltip title="Open panel" placement="left">
                    <IconButton size="small" aria-label="Expand panel" onClick={() => setCollapsed(false)} sx={styles.expandButton}><ChevronLeft /></IconButton>
                </Tooltip>
                {TABS.map(({ key, label, Icon }) => (
                    <Tooltip key={key} title={label} placement="left">
                        <IconButton size="small" aria-label={`${label} tab`} onClick={() => { setTab(key); setCollapsed(false); }} sx={styles.tabBtn(false)}>
                            <Icon sx={{ fontSize: 19 }} />
                        </IconButton>
                    </Tooltip>
                ))}
            </Box>
        );
    }

    const Body = (TABS.find((t) => t.key === tab) ?? TABS[0]).Body;

    return (
        <Box sx={styles.panel}>
            {/* Header */}
            <Box sx={styles.header}>
                <Box sx={styles.headerText}>
                    <Typography variant="body2" sx={styles.title}>
                        {(displayText(header.P1) || 'Player 1')} vs {(displayText(header.P2) || 'Player 2')}
                    </Typography>
                    {/* Whose view the file is, how long the game took and which game of its match
                        it is, each when the file says (SPEC §5.2). Absent tags print nothing
                        rather than a placeholder. The tooltip shows the whole line once the
                        panel narrows and it clips. */}
                    {gameMeta && (
                        <Tooltip title={gameMeta}>
                            <Typography variant="caption" sx={styles.gameMeta}>
                                {gameMeta}
                            </Typography>
                        </Tooltip>
                    )}
                </Box>
                <Tooltip title="Collapse panel"><IconButton size="small" onClick={() => setCollapsed(true)} sx={styles.actionButton}><ChevronRight /></IconButton></Tooltip>
            </Box>

            {/* What the validator and the header say about the file. */}
            <Box sx={styles.fileHealth}>
                <FileHealth />
            </Box>

            {/* What is in force at this step: lasting effects, spent limited abilities. */}
            <ActiveEffects />

            {/* Action toolbar (share / download / clip) */}
            <Box sx={styles.toolbar}>
                <Tooltip title="Copy link to this moment (send the .swupgn alongside it)"><IconButton size="small" onClick={shareMoment} sx={styles.actionButton}><LinkOutlined sx={{ fontSize: 18 }} /></IconButton></Tooltip>
                <Tooltip title="Download .swupgn (with notes)"><IconButton size="small" onClick={downloadNotes} sx={styles.actionButton}><FileDownloadOutlined sx={{ fontSize: 18 }} /></IconButton></Tooltip>
                <Tooltip title="Download text log"><IconButton size="small" onClick={downloadTextLog} sx={styles.actionButton}><DescriptionOutlined sx={{ fontSize: 18 }} /></IconButton></Tooltip>
                <Box sx={styles.divider} />
                <Tooltip title="Set clip start"><IconButton size="small" onClick={setClipStart} sx={styles.actionButton}><FirstPage sx={{ fontSize: 18 }} /></IconButton></Tooltip>
                <Tooltip title="Set clip end"><IconButton size="small" onClick={setClipEnd} sx={styles.actionButton}><LastPage sx={{ fontSize: 18 }} /></IconButton></Tooltip>
                <Typography variant="caption" sx={styles.clipRange(!!clip)}>
                    {clip ? `${timeline.steps[clip.start]?.seq ?? clip.start}–${timeline.steps[clip.end]?.seq ?? clip.end}` : 'clip'}
                </Typography>
                {/* The span keeps the tooltip alive while the button is disabled, but it also
                    takes the tooltip's aria-label, so the button names itself. */}
                <Tooltip title="Copy clip link"><span><IconButton size="small" aria-label="Copy clip link" onClick={copyClipLink} disabled={!clip} sx={styles.clipLinkButton(!!clip)}><ContentCut sx={{ fontSize: 16 }} /></IconButton></span></Tooltip>
                <Tooltip title="Export clip as .webm"><span><IconButton size="small" aria-label="Export clip as webm" onClick={exportWebm} disabled={recording} sx={styles.actionButton}>{recording ? <CircularProgress size={15} sx={styles.spinner} /> : <MovieCreationOutlined sx={{ fontSize: 18 }} />}</IconButton></span></Tooltip>
                {clip && (
                    <Button size="small" onClick={clearClip} aria-label="Clear clip" sx={styles.clearClip}>
                        clear
                    </Button>
                )}
            </Box>

            {/* Tab strip. Arrow keys move between tabs, as a tablist is expected to. */}
            <Box
                role="tablist"
                aria-label="Replay panel sections"
                onKeyDown={(e) => {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                    e.preventDefault();
                    const i = TABS.findIndex((t) => t.key === tab);
                    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
                    setTab(next.key);
                    (e.currentTarget.querySelector(`[data-tab="${next.key}"]`) as HTMLElement | null)?.focus();
                }}
                sx={styles.tabStrip}
            >
                {TABS.map(({ key, label, short, Icon }) => (
                    <Tooltip key={key} title={label}>
                        <IconButton size="small" role="tab" id={`replay-tab-${key}`} data-tab={key} aria-selected={tab === key} aria-controls="replay-tabpanel" tabIndex={tab === key ? 0 : -1} aria-label={`${short === label ? label : `${short}: ${label}`} tab`} onClick={() => setTab(key)} sx={{ ...styles.tabBtn(tab === key), ...styles.tab }}>
                            <Icon sx={{ fontSize: 18 }} />
                            {/* A tooltip never shows on touch: the open panel prints each tab's name. */}
                            {/* The accessible name starts with this text, so "click Notes" finds the tab by voice. */}
                            <Typography component="span" variant="tabLabel" aria-hidden sx={styles.tabLabel}>{short}</Typography>
                        </IconButton>
                    </Tooltip>
                ))}
            </Box>

            {/* Active tab body */}
            <Box id="replay-tabpanel" role="tabpanel" aria-labelledby={`replay-tab-${tab}`} sx={styles.tabPanel}>
                <Body />
            </Box>

            <Snackbar open={!!snack} autoHideDuration={2200} onClose={() => setSnack(null)} message={snack ?? ''} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
        </Box>
    );
};

export default ReplayPanel;

// ----------------Styles----------------//
const styles = {
    tabBtn: (active: boolean) => ({
        color: active ? 'var(--initiative-blue)' : 'rgba(255,255,255,0.55)',
        backgroundColor: active ? 'rgba(0,186,255,0.12)' : 'transparent',
        borderRadius: '6px',
    }),
    rail: {
        position: 'fixed', top: REPLAY_HEADER_HEIGHT, right: 0, bottom: REPLAY_TRANSPORT_HEIGHT, width: 48, zIndex: 1305,
        backgroundColor: PANEL_BG, borderLeft: BORDER, display: 'flex', flexDirection: 'column',
        alignItems: 'center', py: 1, gap: 0.5,
    },
    expandButton: {
        color: 'white',
    },
    panel: {
        position: 'fixed', top: REPLAY_HEADER_HEIGHT, right: 0, bottom: REPLAY_TRANSPORT_HEIGHT, width: { xs: '88vw', sm: REPLAY_PANEL_WIDTH }, zIndex: 1305,
        backgroundColor: PANEL_BG, borderLeft: BORDER, backdropFilter: 'blur(10px)',
        display: 'flex', flexDirection: 'column',
    },
    header: {
        display: 'flex',
        alignItems: 'center',
        px: 1.5,
        py: 1,
        borderBottom: BORDER,
        gap: 1,
    },
    headerText: {
        flex: 1,
        overflow: 'hidden',
    },
    title: {
        color: 'white',
        fontWeight: 700,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    gameMeta: {
        display: 'block',
        color: 'rgba(255,255,255,0.62)',
        fontSize: { xs: 'max(11px, 0.7rem)', md: '0.7rem' },
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    actionButton: {
        color: 'rgba(255,255,255,0.7)',
    },
    fileHealth: {
        px: 1.5,
        py: 0.75,
        borderBottom: BORDER,
    },
    toolbar: {
        display: 'flex',
        alignItems: 'center',
        px: 1,
        py: 0.5,
        borderBottom: BORDER,
        gap: 0.25,
        flexWrap: 'wrap',
    },
    divider: {
        width: '1px',
        height: 18,
        backgroundColor: 'rgba(255,255,255,0.15)',
        mx: 0.5,
    },
    clipRange: (hasClip: boolean) => ({
        color: hasClip ? 'var(--initiative-blue)' : 'rgba(255,255,255,0.4)',
        minWidth: 44,
        textAlign: 'center',
        fontSize: { xs: 'max(11px, 0.7rem)', md: '0.7rem' },
    }),
    clipLinkButton: (hasClip: boolean) => ({
        color: hasClip ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.25)',
    }),
    spinner: {
        color: 'var(--initiative-blue)',
    },
    clearClip: {
        minWidth: { xs: 44, md: 0 },
        minHeight: { xs: 44, md: 0 },
        px: 0.75,
        py: 0,
        color: 'rgba(255,255,255,0.45)',
        fontSize: { xs: 'max(11px, 0.68rem)', md: '0.68rem' },
        textTransform: 'none',
        '&:hover': { color: 'white' },
    },
    tabStrip: {
        display: 'flex',
        px: 0.75,
        py: 0.5,
        gap: 0.25,
        borderBottom: BORDER,
    },
    tab: {
        flex: 1,
        minWidth: 0,
        borderRadius: '6px',
        flexDirection: 'column',
        gap: '1px',
        py: 0.5,
        px: 0.25,
    },
    tabLabel: {
        color: 'inherit',
        maxWidth: '100%',
        overflow: 'hidden',
        textOverflow: 'clip',
    },
    tabPanel: {
        flex: 1,
        overflowY: 'auto',
        minHeight: 0,
    },
};
