'use client';
import React, { useMemo, useState } from 'react';
import { Box, Typography, TextField, Button, IconButton, Tooltip } from '@mui/material';
import { Close, Reply } from '@mui/icons-material';
import { displayText } from '@/app/_utils/displayText';
import { useReplay } from '@/app/_contexts/Replay.context';
import { useReplayAnnotations } from '@/app/_contexts/ReplayAnnotations.context';
import { buildThreads, type ThreadNode } from '@/app/_utils/annotationThreads';
import { NAG_ORDER, nagInfo, NAG_TONE_COLOR } from '@/app/_utils/nagGlyphs';
import AnnotationBadge from './AnnotationBadge';
import type { IComposerProps, INagPickerProps, INoteCardProps, Note } from './ReplayTypes';

// A phone needs a 44px hit area; from md up the buttons keep their compact size.
const TOUCH_TARGET = { minWidth: { xs: 44, md: 0 }, minHeight: { xs: 44, md: 0 } };

const idOf = (n: Note) => n._id ?? n.id;

// Replies nest this deep; anything deeper lists flat under the last level. A file's reply chain
// can be thousands long, and one nested component per level would overflow React's stack.
const MAX_NOTE_DEPTH = 6;

/** Every reply below `node`, depth-first in thread order, each without its own replies. */
function flatReplies(node: ThreadNode<Note>): ThreadNode<Note>[] {
    const out: ThreadNode<Note>[] = [];
    const stack = node.replies.slice().reverse();
    while (stack.length) {
        const n = stack.pop()!;
        out.push({ note: n.note, replies: [] });
        for (let i = n.replies.length - 1; i >= 0; i--) stack.push(n.replies[i]);
    }
    return out;
}

const NagPicker: React.FC<INagPickerProps> = ({ value, onChange }) => (
    <Box sx={styles.nagPicker}>
        {NAG_ORDER.map((g) => {
            const info = nagInfo(g)!;
            const active = value === g;
            return (
                <Tooltip key={g} title={info.label}>
                    <Box
                        component="span"
                        role="button"
                        tabIndex={0}
                        aria-pressed={active}
                        aria-label={info.label}
                        onClick={() => onChange(active ? '' : g)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChange(active ? '' : g); } }}
                        sx={styles.nagOption(active, NAG_TONE_COLOR[info.tone])}
                    >
                        {info.glyph}
                    </Box>
                </Tooltip>
            );
        })}
    </Box>
);

/**
 * A note's draft. The step it is about is pinned when the draft starts (`seq` at the first
 * keystroke or glyph), not read at Post: autoplay, a looping clip link or the scrubber can move
 * the playhead while the user types, and the note must land on the step they were writing about.
 */
const Composer: React.FC<IComposerProps> = ({
    seq, onSubmit, withNag = false, placeholder, compact = false,
}) => {
    const [text, setText] = useState('');
    const [nag, setNag] = useState('');
    const [pinned, setPinned] = useState<number | null>(null);
    // An empty draft follows the playhead; a started one keeps the step it began on.
    const track = (nextText: string, nextNag: string) => setPinned(nextText || nextNag ? (pinned ?? seq) : null);
    const submit = () => {
        if (!text.trim() && !nag) return;
        onSubmit(text.trim(), nag, pinned ?? seq);
        setText(''); setNag(''); setPinned(null);
    };
    return (
        <Box sx={styles.composer(compact)}>
            {withNag && <NagPicker value={nag} onChange={(v) => { setNag(v); track(text, v); }} />}
            {pinned !== null && pinned !== seq && (
                <Typography variant="caption" sx={styles.pinnedNotice}>
                    Posting on step {pinned}
                </Typography>
            )}
            <Box sx={styles.composerRow}>
                <TextField
                    value={text}
                    onChange={(e) => { setText(e.target.value); track(e.target.value, nag); }}
                    placeholder={placeholder}
                    inputProps={{ 'aria-label': placeholder }}
                    size="small"
                    multiline
                    maxRows={4}
                    fullWidth
                    onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }}
                    sx={styles.composerField}
                />
                <Button onClick={submit} size="small" variant="contained"
                    sx={styles.submitButton}>
                    {compact ? 'Reply' : 'Post'}
                </Button>
            </Box>
        </Box>
    );
};

const NoteCard: React.FC<INoteCardProps> = ({ node, onReply, onDelete, depth = 0 }) => {
    const [replying, setReplying] = useState(false);
    const n = node.note;
    const id = idOf(n);
    const editable = !!n._id; // only the session's own working notes can be deleted
    return (
        <Box sx={styles.noteCard(depth)}>
            <Box sx={styles.noteHeader}>
                {n.nag && <AnnotationBadge nag={n.nag} size={16} />}
                <Typography variant="caption" sx={styles.noteAuthor}>
                    {displayText(n.by) || 'Anonymous'}
                </Typography>
                <Box sx={styles.spacer} />
                {id && (
                    <Tooltip title="Reply">
                        <IconButton size="small" onClick={() => setReplying((r) => !r)} sx={styles.replyButton}>
                            <Reply sx={{ fontSize: 15 }} />
                        </IconButton>
                    </Tooltip>
                )}
                {editable && (
                    <Tooltip title="Delete">
                        <IconButton size="small" onClick={() => onDelete(n._id!)} sx={styles.deleteButton}>
                            <Close sx={{ fontSize: 15 }} />
                        </IconButton>
                    </Tooltip>
                )}
            </Box>
            {n.text && (
                <Typography variant="body2" sx={styles.noteText}>
                    {displayText(n.text)}
                </Typography>
            )}
            {replying && id && (
                <Composer compact seq={n.seq} placeholder={`Reply to ${displayText(n.by) || 'Anonymous'}…`} onSubmit={(text, _nag, seq) => { if (text) { onReply(id, seq, text); setReplying(false); } }} />
            )}
            {(depth + 1 < MAX_NOTE_DEPTH ? node.replies : flatReplies(node)).map((child, i) => (
                <NoteCard key={idOf(child.note) ?? i} node={child} onReply={onReply} onDelete={onDelete} depth={Math.min(depth + 1, MAX_NOTE_DEPTH)} />
            ))}
        </Box>
    );
};

/** Threaded discussion on the current step (SPEC §14: a note points at a step). Notes and
 *  replies persist locally and are written into the downloaded .swupgn after the file's own,
 *  so a shared file carries the conversation. A thread reads in the file's order, then this
 *  session's notes in the order they were written. */
const DiscussionTab: React.FC = () => {
    const { timeline, currentIndex } = useReplay();
    const { threadFor, addAnnotation, deleteAnnotation, author, setAuthor } = useReplayAnnotations();
    const seq = timeline.steps[currentIndex]?.seq;
    const threads = useMemo(
        () => buildThreads<Note>((seq !== undefined ? threadFor(seq) : []) as Note[], idOf, (n) => n.parent, (n) => n.ts ?? 0),
        [seq, threadFor],
    );
    return (
        <Box sx={styles.container}>
            <TextField
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Your name"
                inputProps={{ 'aria-label': 'Your name' }}
                size="small"
                sx={styles.authorField}
            />
            <Typography variant="caption" sx={styles.threadHeading}>
                Discussion on this step{seq !== undefined ? ` (step ${seq})` : ''}
            </Typography>
            <Box sx={styles.threads}>
                {threads.length === 0 && (
                    <Typography variant="body2" sx={styles.emptyThreads}>
                        No notes here yet. Start the thread below.
                    </Typography>
                )}
                {threads.map((node, i) => {
                    const noteKey = idOf(node.note) ?? i;
                    return (
                        <NoteCard
                            key={noteKey}
                            node={node}
                            // A reply goes on its parent's step, wherever the playhead is now.
                            onReply={(parentId, at, text) => addAnnotation(at, { text, parent: parentId })}
                            onDelete={(id) => deleteAnnotation(id)}
                        />
                    );
                })}
            </Box>
            {seq !== undefined && (
                <Box sx={styles.composerDock}>
                    <Composer withNag seq={seq} placeholder="Add a note on this step…" onSubmit={(text, nag, at) => addAnnotation(at, { text, nag })} />
                </Box>
            )}
        </Box>
    );
};

export default DiscussionTab;

// ----------------Styles----------------//
const styles = {
    nagPicker: {
        display: 'flex',
        gap: 0.5,
        flexWrap: 'wrap',
    },
    nagOption: (active: boolean, toneColor: string) => ({
        cursor: 'pointer', px: 0.75, py: 0.1, borderRadius: '4px', fontWeight: 700,
        fontSize: { xs: 'max(12px, 0.8rem)', md: '0.8rem' }, userSelect: 'none', lineHeight: 1.6,
        color: active ? '#0c0f16' : toneColor,
        backgroundColor: active ? toneColor : 'rgba(255,255,255,0.06)',
        border: `1px solid ${toneColor}55`,
        '&:hover': { backgroundColor: active ? toneColor : 'rgba(255,255,255,0.14)' },
        '&:focus-visible': { outline: '2px solid var(--selection-blue)', outlineOffset: 1 },
    }),
    composer: (compact: boolean) => ({
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
        mt: compact ? 0.75 : 1,
    }),
    pinnedNotice: {
        color: 'rgba(255,255,255,0.55)',
    },
    composerRow: {
        display: 'flex',
        gap: 0.75,
        alignItems: 'flex-start',
    },
    composerField: {
        '& .MuiInputBase-root': { color: 'white', fontSize: { xs: '16px', md: '0.82rem' }, backgroundColor: 'rgba(255,255,255,0.04)' },
        '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.15)' },
    },
    submitButton: {
        minWidth: 0,
        px: 1.5,
        backgroundColor: 'var(--initiative-blue)',
        flexShrink: 0,
    },
    noteCard: (depth: number) => ({
        mt: 1,
        ml: depth ? 1.5 : 0,
        pl: depth ? 1 : 0,
        borderLeft: depth ? '2px solid rgba(255,255,255,0.1)' : 'none',
    }),
    noteHeader: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 0.75,
    },
    noteAuthor: {
        color: 'var(--initiative-blue)',
        fontWeight: 700,
    },
    spacer: {
        flex: 1,
    },
    replyButton: {
        color: 'rgba(255,255,255,0.5)',
        p: 0.25,
        ...TOUCH_TARGET,
    },
    deleteButton: {
        color: 'rgba(255,255,255,0.4)',
        p: 0.25,
        ...TOUCH_TARGET,
    },
    noteText: {
        color: 'rgba(255,255,255,0.85)',
        fontSize: { xs: 'max(12px, 0.84rem)', md: '0.84rem' },
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
    },
    container: {
        p: 1.5,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
    },
    authorField: {
        mb: 1.5,
        '& .MuiInputBase-root': { color: 'white', fontSize: '0.82rem' },
        '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.15)' },
    },
    threadHeading: {
        color: 'rgba(255,255,255,0.4)',
        mb: 0.5,
    },
    threads: {
        flex: 1,
        overflowY: 'auto',
        minHeight: 0,
    },
    emptyThreads: {
        color: 'rgba(255,255,255,0.35)',
        fontSize: { xs: 'max(12px, 0.82rem)', md: '0.82rem' },
        mt: 1,
    },
    composerDock: {
        borderTop: '1px solid rgba(255,255,255,0.1)',
        pt: 1,
        mt: 1,
    },
};
