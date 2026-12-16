import {
  Assignment,
  CalendarEvent,
  ClassSession,
  Exam,
  OverallAttendanceSummary,
  SemesterSchedule,
} from '../types';
import { getLocalIsoDate } from './date';

export const WORK_DUE_WINDOW_DAYS = 3;

export interface AttendanceBadgeInfo {
  percentage: number;
  rounded: number;
  label: string;
  tier: 'good' | 'warning' | 'low';
  statusText: string;
  ariaLabel: string;
}

export type UpNextState =
  | { state: 'hidden' }
  | {
      state: 'holiday';
      holidayName: string;
      ariaLabel: string;
    }
  | {
      state: 'ongoing';
      session: ClassSession;
      subjectName: string;
      venue: string | null;
      endTimeLabel: string;
      minsLeft: number;
      progress: number;
      ariaLabel: string;
    }
  | {
      state: 'upcoming';
      session: ClassSession;
      subjectName: string;
      venue: string | null;
      startTimeLabel: string;
      minsUntil: number;
      progress: number;
      ariaLabel: string;
    }
  | {
      state: 'cancelled';
      cancelledSession: ClassSession;
      cancelledSubjectName: string;
      nextSession: ClassSession | null;
      nextSubjectName: string | null;
      nextStartTimeLabel: string | null;
      nextMinsUntil: number | null;
      ariaLabel: string;
    };

export function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export function parseTimeToMinutes(hhmm?: string | null): number | null {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const trimmed = hhmm.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return null;
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatTime12h(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes)) return '';
  const clamped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatBadgeCount(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  const whole = Math.floor(count);
  if (whole <= 0) return null;
  return whole > 99 ? '99+' : String(whole);
}

function isoDateDiffDays(targetIso: string, baseIso: string): number | null {
  if (!targetIso || targetIso.length < 10 || !baseIso || baseIso.length < 10) return null;
  const [ty, tm, td] = targetIso.slice(0, 10).split('-').map(Number);
  const [by, bm, bd] = baseIso.slice(0, 10).split('-').map(Number);
  if (![ty, tm, td, by, bm, bd].every(Number.isFinite)) return null;
  const tMs = Date.UTC(ty, tm - 1, td);
  const bMs = Date.UTC(by, bm - 1, bd);
  return Math.round((tMs - bMs) / 86400000);
}

export function computeWorkDueCount(
  assignments: Assignment[],
  exams: Exam[],
  now: Date = new Date()
): number {
  const todayIso = getLocalIsoDate(now);
  let count = 0;

  for (const a of assignments) {
    if (a.status === 'completed') continue;
    const diff = isoDateDiffDays(a.due_date, todayIso);
    if (a.is_overdue || (diff !== null && diff <= WORK_DUE_WINDOW_DAYS)) {
      count += 1;
    }
  }

  for (const ex of exams) {
    if (ex.is_past) continue;
    const diff = isoDateDiffDays(ex.exam_date, todayIso);
    if (diff !== null && diff >= 0 && diff <= WORK_DUE_WINDOW_DAYS) {
      count += 1;
    }
  }

  return count;
}

export function computeAttendanceBadge(
  summary: OverallAttendanceSummary | null | undefined,
  thresholdSetting?: string | number | null
): AttendanceBadgeInfo | null {
  if (!summary) return null;
  if (summary.total_eligible <= 0) return null;
  if (summary.overall_percentage === null || !Number.isFinite(summary.overall_percentage)) {
    return null;
  }

  const rawPct = summary.overall_percentage;
  const parsedThreshold =
    summary.warning_threshold && Number.isFinite(summary.warning_threshold)
      ? summary.warning_threshold
      : Number(thresholdSetting ?? 75);
  const threshold = Number.isFinite(parsedThreshold) && parsedThreshold > 0 ? parsedThreshold : 75;

  // Use unrounded percentage for threshold comparisons
  let tier: 'good' | 'warning' | 'low';
  let statusText: string;
  if (rawPct >= threshold + 5) {
    tier = 'good';
    statusText = 'Good';
  } else if (rawPct >= threshold) {
    tier = 'warning';
    statusText = 'Near threshold';
  } else {
    tier = 'low';
    statusText = 'Below threshold';
  }

  const rounded = Math.round(rawPct);
  return {
    percentage: rawPct,
    rounded,
    label: `${rounded}% att.`,
    tier,
    statusText,
    ariaLabel: `Attendance ${rounded} percent, ${statusText}`,
  };
}

interface ParsedSession {
  session: ClassSession;
  startMin: number;
  endMin: number;
  isCancelled: boolean;
}

function isSessionCancelledToday(
  session: ClassSession,
  todayIso: string,
  cancelledEvents: CalendarEvent[]
): boolean {
  return cancelledEvents.some((ev) => {
    if (ev.event_date.slice(0, 10) !== todayIso) return false;
    if (ev.subject_id != null && ev.subject_id !== session.subject_id) return false;
    if (ev.start_time && ev.start_time.trim() !== session.start_time.trim()) return false;
    return true;
  });
}

function getSessionSubjectName(s: ClassSession): string {
  return s.subject_name?.trim() || s.subject_code?.trim() || 'Class';
}

function getSessionVenue(s: ClassSession): string | null {
  const v = s.room?.trim();
  return v ? v : null;
}

export function computeTodayAndUpNext(params: {
  sessions: ClassSession[];
  calendarEvents?: CalendarEvent[];
  semesterSchedule?: SemesterSchedule | null;
  now?: Date;
}): {
  todayRemainingCount: number;
  upNext: UpNextState;
} {
  const { sessions, calendarEvents = [], semesterSchedule = null, now = new Date() } = params;
  const todayIso = getLocalIsoDate(now);
  const todayDow = (now.getDay() + 6) % 7; // 0=Mon..6=Sun
  const nowMinutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;

  // Check if today is a holiday
  const holidayEvent = calendarEvents.find((ev) => {
    if (ev.event_type !== 'holiday') return false;
    const start = ev.event_date.slice(0, 10);
    const end = (ev.end_date || ev.event_date).slice(0, 10);
    return todayIso >= start && todayIso <= end;
  });

  if (holidayEvent) {
    const holidayName = holidayEvent.title?.trim() || 'Holiday';
    return {
      todayRemainingCount: 0,
      upNext: {
        state: 'holiday',
        holidayName,
        ariaLabel: `Today: No classes, ${holidayName}`,
      },
    };
  }

  // Non-teaching day with no sessions
  const todayRawSessions = sessions.filter((s) => s.day_of_week === todayDow);
  if (semesterSchedule?.non_teaching_days?.includes(todayDow) && todayRawSessions.length === 0) {
    return {
      todayRemainingCount: 0,
      upNext: { state: 'hidden' },
    };
  }

  const cancelledEvents = calendarEvents.filter((ev) => ev.event_type === 'cancelled_session');

  const validSessions: ParsedSession[] = [];
  for (const s of todayRawSessions) {
    const startMin = parseTimeToMinutes(s.start_time);
    const endMin = parseTimeToMinutes(s.end_time);
    if (startMin === null || endMin === null || endMin <= startMin) {
      continue;
    }
    validSessions.push({
      session: s,
      startMin,
      endMin,
      isCancelled: isSessionCancelledToday(s, todayIso, cancelledEvents),
    });
  }

  validSessions.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  if (validSessions.length === 0) {
    return {
      todayRemainingCount: 0,
      upNext: { state: 'hidden' },
    };
  }

  const todayRemainingCount = validSessions.filter(
    (item) => !item.isCancelled && item.endMin > nowMinutes
  ).length;

  // 1. Check ongoing non-cancelled session (handles back-to-back: startMin <= nowMinutes < endMin)
  const ongoing = validSessions.find(
    (item) => !item.isCancelled && item.startMin <= nowMinutes && nowMinutes < item.endMin
  );
  if (ongoing) {
    const duration = ongoing.endMin - ongoing.startMin;
    const progress = clamp01((nowMinutes - ongoing.startMin) / duration);
    const minsLeft = Math.max(1, Math.ceil(ongoing.endMin - nowMinutes));
    const subjectName = getSessionSubjectName(ongoing.session);
    const venue = getSessionVenue(ongoing.session);
    const endTimeLabel = formatTime12h(ongoing.endMin);
    const venuePart = venue ? `, ${venue}` : '';
    return {
      todayRemainingCount,
      upNext: {
        state: 'ongoing',
        session: ongoing.session,
        subjectName,
        venue,
        endTimeLabel,
        minsLeft,
        progress,
        ariaLabel: `Now: ${subjectName}${venuePart}, ends ${endTimeLabel}, ${minsLeft} minutes left`,
      },
    };
  }

  // 2. Check upcoming sessions (startMin > nowMinutes)
  const upcomingList = validSessions.filter((item) => item.startMin > nowMinutes);
  if (upcomingList.length === 0) {
    return {
      todayRemainingCount,
      upNext: { state: 'hidden' },
    };
  }

  const firstUpcoming = upcomingList[0];
  if (firstUpcoming.isCancelled) {
    const nextValid = upcomingList.slice(1).find((item) => !item.isCancelled) ?? null;
    const cancelledSubjectName = getSessionSubjectName(firstUpcoming.session);
    const nextSubjectName = nextValid ? getSessionSubjectName(nextValid.session) : null;
    const nextStartTimeLabel = nextValid ? formatTime12h(nextValid.startMin) : null;
    const nextMinsUntil = nextValid ? Math.max(1, Math.ceil(nextValid.startMin - nowMinutes)) : null;

    return {
      todayRemainingCount,
      upNext: {
        state: 'cancelled',
        cancelledSession: firstUpcoming.session,
        cancelledSubjectName,
        nextSession: nextValid ? nextValid.session : null,
        nextSubjectName,
        nextStartTimeLabel,
        nextMinsUntil,
        ariaLabel: nextValid
          ? `Cancelled: ${cancelledSubjectName}. Up next: ${nextSubjectName} at ${nextStartTimeLabel}`
          : `Cancelled: ${cancelledSubjectName}. No more classes today`,
      },
    };
  }

  // Valid upcoming session
  const prevEnded = [...validSessions]
    .reverse()
    .find((item) => !item.isCancelled && item.endMin <= nowMinutes);

  const gapSincePrev = prevEnded ? firstUpcoming.startMin - prevEnded.endMin : 60;
  const windowDuration = Math.min(60, Math.max(1, gapSincePrev));
  const windowStart = firstUpcoming.startMin - windowDuration;
  const progress = nowMinutes <= windowStart ? 0 : clamp01((nowMinutes - windowStart) / windowDuration);
  const minsUntil = Math.max(1, Math.ceil(firstUpcoming.startMin - nowMinutes));
  const subjectName = getSessionSubjectName(firstUpcoming.session);
  const venue = getSessionVenue(firstUpcoming.session);
  const startTimeLabel = formatTime12h(firstUpcoming.startMin);
  const venuePart = venue ? `, ${venue}` : '';

  return {
    todayRemainingCount,
    upNext: {
      state: 'upcoming',
      session: firstUpcoming.session,
      subjectName,
      venue,
      startTimeLabel,
      minsUntil,
      progress,
      ariaLabel: `Up next: ${subjectName} at ${startTimeLabel}${venuePart}, in ${minsUntil} minutes`,
    },
  };
}
