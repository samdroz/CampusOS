export type TimePeriod = 'morning' | 'afternoon' | 'evening' | 'late_night';

/**
 * Determines the current time period using local wall-clock time.
 * - 05:00-11:59: morning ("Good Morning")
 * - 12:00-16:59: afternoon ("Good Afternoon")
 * - 17:00-22:59: evening ("Good Evening")
 * - 23:00-04:59: late_night (still greeted as "Good Evening", never "Good Night")
 */
export function getTimePeriod(date: Date = new Date()): TimePeriod {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 23) return 'evening';
  return 'late_night';
}

/**
 * Returns the properly capitalized greeting phrase for the given local time.
 * Never returns "Good Night".
 */
export function getTimeGreeting(date: Date = new Date()): string {
  const period = getTimePeriod(date);
  if (period === 'morning') return 'Good Morning';
  if (period === 'afternoon') return 'Good Afternoon';
  return 'Good Evening';
}

/**
 * Formats the personalized dashboard greeting with sensible fallback
 * when no preferred name is configured.
 */
export function formatGreeting(preferredName?: string | null, date: Date = new Date()): string {
  const base = getTimeGreeting(date);
  const trimmed = (preferredName ?? '').trim();
  if (!trimmed) {
    return base;
  }
  const firstName = trimmed.split(/\s+/)[0];
  return `${base}, ${firstName}`;
}
