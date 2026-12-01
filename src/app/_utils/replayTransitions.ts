import type { Seat } from '@swupgn/format';

export type Arena = 'groundArena' | 'spaceArena';
export type Transition =
    | { kind: 'play'; card: string; seat: Seat; to: Arena; token: boolean }
    | { kind: 'upgrade'; card: string; seat: Seat; host: string }
    | { kind: 'event'; card: string; seat: Seat }
    | { kind: 'leaderDeploy'; card: string; seat: Seat; to: Arena; pilotHost?: string }
    | { kind: 'leaderReturn'; card: string; seat: Seat }
    | { kind: 'leaderFlip'; card: string; seat: Seat }
    | { kind: 'attack'; atk: string; def: string; seat: Seat; defenderType: 'unit' | 'base'; survived: boolean }
    | { kind: 'damage'; src?: string; tgt: string; amt: number; hp: number; survived: boolean }
    | { kind: 'baseHit'; seat: Seat; amt: number; hp: number }
    | { kind: 'heal'; tgt: string; amt: number; hp: number }
    | { kind: 'defeat'; card: string; seat: Seat; reason: string; by?: string }
    | { kind: 'resource'; card: string; seat: Seat }
    | { kind: 'draw'; seat: Seat; cards: string[] }
    | { kind: 'discard'; seat: Seat; cards: string[] }
    | { kind: 'capture'; card: string; by?: string }
    | { kind: 'release'; card: string }
    | { kind: 'transfer'; card: string; from: string; to: string }
    | { kind: 'steal'; card: string; to: Seat }
    | { kind: 'badge'; card: string; token: string; delta: number }
    | { kind: 'exhaust'; card: string }
    | { kind: 'ready'; card: string };
