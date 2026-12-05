import type { Transition } from 'motion/react';

/**
 * Jelly-like spring for shared layout indicators (sidebar active pill, sort tab pill, category pill).
 * Provides slight elastic overshoot and smooth settling without feeling cartoonish.
 */
export const JELLY_SPRING: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 24,
  mass: 0.8,
};

/**
 * Directional spring for feed and page transitions.
 */
export const FEED_SPRING: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 28,
  mass: 0.8,
};

/**
 * Snappy micro-interaction spring for buttons, vote icons, and counters.
 */
export const MICRO_SPRING: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 26,
  mass: 0.6,
};

/**
 * Restrained spring for anchored dropdowns, popovers, and modal dialogs.
 */
export const OVERLAY_SPRING: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 28,
  mass: 0.75,
};

/**
 * Smooth structural spring for collapsible left sidebar width and mobile drawer.
 */
export const SIDEBAR_SPRING: Transition = {
  type: 'spring',
  stiffness: 310,
  damping: 30,
  mass: 0.85,
};
