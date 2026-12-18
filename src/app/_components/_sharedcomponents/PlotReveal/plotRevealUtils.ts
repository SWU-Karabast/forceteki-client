import { ICardData } from '@/app/_components/_sharedcomponents/Cards/CardTypes';
import { PlotRevealStatus } from '@/app/_constants/constants';

/** How strongly a card that was passed on is drawn, next to one that can still be played */
export const PLOT_PASSED_OPACITY = 0.45;

/** Whether a card revealed for Plot was passed on, so can no longer be played off this deploy */
export const isPassedPlotCard = (card: ICardData): boolean => card.revealedForPlot === PlotRevealStatus.Passed;
