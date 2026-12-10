import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Coffee,
  Copy,
  GripVertical,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  PeriodTiming,
  ScheduleAffectedSession,
  ScheduleSessionReassignment,
  Semester,
  SemesterSchedule,
} from '../types';
import { api } from '../api/client';
import { Button, Chip, TimePicker } from './ui';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DURATION_PRESETS = [30, 40, 45, 50, 60, 90] as const;

interface DraftRow extends PeriodTiming {
  _uid: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function fromMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatDuration(mins: number): string {
  if (mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

let uidCounter = 1;
function nextUid(): string {
  uidCounter += 1;
  return `p-${Date.now()}-${uidCounter}`;
}

function toDraftRows(items: PeriodTiming[]): DraftRow[] {
  return items.map((item) => ({
    ...item,
    _uid: item.id ? `id-${item.id}` : nextUid(),
  }));
}

export function validateScheduleRows(rows: PeriodTiming[]): string[] {
  const errors: string[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r.label.trim()) {
      errors.push(`Row ${i + 1}: Period name cannot be empty.`);
    }
    const s = toMinutes(r.start_time);
    const e = toMinutes(r.end_time);
    if (e <= s) {
      errors.push(`"${r.label || `Row ${i + 1}`}": End time (${r.end_time}) must be after start time (${r.start_time}).`);
    }
    if (s < 0 || e > 23 * 60 + 59) {
      errors.push(`"${r.label || `Row ${i + 1}`}": Time must stay within 00:00–23:59.`);
    }
  }
  const sorted = [...rows].sort((a, b) => a.start_time.localeCompare(b.start_time));
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr.start_time < prev.end_time) {
      errors.push(
        `Overlap: "${prev.label}" (${prev.start_time}–${prev.end_time}) overlaps with "${curr.label}" (${curr.start_time}–${curr.end_time}).`
      );
    }
  }
  return errors;
}

interface PeriodScheduleEditorProps {
  schedule: SemesterSchedule;
  semesters: Semester[];
  viewedSemester: Semester | null;
  isReadOnly?: boolean;
  onSaveSchedule: (payload: {
    semester_id?: number | null;
    day_of_week?: number | null;
    timings?: PeriodTiming[];
    clear_override?: boolean;
    is_non_teaching?: boolean;
    reassignments?: ScheduleSessionReassignment[];
  }) => Promise<SemesterSchedule>;
  onCopySemesterSchedule: (sourceSemesterId: number, targetSemesterId: number) => Promise<SemesterSchedule>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, msg?: string) => void;
  onClose?: () => void;
}

export const PeriodScheduleEditor: React.FC<PeriodScheduleEditorProps> = ({
  schedule,
  semesters,
  viewedSemester,
  isReadOnly = false,
  onSaveSchedule,
  onCopySemesterSchedule,
  onNotify,
  onClose,
}) => {
  const [selectedDay, setSelectedDay] = useState<'default' | number>('default');
  const [rows, setRows] = useState<DraftRow[]>(() => toDraftRows(schedule.default_timings));
  const [isNonTeaching, setIsNonTeaching] = useState(false);
  const [defaultDuration, setDefaultDuration] = useState<number>(50);
  const [autoShiftOnDuration, setAutoShiftOnDuration] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [copyFromSemId, setCopyFromSemId] = useState<string>('');
  const [copyFromDay, setCopyFromDay] = useState<string>('');

  // Quick Schedule Builder state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderStart, setBuilderStart] = useState('09:00');
  const [builderClassCount, setBuilderClassCount] = useState(6);
  const [builderDuration, setBuilderDuration] = useState(50);
  const [builderBreakAfter, setBuilderBreakAfter] = useState<number>(2);
  const [builderBreakMins, setBuilderBreakMins] = useState<number>(15);
  const [builderLunchAfter, setBuilderLunchAfter] = useState<number>(4);
  const [builderLunchMins, setBuilderLunchMins] = useState<number>(45);
  const [builderPreview, setBuilderPreview] = useState<DraftRow[] | null>(null);
  const [confirmOverwriteBuilder, setConfirmOverwriteBuilder] = useState(false);

  // Affected Timetable Sessions Protection modal state
  const [affectedSessions, setAffectedSessions] = useState<ScheduleAffectedSession[] | null>(null);
  const [reassignmentMap, setReassignmentMap] = useState<Record<number, string>>({});

  useEffect(() => {
    if (selectedDay === 'default') {
      setRows(toDraftRows(schedule.default_timings));
      setIsNonTeaching(false);
    } else {
      const nonTeach = schedule.non_teaching_days.includes(selectedDay);
      setIsNonTeaching(nonTeach);
      const override = schedule.day_overrides[selectedDay];
      setRows(toDraftRows(override ?? schedule.default_timings));
    }
  }, [schedule, selectedDay]);

  const classPeriods = useMemo(() => rows.filter((r) => r.kind === 'class'), [rows]);
  const breakPeriods = useMemo(() => rows.filter((r) => r.kind === 'break'), [rows]);
  const totalTeachingMinutes = useMemo(
    () =>
      classPeriods.reduce(
        (sum, r) => sum + Math.max(0, toMinutes(r.end_time) - toMinutes(r.start_time)),
        0
      ),
    [classPeriods]
  );

  const validationErrors = useMemo(
    () => (isNonTeaching && selectedDay !== 'default' ? [] : validateScheduleRows(rows)),
    [rows, isNonTeaching, selectedDay]
  );

  const otherSemesters = useMemo(
    () => semesters.filter((s) => s.id !== viewedSemester?.id),
    [semesters, viewedSemester?.id]
  );

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= rows.length) return;
    setRows((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((r, i) => ({ ...r, sort_order: i }));
    });
  };

  const handleAddEntry = (kind: 'class' | 'break', insertAfterIdx?: number) => {
    setRows((prev) => {
      const baseIdx = insertAfterIdx !== undefined ? insertAfterIdx : prev.length - 1;
      const anchor = baseIdx >= 0 ? prev[baseIdx] : null;
      const startMin = anchor ? toMinutes(anchor.end_time) : toMinutes('09:00');
      const dur = kind === 'break' ? 15 : defaultDuration;
      const endMin = Math.min(23 * 60 + 59, startMin + dur);
      const countOfKind = prev.filter((r) => r.kind === kind).length + 1;
      const newRow: DraftRow = {
        _uid: nextUid(),
        label: kind === 'class' ? `Period ${countOfKind}` : `Break ${countOfKind}`,
        start_time: fromMinutes(startMin),
        end_time: fromMinutes(endMin),
        kind,
        sort_order: baseIdx + 1,
      };
      const next = [...prev];
      next.splice(baseIdx + 1, 0, newRow);
      return next.map((r, i) => ({ ...r, sort_order: i }));
    });
  };

  const handleDuplicate = (idx: number) => {
    setRows((prev) => {
      const src = prev[idx];
      const dur = Math.max(5, toMinutes(src.end_time) - toMinutes(src.start_time));
      const startMin = toMinutes(src.end_time);
      const copy: DraftRow = {
        ...src,
        id: undefined,
        _uid: nextUid(),
        label: `${src.label} (Copy)`,
        start_time: fromMinutes(startMin),
        end_time: fromMinutes(startMin + dur),
      };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next.map((r, i) => ({ ...r, sort_order: i }));
    });
  };

  const handleAutoAlign = () => {
    setRows((prev) => {
      if (prev.length === 0) return prev;
      let cursor = toMinutes(prev[0].start_time);
      return prev.map((r, idx) => {
        const dur = Math.max(5, toMinutes(r.end_time) - toMinutes(r.start_time));
        const start = idx === 0 ? cursor : cursor;
        const end = Math.min(23 * 60 + 59, start + dur);
        cursor = end;
        return {
          ...r,
          start_time: fromMinutes(start),
          end_time: fromMinutes(end),
          sort_order: idx,
        };
      });
    });
    onNotify('info', 'Timings aligned', 'Recalculated sequential start and end times.');
  };

  const updateRowTime = (idx: number, field: 'start_time' | 'end_time', value: string) => {
    setRows((prev) => {
      const next = [...prev];
      const oldEnd = toMinutes(next[idx].end_time);
      next[idx] = { ...next[idx], [field]: value };
      if (autoShiftOnDuration && field === 'end_time') {
        const delta = toMinutes(value) - oldEnd;
        if (delta !== 0) {
          for (let j = idx + 1; j < next.length; j += 1) {
            next[j] = {
              ...next[j],
              start_time: fromMinutes(toMinutes(next[j].start_time) + delta),
              end_time: fromMinutes(toMinutes(next[j].end_time) + delta),
            };
          }
        }
      }
      return next;
    });
  };

  const handleGeneratePreview = () => {
    const generated: DraftRow[] = [];
    let cursor = toMinutes(builderStart);
    for (let p = 1; p <= builderClassCount; p += 1) {
      const end = cursor + builderDuration;
      generated.push({
        _uid: nextUid(),
        label: `Period ${p}`,
        start_time: fromMinutes(cursor),
        end_time: fromMinutes(end),
        kind: 'class',
        sort_order: generated.length,
      });
      cursor = end;
      if (builderBreakAfter === p && builderBreakMins > 0) {
        const bEnd = cursor + builderBreakMins;
        generated.push({
          _uid: nextUid(),
          label: 'Short Break',
          start_time: fromMinutes(cursor),
          end_time: fromMinutes(bEnd),
          kind: 'break',
          sort_order: generated.length,
        });
        cursor = bEnd;
      }
      if (builderLunchAfter === p && builderLunchMins > 0) {
        const lEnd = cursor + builderLunchMins;
        generated.push({
          _uid: nextUid(),
          label: 'Lunch Break',
          start_time: fromMinutes(cursor),
          end_time: fromMinutes(lEnd),
          kind: 'break',
          sort_order: generated.length,
        });
        cursor = lEnd;
      }
    }
    setBuilderPreview(generated);
    setConfirmOverwriteBuilder(false);
  };

  const applyBuilderPreview = () => {
    if (!builderPreview) return;
    if (rows.length > 0 && !confirmOverwriteBuilder) {
      setConfirmOverwriteBuilder(true);
      return;
    }
    setRows(builderPreview);
    setDefaultDuration(builderDuration);
    setBuilderPreview(null);
    setConfirmOverwriteBuilder(false);
    setBuilderOpen(false);
    onNotify('info', 'Schedule generated', 'Review or customise individual periods before saving.');
  };

  const commitSave = async (reassignments: ScheduleSessionReassignment[] = []) => {
    setSaving(true);
    try {
      const payload = {
        semester_id: viewedSemester?.id ?? null,
        day_of_week: selectedDay === 'default' ? null : selectedDay,
        timings:
          isNonTeaching && selectedDay !== 'default'
            ? undefined
            : rows.map(({ _uid: _u, ...rest }, idx) => ({ ...rest, sort_order: idx })),
        is_non_teaching: selectedDay === 'default' ? undefined : isNonTeaching,
        reassignments,
      };
      await onSaveSchedule(payload);
      setAffectedSessions(null);
      onNotify(
        'success',
        'Schedule saved',
        selectedDay === 'default'
          ? 'Weekly default period schedule updated.'
          : `${WEEKDAYS[selectedDay]} schedule updated.`
      );
      onClose?.();
    } catch (err: unknown) {
      onNotify('error', 'Could not save schedule', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClick = async () => {
    if (validationErrors.length > 0) return;
    setSaving(true);
    try {
      const check = await api.sessions.impactCheck({
        semester_id: viewedSemester?.id ?? null,
        day_of_week: selectedDay === 'default' ? null : selectedDay,
        timings: rows.map(({ _uid: _u, ...rest }, idx) => ({ ...rest, sort_order: idx })),
        is_non_teaching: selectedDay === 'default' ? undefined : isNonTeaching,
      });
      if (check.affected_sessions.length > 0) {
        const initMap: Record<number, string> = {};
        const firstClass = classPeriods[0];
        for (const s of check.affected_sessions) {
          initMap[s.id] =
            !isNonTeaching && firstClass
              ? `reassign:${firstClass.start_time}-${firstClass.end_time}`
              : 'delete';
        }
        setReassignmentMap(initMap);
        setAffectedSessions(check.affected_sessions);
        setSaving(false);
        return;
      }
    } catch {
      // If impactCheck fails unexpectedly, proceed to backend validation
    }
    await commitSave([]);
  };

  const handleConfirmAffected = async () => {
    if (!affectedSessions) return;
    const reassignments: ScheduleSessionReassignment[] = affectedSessions.map((s) => {
      const choice = reassignmentMap[s.id] || 'delete';
      if (choice.startsWith('reassign:')) {
        const [newStart, newEnd] = choice.replace('reassign:', '').split('-');
        return {
          session_id: s.id,
          action: 'reassign',
          new_start_time: newStart,
          new_end_time: newEnd,
        };
      }
      return { session_id: s.id, action: 'delete' };
    });
    await commitSave(reassignments);
  };

  const hasDayOverride =
    selectedDay !== 'default' && Boolean(schedule.day_overrides[selectedDay]);

  return (
    <div className="space-y-5">
      {/* Summary metrics bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
            Class periods
          </div>
          <div className="text-[18px] font-display font-bold text-[var(--ink)] tabular-nums mt-0.5">
            {isNonTeaching ? 0 : classPeriods.length}
          </div>
        </div>
        <div className="p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
            Breaks
          </div>
          <div className="text-[18px] font-display font-bold text-[var(--ink)] tabular-nums mt-0.5">
            {isNonTeaching ? 0 : breakPeriods.length}
          </div>
        </div>
        <div className="p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
            Teaching time
          </div>
          <div className="text-[18px] font-display font-bold text-[var(--ink)] tabular-nums mt-0.5">
            {isNonTeaching ? '0m' : formatDuration(totalTeachingMinutes)}
          </div>
        </div>
        <div className="p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)]">
          <label
            htmlFor="default-class-dur"
            className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]"
          >
            Default duration
          </label>
          <select
            id="default-class-dur"
            disabled={isReadOnly}
            value={defaultDuration}
            onChange={(e) => setDefaultDuration(Number(e.target.value))}
            className="mt-0.5 w-full bg-transparent text-[15px] font-display font-bold text-[var(--ink)] focus:outline-none"
          >
            {DURATION_PRESETS.map((m) => (
              <option key={m} value={m} className="bg-[var(--surface)] text-[var(--ink)]">
                {m} min
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Semester scope & Copy from previous semester */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-[16px] bg-[var(--surface-soft)] border border-[var(--border)]">
        <div className="flex items-center gap-2 text-[13px] text-[var(--ink-2)]">
          <span className="font-semibold text-[var(--ink)]">
            {viewedSemester?.name || 'Active Semester'}
          </span>
          <span className="text-[var(--muted)]">·</span>
          <span>Changes apply only to this semester</span>
        </div>
        {!isReadOnly && otherSemesters.length > 0 && viewedSemester && (
          <div className="flex items-center gap-2">
            <select
              aria-label="Copy schedule from semester"
              value={copyFromSemId}
              onChange={(e) => setCopyFromSemId(e.target.value)}
              className="px-3 py-1.5 text-[12px] app-input min-h-[34px]"
            >
              <option value="">Copy from semester...</option>
              {otherSemesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="secondary"
              size="compact"
              disabled={!copyFromSemId}
              onClick={async () => {
                if (!copyFromSemId || !viewedSemester) return;
                await onCopySemesterSchedule(Number(copyFromSemId), viewedSemester.id);
                setCopyFromSemId('');
                onNotify('success', 'Schedule copied', 'Copied period schedule into this semester.');
              }}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </Button>
          </div>
        )}
      </div>

      {/* Day-specific tabs */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Schedule day scope">
          <button
            type="button"
            role="tab"
            aria-selected={selectedDay === 'default'}
            onClick={() => setSelectedDay('default')}
            className={`px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors ${
              selectedDay === 'default'
                ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                : 'bg-[var(--surface-soft)] text-[var(--ink-2)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            Default (Weekly)
          </button>
          {WEEKDAYS.map((dayName, idx) => {
            const isSel = selectedDay === idx;
            const isOff = schedule.non_teaching_days.includes(idx);
            const hasOv = Boolean(schedule.day_overrides[idx]);
            return (
              <button
                key={dayName}
                type="button"
                role="tab"
                aria-selected={isSel}
                onClick={() => setSelectedDay(idx)}
                className={`px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 ${
                  isSel
                    ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                    : 'bg-[var(--surface-soft)] text-[var(--ink-2)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <span>{dayName}</span>
                {isOff && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--surface)]/25">
                    Off
                  </span>
                )}
                {!isOff && hasOv && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSel ? 'bg-[var(--primary-ink)]' : 'bg-[var(--saffron)]'
                    }`}
                    title="Custom day override"
                  />
                )}
              </button>
            );
          })}
        </div>

        {selectedDay !== 'default' && !isReadOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-[14px] bg-[var(--surface)] border border-[var(--border)]">
            <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={isNonTeaching}
                onChange={(e) => setIsNonTeaching(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--primary)]"
              />
              <span>Non-teaching day ({WEEKDAYS[selectedDay]})</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Copy schedule from day"
                value={copyFromDay}
                onChange={(e) => {
                  const val = e.target.value;
                  setCopyFromDay(val);
                  if (val !== '') {
                    const src = schedule.effective_by_day[Number(val)] || schedule.default_timings;
                    setRows(toDraftRows(src.map((item) => ({ ...item, id: undefined }))));
                    setIsNonTeaching(false);
                    setCopyFromDay('');
                  }
                }}
                className="px-2.5 py-1 text-[12px] app-input min-h-[34px]"
              >
                <option value="">Copy from day...</option>
                {WEEKDAYS.map((d, i) =>
                  i !== selectedDay ? (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ) : null
                )}
              </select>

              {hasDayOverride && (
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  onClick={async () => {
                    await onSaveSchedule({
                      semester_id: viewedSemester?.id ?? null,
                      day_of_week: selectedDay,
                      clear_override: true,
                      is_non_teaching: false,
                    });
                    onNotify('info', 'Reset to default', `${WEEKDAYS[selectedDay]} now uses the weekly default.`);
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to default</span>
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Optional Quick Schedule Builder */}
      {!isReadOnly && !(selectedDay !== 'default' && isNonTeaching) && (
        <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <button
            type="button"
            onClick={() => setBuilderOpen((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[var(--surface-soft)] transition-colors"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--primary)]" />
              <span className="text-[13px] font-semibold text-[var(--ink)]">
                Quick schedule builder
              </span>
              <span className="text-[12px] text-[var(--muted)]">
                Generate periods &amp; breaks from presets
              </span>
            </div>
            <span className="text-[12px] font-medium text-[var(--primary)]">
              {builderOpen ? 'Hide' : 'Open builder'}
            </span>
          </button>

          {builderOpen && (
            <div className="p-4 pt-2 border-t border-[var(--border)] space-y-4 bg-[var(--surface-soft)]/50">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                    First class starts
                  </label>
                  <TimePicker
                    value={builderStart}
                    onChange={setBuilderStart}
                    ariaLabel="Builder start time"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                    Number of classes
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={builderClassCount}
                    onChange={(e) =>
                      setBuilderClassCount(Math.max(1, Math.min(14, Number(e.target.value) || 1)))
                    }
                    className="w-full px-3 text-[13px] app-input"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                    Class duration (min)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={builderDuration}
                    onChange={(e) =>
                      setBuilderDuration(Math.max(15, Math.min(240, Number(e.target.value) || 45)))
                    }
                    className="w-full px-3 text-[13px] app-input"
                  />
                </div>
              </div>

              {/* Duration presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] text-[var(--muted)] mr-1">Presets:</span>
                {DURATION_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setBuilderDuration(m)}
                    className={`px-2.5 py-1 rounded-full text-[12px] font-medium transition-colors ${
                      builderDuration === m
                        ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                        : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--ink-2)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                    Break after period
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={builderClassCount}
                    value={builderBreakAfter}
                    onChange={(e) => setBuilderBreakAfter(Number(e.target.value) || 0)}
                    className="w-full px-3 text-[13px] app-input"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                    Break length (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={builderBreakMins}
                    onChange={(e) => setBuilderBreakMins(Number(e.target.value) || 0)}
                    className="w-full px-3 text-[13px] app-input"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                    Lunch after period
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={builderClassCount}
                    value={builderLunchAfter}
                    onChange={(e) => setBuilderLunchAfter(Number(e.target.value) || 0)}
                    className="w-full px-3 text-[13px] app-input"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                    Lunch length (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={builderLunchMins}
                    onChange={(e) => setBuilderLunchMins(Number(e.target.value) || 0)}
                    className="w-full px-3 text-[13px] app-input"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" size="compact" onClick={handleGeneratePreview}>
                  Generate preview
                </Button>
                {builderPreview && (
                  <Button type="button" size="compact" onClick={applyBuilderPreview}>
                    {confirmOverwriteBuilder ? 'Confirm replace current schedule' : 'Apply generated schedule'}
                  </Button>
                )}
              </div>

              {builderPreview && (
                <div className="p-3 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
                  <div className="text-[12px] font-semibold text-[var(--ink-2)]">
                    Preview ({builderPreview.length} entries)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {builderPreview.map((p) => (
                      <Chip key={p._uid} variant={p.kind === 'break' ? 'saffron' : 'neutral'}>
                        {p.label} · {p.start_time}–{p.end_time}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Non-teaching empty state OR Dynamic period list */}
      {selectedDay !== 'default' && isNonTeaching ? (
        <div className="p-6 rounded-[16px] bg-[var(--surface-soft)] border border-dashed border-[var(--border-strong)] text-center space-y-1">
          <div className="text-[14px] font-semibold text-[var(--ink)]">
            {WEEKDAYS[selectedDay]} is marked as a non-teaching day
          </div>
          <p className="text-[13px] text-[var(--muted)]">
            No classes or breaks will be scheduled on {WEEKDAYS[selectedDay]} unless you uncheck Non-teaching day above.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {!isReadOnly && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  onClick={() => handleAddEntry('class')}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add period</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  onClick={() => handleAddEntry('break')}
                >
                  <Coffee className="w-3.5 h-3.5" />
                  <span>Add break</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  onClick={handleAutoAlign}
                  disabled={rows.length === 0}
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Auto-align timings</span>
                </Button>
              </div>

              <label className="inline-flex items-center gap-2 text-[12px] text-[var(--ink-2)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoShiftOnDuration}
                  onChange={(e) => setAutoShiftOnDuration(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[var(--primary)]"
                />
                <span>Auto-shift subsequent periods</span>
              </label>
            </div>
          )}

          {validationErrors.length > 0 && (
            <div
              role="alert"
              className="p-3 rounded-[14px] bg-[var(--risk-bg)] border border-[var(--risk)]/30 text-[var(--risk)] text-[13px] space-y-1"
            >
              {validationErrors.map((err, i) => (
                <div key={i}>{err}</div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {rows.map((item, idx) => {
              const dur = toMinutes(item.end_time) - toMinutes(item.start_time);
              return (
                <div
                  key={item._uid}
                  draggable={!isReadOnly}
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex === null || dragIndex === idx) return;
                    setRows((prev) => {
                      const next = [...prev];
                      const [moved] = next.splice(dragIndex, 1);
                      next.splice(idx, 0, moved);
                      return next.map((r, i) => ({ ...r, sort_order: i }));
                    });
                    setDragIndex(null);
                  }}
                  className={`p-3 rounded-[16px] border transition-colors animate-list-in ${
                    item.kind === 'break'
                      ? 'bg-[var(--surface-soft)] border-dashed border-[var(--border-strong)]'
                      : 'bg-[var(--surface)] border-[var(--border)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {!isReadOnly && (
                      <span
                        className="text-[var(--muted)] cursor-grab active:cursor-grabbing px-0.5"
                        title="Drag to reorder"
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>
                    )}

                    <input
                      type="text"
                      value={item.label}
                      disabled={isReadOnly}
                      aria-label={`Period ${idx + 1} name`}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                        )
                      }
                      className="flex-1 min-w-[130px] px-3 py-1.5 text-[13px] app-input min-h-[38px]"
                    />

                    <select
                      value={item.kind}
                      disabled={isReadOnly}
                      aria-label={`Period ${idx + 1} type`}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, kind: e.target.value as 'class' | 'break' } : r
                          )
                        )
                      }
                      className="px-2.5 py-1.5 text-[13px] app-input min-h-[38px]"
                    >
                      <option value="class">Class</option>
                      <option value="break">Break</option>
                    </select>

                    <div className="flex items-center gap-1.5">
                      <TimePicker
                        value={item.start_time}
                        onChange={(hhmm) => updateRowTime(idx, 'start_time', hhmm)}
                        ariaLabel={`${item.label || `Period ${idx + 1}`} start time`}
                        disabled={isReadOnly}
                      />
                      <span className="text-[12px] text-[var(--muted)]">to</span>
                      <TimePicker
                        value={item.end_time}
                        onChange={(hhmm) => updateRowTime(idx, 'end_time', hhmm)}
                        ariaLabel={`${item.label || `Period ${idx + 1}`} end time`}
                        disabled={isReadOnly}
                      />
                    </div>

                    <Chip variant={dur > 0 ? 'neutral' : 'risk'} className="tabular-nums">
                      {dur > 0 ? `${dur}m` : 'Invalid'}
                    </Chip>

                    {!isReadOnly && (
                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          onClick={() => handleMove(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move ${item.label} up`}
                          title="Move up"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(idx, 1)}
                          disabled={idx === rows.length - 1}
                          aria-label={`Move ${item.label} down`}
                          title="Move down"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddEntry('class', idx)}
                          aria-label={`Insert period after ${item.label}`}
                          title="Insert period below"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:bg-[var(--surface-hover)]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(idx)}
                          aria-label={`Duplicate ${item.label}`}
                          title="Duplicate"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:bg-[var(--surface-hover)]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRows((prev) =>
                              prev
                                .filter((_, i) => i !== idx)
                                .map((r, i) => ({ ...r, sort_order: i }))
                            )
                          }
                          aria-label={`Delete ${item.label}`}
                          title="Delete"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--risk)] hover:bg-[var(--risk-bg)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer actions */}
      <div className="pt-3 border-t border-[var(--border)] flex items-center justify-end gap-2.5">
        {onClose && (
          <Button type="button" variant="secondary" size="compact" onClick={onClose}>
            Cancel
          </Button>
        )}
        {!isReadOnly && (
          <Button
            type="button"
            size="compact"
            disabled={saving || validationErrors.length > 0}
            onClick={handleSaveClick}
          >
            {saving ? 'Saving...' : 'Save schedule'}
          </Button>
        )}
      </div>

      {/* Protected Timetable Data Confirmation Modal */}
      {affectedSessions && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 animate-backdrop-in"
          role="dialog"
          aria-modal="true"
          aria-label="Affected timetable classes"
        >
          <div
            style={{ boxShadow: 'var(--shadow-pop)' }}
            className="bg-[var(--surface)] border border-[var(--border)] rounded-[22px] max-w-lg w-full p-6 space-y-4 animate-modal-in"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[var(--warn-bg)] text-[var(--warn)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-[17px] font-bold text-[var(--ink)]">
                  Timetable classes affected
                </h3>
                <p className="text-[13px] text-[var(--ink-2)] mt-0.5">
                  {affectedSessions.length} scheduled class slot(s) no longer fit the updated periods. Reassign them or confirm removal. Historical attendance records will remain untouched.
                </p>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {affectedSessions.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-[14px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[var(--ink)]">
                      {s.subject_code || s.subject_name} · {WEEKDAYS[s.day_of_week]} ({s.start_time}–{s.end_time})
                    </span>
                    <span className="text-[11px] text-[var(--warn)] font-medium">{s.reason}</span>
                  </div>
                  <select
                    aria-label={`Action for ${s.subject_code || s.subject_name}`}
                    value={reassignmentMap[s.id] || 'delete'}
                    onChange={(e) =>
                      setReassignmentMap((prev) => ({ ...prev, [s.id]: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-[12px] app-input min-h-[36px]"
                  >
                    {!isNonTeaching &&
                      classPeriods.map((cp) => (
                        <option key={cp._uid} value={`reassign:${cp.start_time}-${cp.end_time}`}>
                          Reassign to {cp.label} ({cp.start_time}–{cp.end_time})
                        </option>
                      ))}
                    <option value="delete">Remove timetable slot (keep attendance history)</option>
                  </select>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="compact"
                onClick={() => setAffectedSessions(null)}
              >
                Cancel
              </Button>
              <Button type="button" size="compact" disabled={saving} onClick={handleConfirmAffected}>
                {saving ? 'Applying...' : 'Confirm & save schedule'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
