import { getTimePeriod, TimePeriod } from './greeting';

export type MessageCategory =
  | TimePeriod
  | 'perfect_attendance'
  | 'low_attendance'
  | 'upcoming_exam'
  | 'no_pending_assignments'
  | 'overdue_assignment'
  | 'weekend'
  | 'completed_semester';

export interface PlayfulMessageContext {
  overallAttendancePct?: number | null;
  attendanceIsWarning?: boolean;
  upcomingExamsCount?: number;
  pendingAssignmentsCount?: number;
  overdueAssignmentsCount?: number;
  totalSubjectsCount?: number;
  isArchivedSemester?: boolean;
}

export interface SelectedPlayfulMessage {
  category: MessageCategory;
  text: string;
}

export const PLAYFUL_MESSAGES_STORAGE_KEY = 'campusos_playful_messages';

export const PLAYFUL_MESSAGES: Record<MessageCategory, readonly string[]> = {
  morning: [
    'Another day, another attendance percentage to protect.',
    'Your bed misses you already.',
    'Rise and shine. Your deadlines certainly have.',
    'Academic productivity begins after breakfast. Probably.',
    'Fresh morning, same syllabus. Let us make a dent in it.',
    'Early start, fewer evening regrets.',
    'Coffee first, existential syllabus review second.',
    'Today is a clean slate. Yesterday’s tabs are still open, though.',
    'The morning lecture will not attend itself.',
    'Small progress before noon beats panic at midnight.',
    'Your timetable is ready whenever you are.',
    'One checklist item at a time. No heroics required.',
    'Good habits start with opening the right tab.',
    'Morning momentum: quietly undefeated.',
    'A calm morning review saves three frantic hours later.',
    'The campus may be waking up, but your deadlines are already dressed.',
    'Start light, finish steady.',
    'Today’s forecast: manageable tasks with a chance of focus.',
    'Check the schedule once, then execute.',
    'Every completed task is one less thing haunting your evening.',
  ],
  afternoon: [
    'Survived the morning? Impressive.',
    'Productivity looks good on you. Allegedly.',
    'Lunch break ended. Unfortunately, so did your freedom.',
    'Half the day is gone. Your assignments are still here.',
    'Post-lunch focus is a rare and fragile resource. Spend it wisely.',
    'The afternoon slump is temporary. Credit hours are forever.',
    'Still time to turn today into a solid academic win.',
    'One focused block now buys a peaceful evening.',
    'Your future self is watching this afternoon’s choices.',
    'Midday check-in: progress counts even when it feels slow.',
    'Less scrolling, more crossing things off the list.',
    'Afternoon energy check: hydrate and knock out one task.',
    'The syllabus is not shrinking on its own, unfortunately.',
    'A 25-minute sprint right now will feel suspiciously productive.',
    'You have already handled half the day. Finish the rest cleanly.',
    'Keep the streak alive before the evening distractions arrive.',
    'Momentum is just starting before you feel completely ready.',
    'Pick the smallest overdue item and remove it from existence.',
    'Steady afternoon work beats dramatic last-minute sprints.',
    'Progress over perfection, especially before 5 PM.',
  ],
  evening: [
    'Assignments do not complete themselves. We checked.',
    'Your future self appreciates the effort.',
    'One more task before pretending to be productive tomorrow.',
    'The day is ending. The syllabus has other plans.',
    'Wrap up what matters now so tonight stays yours.',
    'Evening review: ten minutes of clarity beats an hour of worry.',
    'Finish one deliverable and call it a respectable evening.',
    'Quiet hours are underrated for getting real work done.',
    'Close one open loop before you close your laptop.',
    'Tomorrow’s timetable will feel much lighter if you prep tonight.',
    'Even a short study block counts toward the bigger picture.',
    'Turn tonight’s effort into tomorrow’s breathing room.',
    'The best time to start was earlier. The second best is right now.',
    'Wrap the essentials, then actually rest.',
    'Consistent evenings build effortless semesters.',
    'Your notes are waiting for a quick tidy-up.',
    'One clean submission now saves a rushed morning later.',
    'Keep the pace sustainable. Semesters are marathons.',
    'Knock out the urgent item first, then enjoy your evening.',
    'A calm plan tonight beats a chaotic morning tomorrow.',
  ],
  late_night: [
    'The deadlines are not sleeping either.',
    'It is not procrastination if it is technically tomorrow.',
    'Your sleep schedule has left the chat.',
    'Even your laptop is questioning your decisions.',
    'Tomorrow’s problems have officially become today’s problems.',
    'The library is closed. Your responsibilities are not.',
    'Midnight productivity is certainly a strategy.',
    'Somewhere, a textbook is wondering where you are.',
    'Do what is truly urgent, save the rest, and get some rest.',
    'Late-night focus works best when it ends with actual sleep.',
    'Wrap up this final step and let tomorrow have a rested version of you.',
    'The clock passed midnight, but your standards did not.',
    'Keep it brief tonight—tired brains double-check poorly.',
    'One quick wrap-up, then shut the lid.',
    'Night-owl mode active. Remember to save your work.',
    'Finish the priority item and call it a night.',
    'Quiet hours, clear desk, quick wrap-up.',
    'Your tomorrow self votes for wrapping up soon.',
  ],
  perfect_attendance: [
    'Academic weapon detected.',
    'Your attendance record could qualify for a museum exhibit.',
    'Showing up consistently really is half the battle.',
    'Attendance threshold? You left that in the rearview mirror.',
    'Every professor definitely knows your seat by now.',
    'Attendance buffer looking remarkably healthy.',
    'Consistency level: quietly unstoppable.',
    'At this rate, your attendance chart needs sunglasses.',
    'Solid attendance gives you real breathing room when you need it.',
    'Zero attendance panic detected in this workspace.',
  ],
  low_attendance: [
    'Your classroom is starting to forget you.',
    'A few consecutive classes will turn that percentage right around.',
    'Time to make a strategic comeback to the front row.',
    'The attendance threshold is waving politely from just ahead.',
    'One class at a time—recovery is math, not magic.',
    'Check your recovery target in Attendance and lock in the next few sessions.',
    'Your seat in lecture has filed a missing-person report.',
    'Good news: every attended session from here moves the needle.',
    'Keep an eye on the Attendance Predictor before skipping anything else.',
    'Steady attendance over the next week will stabilize your margin.',
  ],
  upcoming_exam: [
    'The syllabus is not going to read itself.',
    'Focused revision beats frantic cramming every single time.',
    'Check your Exam Countdown and prioritize high-weightage topics.',
    'Practice problems today, calmer exam hall tomorrow.',
    'Break the syllabus into chapters and clear them one by one.',
    'Upcoming exam detected—time to turn notes into recall.',
    'Short, deliberate study blocks will carry you further than panic.',
    'Review past weak spots first; easy marks are still real marks.',
    'You know more than you think—organize what is left to cover.',
    'One solid revision session today lowers exam-day stress dramatically.',
  ],
  no_pending_assignments: [
    'Suspiciously peaceful around here.',
    'Zero pending assignments. Enjoy the rare academic calm.',
    'Inbox zero, but for coursework.',
    'Nothing overdue, nothing pending. Take a well-earned breath.',
    'All assignments cleared—ideal time to get ahead or rest.',
    'Clean assignment queue. Your future self approves.',
    'No pending deliverables right now. Rare, but well deserved.',
    'Coursework queue is clear. Use the margin wisely.',
  ],
  overdue_assignment: [
    'That deadline is now a historical event. Let us clear it first.',
    'One overdue task down will instantly lighten the whole dashboard.',
    'Start with five minutes on the oldest task—momentum follows.',
    'No need to panic; just pick the quickest overdue deliverable first.',
    'Overdue items shrink fast once you open the document.',
    'Handle the overdue task before anything new steals your focus.',
    'Clear the backlog one item at a time. Progress beats guilt.',
    'A partial draft today beats a missing submission tomorrow.',
  ],
  weekend: [
    'It is the weekend. Even academics need boundaries.',
    'Weekend mode: light review if needed, real rest required.',
    'A bit of prep now makes Monday noticeably kinder.',
    'Rest counts as part of sustainable academic performance.',
    'Keep weekend study short and intentional so you actually recharge.',
    'No weekday rush today—catch up calmly or step away.',
    'Balance matters: clear one small item, then enjoy your weekend.',
    'Weekend check-in: stay lightly ahead without burning out.',
  ],
  completed_semester: [
    'Season finale unlocked.',
    'Viewing an archived chapter of your degree.',
    'Historical records preserved—look how far you have come.',
    'Archived semester in view. Your active semester remains untouched.',
    'Completed term on record. Ready whenever you want to review.',
    'Another semester in the books.',
  ],
};

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Resolves the most relevant message category from actual academic state
 * without ever inventing achievements or risks.
 */
export function resolveMessageCategory(
  context: PlayfulMessageContext,
  date: Date = new Date()
): MessageCategory {
  if (context.isArchivedSemester) {
    return 'completed_semester';
  }

  const timePeriod = getTimePeriod(date);
  const isWeekend = date.getDay() === 0 || date.getDay() === 6;

  // Support stressful situations first (late night, overdue, low attendance, upcoming exams)
  if (timePeriod === 'late_night') {
    return 'late_night';
  }
  if ((context.overdueAssignmentsCount ?? 0) > 0) {
    return 'overdue_assignment';
  }
  if (context.attendanceIsWarning) {
    return 'low_attendance';
  }
  if ((context.upcomingExamsCount ?? 0) > 0) {
    return 'upcoming_exam';
  }
  if (
    context.overallAttendancePct !== null &&
    context.overallAttendancePct !== undefined &&
    context.overallAttendancePct >= 95
  ) {
    return 'perfect_attendance';
  }
  if (
    (context.pendingAssignmentsCount ?? 0) === 0 &&
    (context.totalSubjectsCount ?? 0) > 0
  ) {
    return 'no_pending_assignments';
  }
  if (isWeekend) {
    return 'weekend';
  }

  return timePeriod;
}

/**
 * Deterministically selects a message that stays stable across re-renders,
 * navigation, and refreshes within a 30-minute window, rotating cleanly when
 * the window, time period, or academic context changes.
 */
export function selectPlayfulMessage(
  context: PlayfulMessageContext,
  date: Date = new Date()
): SelectedPlayfulMessage {
  const category = resolveMessageCategory(context, date);
  const pool = PLAYFUL_MESSAGES[category];
  const slot = Math.floor(date.getTime() / (30 * 60 * 1000));
  const dateKey = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  const seed = stableHash(`${dateKey}:${category}:${slot}`);
  // Step through pool with slot offset so adjacent 30-minute slots never repeat
  const index = (seed + slot) % pool.length;
  return {
    category,
    text: pool[index],
  };
}

export function getPlayfulMessagesEnabled(): boolean {
  try {
    const raw = localStorage.getItem(PLAYFUL_MESSAGES_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setPlayfulMessagesEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PLAYFUL_MESSAGES_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function getTotalPlayfulMessageCount(): number {
  return Object.values(PLAYFUL_MESSAGES).reduce((sum, list) => sum + list.length, 0);
}
