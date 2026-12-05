import type { Transition } from 'motion/react';
import { FEED_SPRING, MICRO_SPRING, OVERLAY_SPRING } from './springs';

export const REDUCED_FADE_TRANSITION: Transition = {
  duration: 0.14,
  ease: 'easeOut',
};

export const FEED_TRANSITION: Transition = {
  ...FEED_SPRING,
  opacity: { duration: 0.22, ease: 'easeOut' },
};

export const PAGE_TRANSITION: Transition = {
  ...FEED_SPRING,
  opacity: { duration: 0.2, ease: 'easeOut' },
};

export const DROPDOWN_TRANSITION: Transition = {
  ...OVERLAY_SPRING,
  opacity: { duration: 0.15, ease: 'easeOut' },
};

export const MODAL_TRANSITION: Transition = {
  ...OVERLAY_SPRING,
  opacity: { duration: 0.18, ease: 'easeOut' },
};

export const BUTTON_TRANSITION: Transition = MICRO_SPRING;
