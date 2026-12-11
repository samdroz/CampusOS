/**
 * Returns the user's local calendar date formatted as YYYY-MM-DD.
 * Avoids UTC date shifts caused by `Date.prototype.toISOString()`.
 */
export function getLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Adds a whole number of calendar days in local time and returns YYYY-MM-DD.
 */
export function addLocalDaysIso(days: number, baseDate: Date = new Date()): string {
  const next = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
  return getLocalIsoDate(next);
}
