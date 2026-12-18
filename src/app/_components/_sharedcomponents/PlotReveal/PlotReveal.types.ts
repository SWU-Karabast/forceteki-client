import type { ReactNode } from 'react';
import type { ICardData } from '@/app/_components/_sharedcomponents/Cards/CardTypes';

export interface IPlotRevealFrameProps {

    /** The card drawn inside the frame, which is marked while the server has it revealed for Plot */
    card: ICardData;

    /** How the card is drawn */
    children: ReactNode;
}
