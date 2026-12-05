import type { Variants } from 'motion/react';
import { MICRO_SPRING } from './springs';
import {
  DROPDOWN_TRANSITION,
  FEED_TRANSITION,
  MODAL_TRANSITION,
  PAGE_TRANSITION,
  REDUCED_FADE_TRANSITION,
} from './transitions';

/**
 * Directional feed slide variants (Latest <-> Popular <-> Most Discussed & category filters).
 * Positive direction = moving rightwards in tabs (outgoing moves left, incoming enters from right).
 */
export function getDirectionalFeedVariants(reducedMotion: boolean | null): Variants {
  if (reducedMotion) {
    return {
      enter: { opacity: 0 },
      center: { opacity: 1, transition: REDUCED_FADE_TRANSITION },
      exit: {
        opacity: 0,
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        pointerEvents: 'none',
        transition: REDUCED_FADE_TRANSITION,
      },
    };
  }

  return {
    enter: (direction: number) => ({
      x: direction >= 0 ? 44 : -44,
      opacity: 0,
      scale: 0.985,
    }),
    center: {
      x: 0,
      opacity: 1,
      scale: 1,
      transition: FEED_TRANSITION,
    },
    exit: (direction: number) => ({
      x: direction >= 0 ? -36 : 36,
      opacity: 0,
      scale: 0.99,
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      pointerEvents: 'none',
      transition: {
        x: { duration: 0.22, ease: [0.32, 0, 0.67, 0] },
        opacity: { duration: 0.18, ease: 'easeOut' },
        scale: { duration: 0.2 },
      },
    }),
  };
}

/**
 * Directional page transition variants for central <Outlet /> content.
 */
export function getPageVariants(reducedMotion: boolean | null): Variants {
  if (reducedMotion) {
    return {
      enter: { opacity: 0 },
      center: { opacity: 1, transition: REDUCED_FADE_TRANSITION },
      exit: { opacity: 0, pointerEvents: 'none', transition: REDUCED_FADE_TRANSITION },
    };
  }

  return {
    enter: (direction: number) => ({
      x: direction >= 0 ? 28 : -28,
      opacity: 0,
      scale: 0.992,
    }),
    center: {
      x: 0,
      opacity: 1,
      scale: 1,
      transition: PAGE_TRANSITION,
    },
    exit: (direction: number) => ({
      x: direction >= 0 ? -22 : 22,
      opacity: 0,
      pointerEvents: 'none',
      transition: {
        x: { duration: 0.18, ease: 'easeIn' },
        opacity: { duration: 0.15, ease: 'easeOut' },
      },
    }),
  };
}

export function getDropdownVariants(reducedMotion: boolean | null): Variants {
  if (reducedMotion) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE_TRANSITION },
      exit: { opacity: 0, pointerEvents: 'none', transition: REDUCED_FADE_TRANSITION },
    };
  }

  return {
    hidden: { opacity: 0, y: -6, scale: 0.96 },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: DROPDOWN_TRANSITION,
    },
    exit: {
      opacity: 0,
      y: -4,
      scale: 0.97,
      pointerEvents: 'none',
      transition: { duration: 0.14, ease: 'easeIn' },
    },
  };
}

export const backdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.15, ease: 'easeIn' } },
};

export function getModalVariants(reducedMotion: boolean | null): Variants {
  if (reducedMotion) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE_TRANSITION },
      exit: { opacity: 0, transition: REDUCED_FADE_TRANSITION },
    };
  }

  return {
    hidden: { opacity: 0, scale: 0.95, y: 10 },
    visible: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: MODAL_TRANSITION,
    },
    exit: {
      opacity: 0,
      scale: 0.96,
      y: 6,
      transition: { duration: 0.15, ease: 'easeIn' },
    },
  };
}

export function getEmptyStateVariants(reducedMotion: boolean | null): Variants {
  if (reducedMotion) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE_TRANSITION },
    };
  }

  return {
    hidden: { opacity: 0, y: 8, scale: 0.985 },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { ...MICRO_SPRING, opacity: { duration: 0.2 } },
    },
  };
}

export const toastVariants: Variants = {
  hidden: { opacity: 0, x: 24, scale: 0.96 },
  visible: { opacity: 1, x: 0, scale: 1, transition: MODAL_TRANSITION },
  exit: { opacity: 0, x: 24, scale: 0.96, transition: { duration: 0.16, ease: 'easeIn' } },
};

export function getButtonTapProps(reducedMotion: boolean | null, disabled = false) {
  if (reducedMotion || disabled) {
    return {};
  }
  return {
    whileHover: { scale: 1.015 },
    whileTap: { scale: 0.965 },
    transition: MICRO_SPRING,
  };
}
