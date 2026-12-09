export const DISMISSED_MIGRATIONS_KEY = 'campusos_dismissed_migrations';

function readDismissedMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DISMISSED_MIGRATIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function isMigrationNoticeDismissed(version: string): boolean {
  const map = readDismissedMap();
  return Boolean(map[version]);
}

export function dismissMigrationNotice(version: string): void {
  try {
    const map = readDismissedMap();
    map[version] = new Date().toISOString();
    localStorage.setItem(DISMISSED_MIGRATIONS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}
