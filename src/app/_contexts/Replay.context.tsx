'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */
// gameState mirrors the live board's gameState, which is typed `any`
// (IBoardState.gameState: any, same as Game.context.tsx which disables this rule).
import { useContext } from 'react';
import type { IOngoingEffectSummary } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import { ReplayContext } from '@/app/_contexts/ReplayContextCore';

export interface IReplayContextType {
    gameState: any;
    connectedPlayer: string;
    getOpponent: (p: string) => string;

    /** The board's active effects in the live trays' shape; `null` when the file records none. */
    ongoingEffects: IOngoingEffectSummary[] | null;
}

// Created in ReplayContextCore so useGame can read it without importing this module.
export { ReplayContext };

export function useReplay(): IReplayContextType {
    const ctx = useContext(ReplayContext);
    if (!ctx) throw new Error('useReplay must be used within a ReplayProvider');
    return ctx;
}
