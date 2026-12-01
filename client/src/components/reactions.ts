import type { ButchPose } from '@butch/shared';

/**
 * The emoji that sums up each pose. Shown as a small badge on Butch's reply
 * bubbles and in the stage caption, so phones (no stage) see the reaction too.
 */
export const REACTION_EMOJI: Record<ButchPose, string> = {
  idle: '🐾',
  wave: '👋',
  thinking: '💭',
  hype: '🎉',
  point: '👉',
  flex: '💪',
  study: '📚',
  shrug: '🤷',
  thumbsup: '👍',
  eat: '🍕',
  lift: '🏋️',
  happy: '😄',
  sad: '😢',
};
