import React, { useState, useEffect } from 'react';
import { AttendanceStatus, CalendarEventType, Priority, Subject } from '../types';
import { Button, DatePicker, Drawer, TimePicker } from './ui';
import { QuickAddKind } from './Header';
import { getLocalIsoDate } from '../utils/date';

interface QuickAddDrawerProps {
  kind: QuickAddKind | null;
  subjects: Subject[];
  onClose: () => void;
  onCreateSubject: (data: any) => Promise<void>;
  onCreateAssignment: (data: any) => Promise<void>;
  onCreateExam: (data: any) => Promise<void>;
  onCreateNote: (data: any) => Promise<void>;
  onCreateSession: (data: any) => Promise<void>;
  onCreateAttendance: (data: any) => Promise<void>;
  onCreateEvent?: (data: any) => Promise<void>;
}

export const QuickAddDrawer: React.FC<QuickAddDrawerProps> = ({
  kind,
  subjects,
  onClose,
  onCreateSubject,
  onCreateAssignment,
  onCreateExam,
  onCreateNote,
  onCreateSession,
  onCreateAttendance,
  onCreateEvent,
}) => {
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [subjectId, setSubjectId] = useState<number>(subjects[0]?.id || 0);
  const [date, setDate] = useState(() => getLocalIsoDate());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('09:50');
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [room, setRoom] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('present');
  const [sessionName, setSessionName] = useState('Regular Class');
  const [noteContent, setNoteContent] = useState('');
  const [eventType, setEventType] = useState<CalendarEventType>('personal');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!kind) return;
    setTitle('');
    setCode('');
    setSubjectId(subjects[0]?.id || 0);
    setDate(getLocalIsoDate());
    setStartTime('09:00');
    setEndTime('09:50');
    setRoom('');
    setSessionName('Regular Class');
    setNoteContent('');
    setEventType('personal');
    setFormError(null);
  }, [kind, subjects]);

  if (!kind) return null;

  const titles: Record<QuickAddKind, string> = {
    assignment: 'Add assignment',
    attendance: 'Record attendance',
    note: 'Add note',
    exam: 'Schedule exam',
    session: 'Add class slot',
    subject: 'Add subject',
    event: 'Add calendar event',
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError(null);
    try {
      if (kind === 'subject') {
        await onCreateSubject({ name: title.trim(), code: code.trim().toUpperCase(), credits: 3 });
      } else if (kind === 'assignment') {
        await onCreateAssignment({ subject_id: subjectId, title: title.trim(), due_date: date, priority });
      } else if (kind === 'exam') {
        await onCreateExam({ subject_id: subjectId, title: title.trim(), exam_date: date, start_time: startTime, location: room || undefined });
      } else if (kind === 'note') {
        await onCreateNote({ subject_id: subjectId || undefined, title: title.trim(), content: noteContent || ' ', color: 'yellow' });
      } else if (kind === 'session') {
        await onCreateSession({ subject_id: subjectId, day_of_week: dayOfWeek, start_time: startTime, end_time: endTime, room: room || undefined });
      } else if (kind === 'attendance') {
        await onCreateAttendance({
          subject_id: subjectId,
          date,
          status: attStatus,
          session_name: sessionName.trim() || 'Regular Class',
        });
      } else if (kind === 'event' && onCreateEvent) {
        await onCreateEvent({
          title: title.trim(),
          event_type: eventType,
          event_date: date,
          subject_id: subjectId || undefined,
          is_all_day: true,
        });
      }
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save entry. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen={kind !== null}
      onClose={onClose}
      title={titles[kind]}
      footer={
        <>
          <Button variant="secondary" size="compact" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="quick-add-form" size="compact" disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="quick-add-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="rounded-[12px] px-3.5 py-2.5 text-[13px] font-medium bg-[var(--risk-bg)] text-[var(--risk)] border border-[var(--risk)]/25"
          >
            {formError}
          </div>
        )}
        {kind !== 'attendance' && (
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              {kind === 'subject' ? 'Subject name' : 'Title'}
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
        )}

        {kind === 'subject' && (
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Course code
            </label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. CS501"
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
        )}

        {kind !== 'subject' && (
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Subject
            </label>
              <select
              required={kind !== 'note' && kind !== 'event'}
              value={subjectId}
              onChange={(e) => setSubjectId(Number(e.target.value))}
              className="w-full px-3.5 text-[14px] app-input"
            >
              {(kind === 'note' || kind === 'event') && <option value={0}>General</option>}
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {(kind === 'assignment' || kind === 'exam' || kind === 'attendance' || kind === 'event') && (
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Date
            </label>
            <DatePicker
              value={date}
              onChange={setDate}
              ariaLabel="Date"
              required
            />
          </div>
        )}

        {kind === 'event' && (
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Event type
            </label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as CalendarEventType)}
              className="w-full px-3.5 text-[14px] app-input"
            >
              <option value="personal">Personal event</option>
              <option value="holiday">Holiday</option>
              <option value="milestone">Milestone</option>
              <option value="cancelled_session">Cancelled class</option>
            </select>
          </div>
        )}

        {kind === 'assignment' && (
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="w-full px-3.5 text-[14px] app-input"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
        )}

        {kind === 'attendance' && (
          <>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Status
              </label>
              <select
                value={attStatus}
                onChange={(e) => {
                  setFormError(null);
                  setAttStatus(e.target.value as AttendanceStatus);
                }}
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="quick-att-session-name"
                className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
              >
                Session name
              </label>
              <input
                id="quick-att-session-name"
                type="text"
                maxLength={100}
                value={sessionName}
                onChange={(e) => {
                  setFormError(null);
                  setSessionName(e.target.value);
                }}
                placeholder="e.g. Morning Lecture, Lab 2"
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
          </>
        )}

        {kind === 'session' && (
          <>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Weekday
              </label>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="w-full px-3.5 text-[14px] app-input"
              >
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, idx) => (
                  <option key={d} value={idx}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                  Start
                </label>
                <TimePicker
                  value={startTime}
                  onChange={setStartTime}
                  ariaLabel="Start time"
                />
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                  End
                </label>
                <TimePicker
                  value={endTime}
                  onChange={setEndTime}
                  ariaLabel="End time"
                />
              </div>
            </div>
          </>
        )}

        {(kind === 'exam' || kind === 'session') && (
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Room
            </label>
            <input
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
        )}

        {kind === 'note' && (
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Content
            </label>
            <textarea
              rows={5}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              className="w-full p-3.5 text-[14px] app-input"
            />
          </div>
        )}
      </form>
    </Drawer>
  );
};
