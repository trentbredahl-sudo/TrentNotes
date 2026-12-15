// Priorities, highest first. Colours follow World of Warcraft item rarity, legendary at the top.
// The colours themselves are CSS variables (--pri-...) in styles.css.
export const PRIORITIES = ['extreme', 'urgent', 'high', 'medium', 'low', 'trivial'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_NAMES: Record<Priority, string> = {
  extreme: 'Extreme',
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  trivial: 'Trivial',
};

export function isPriority(v: unknown): v is Priority {
  return PRIORITIES.includes(v as Priority);
}
