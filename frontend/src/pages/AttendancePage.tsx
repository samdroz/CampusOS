import React, { useState, useEffect } from 'react';
import {
  UserCheck,
  Plus,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  MinusCircle,
  Trash2,
  Edit2,
  X,
  Sliders,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceSimulationResult,
  AttendanceStatus,
  OverallAttendanceSummary,
  Subject,
} from '../types';
import { api } from '../api/client';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { AcademicLoader } from '../components/AcademicLoader';

function localTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface AttendancePageProps {
  summary: OverallAttendanceSummary | null;
  records: AttendanceRecord[];
  subjects: Subject[];
  loading: boolean;
  isReadOnly?: boolean;
  viewedSemesterId?: number | null;
  onUpdatePolicy?: (excusedPolicy: 'exclude' | 'count_as_attended') => Promise<void>;
  onRecordAttendance: (data: Partial<AttendanceRecord>) => Promise<void>;
  onUpdateAttendance: (id: number, data: Partial<AttendanceRecord>) => Promise<void>;
  onDeleteAttendance: (id: number) => Promise<void>;
}

export const AttendancePage: React.FC<AttendancePageProps> = ({
  summary,
  records,
  subjects,
  loading,
  isReadOnly = false,
  viewedSemesterId = null,
  onUpdatePolicy,
  onRecordAttendance,
  onUpdateAttendance,
  onDeleteAttendance,
}) => {
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);

  // What-If Simulator state
  const [showSimulator, setShowSimulator] = useState(false);
  const [simSubjectId, setSimSubjectId] = useState<string>('overall');
  const [simPresent, setSimPresent] = useState('2');
  const [simAbsent, setSimAbsent] = useState('0');
  const [simThreshold, setSimThreshold] = useState('');
  const [simResult, setSimResult] = useState<AttendanceSimulationResult | null>(null);
  const [simError, setSimError] = useState('');
  const [simRunning, setSimRunning] = useState(false);

  const [formData, setFormData] = useState({
    subject_id: subjects[0]?.id || 0,
    date: localTodayIso(),
    status: 'present' as AttendanceStatus,
    session_name: 'Regular Class',
    notes: '',
  });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormData({
      subject_id: subjects[0]?.id || 0,
      date: localTodayIso(),
      status: 'present',
      session_name: 'Regular Class',
      notes: '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (r: AttendanceRecord) => {
    setEditingRecord(r);
    setFormData({
      subject_id: r.subject_id,
      date: r.date,
      status: r.status,
      session_name: r.session_name,
      notes: r.notes || '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.subject_id) {
      setFormError('Subject is required');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      if (editingRecord) {
        await onUpdateAttendance(editingRecord.id, formData);
      } else {
        await onRecordAttendance(formData);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'Operation failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Filter records
  const filteredRecords = records.filter((r) => {
    if (subjectFilter !== 'all' && r.subject_id !== parseInt(subjectFilter)) return false;
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (dateFrom && r.date < dateFrom) return false;
    if (dateTo && r.date > dateTo) return false;
    return true;
  });

  const overallPct = summary?.overall_percentage;
  const isOverallWarning = summary?.is_warning;
  const warningThreshold = summary?.warning_threshold || 75;
  const excusedPolicy = summary?.excused_policy || 'exclude';

  // Invalidate stale simulation results whenever underlying attendance records, semester, policies, or inputs change
  useEffect(() => {
    setSimResult(null);
    setSimError('');
  }, [records, viewedSemesterId, excusedPolicy, warningThreshold, simSubjectId, simPresent, simAbsent, simThreshold]);

  const runSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimRunning(true);
    setSimError('');
    try {
      const presentInt = Math.max(0, parseInt(simPresent || '0', 10) || 0);
      const absentInt = Math.max(0, parseInt(simAbsent || '0', 10) || 0);
      const threshVal = simThreshold.trim() ? parseFloat(simThreshold) : null;
      const res = await api.attendance.simulate({
        subject_id: simSubjectId === 'overall' ? null : parseInt(simSubjectId, 10),
        semester_id: viewedSemesterId,
        additional_present: presentInt,
        additional_absent: absentInt,
        threshold_override: threshVal && Number.isFinite(threshVal) ? threshVal : null,
      });
      setSimResult(res);
    } catch (err: any) {
      setSimError(err?.message || 'Unable to run attendance simulation.');
    } finally {
      setSimRunning(false);
    }
  };

  if (loading && !summary && records.length === 0) {
    return (
      <div className="p-4 sm:p-8 max-w-7xl mx-auto flex items-center justify-center min-h-[50vh]">
        <AcademicLoader module="attendance" size="lg" message="Calculating attendance compliance..." />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-medium text-txt-primary tracking-tight">
            Attendance
          </h2>
          <p className="text-xs sm:text-sm text-txt-secondary mt-1">
            Track class participation, minimum compliance, and absence logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onUpdatePolicy && (
            <select
              aria-label="Excused absence policy"
              value={excusedPolicy}
              onChange={(e) =>
                onUpdatePolicy(e.target.value as 'exclude' | 'count_as_attended')
              }
              className="px-2.5 py-1.5 text-xs app-input rounded-lg text-txt-secondary"
              title="How excused absences count toward your attendance percentage"
            >
              <option value="exclude">Excused: Exclude</option>
              <option value="count_as_attended">Excused: Count as Present</option>
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowSimulator((v) => !v)}
            className={`inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              showSimulator
                ? 'bg-accent-subtle text-accent-text border-accent/30'
                : 'bg-surface-elevated hover:bg-surface-hover border-border-subtle text-txt-primary'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>What-If Simulator</span>
          </button>
          <button
            onClick={openCreateModal}
            disabled={isReadOnly}
            title={isReadOnly ? 'Archived semester is read-only' : undefined}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Record Attendance</span>
          </button>
        </div>
      </div>

      {/* What-If Attendance Simulator (Temporary / Non-destructive) */}
      {showSimulator && (
        <div className="app-panel rounded-xl p-4 space-y-3 border border-accent/25">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-medium text-txt-primary">Attendance What-If Simulator</h3>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-accent-subtle text-accent-text border border-accent/30">
                  Simulation
                </span>
              </div>
              <p className="text-[11px] text-txt-muted mt-0.5">
                Preview upcoming classes attended or missed without modifying saved attendance logs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSimulator(false)}
              className="text-txt-muted hover:text-txt-primary p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={runSimulation} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-txt-secondary mb-1">Scope</label>
              <select
                value={simSubjectId}
                onChange={(e) => setSimSubjectId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg"
              >
                <option value="overall">Overall Semester Attendance</option>
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-txt-secondary mb-1">Next Present</label>
              <input
                type="number"
                min="0"
                max="500"
                value={simPresent}
                onChange={(e) => setSimPresent(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-txt-secondary mb-1">Next Missed</label>
              <input
                type="number"
                min="0"
                max="500"
                value={simAbsent}
                onChange={(e) => setSimAbsent(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs app-input rounded-lg font-mono"
              />
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-[11px] text-txt-secondary mb-1">Target %</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  step="0.5"
                  value={simThreshold}
                  onChange={(e) => setSimThreshold(e.target.value)}
                  placeholder={`${warningThreshold}`}
                  className="w-full px-2 py-1.5 text-xs app-input rounded-lg font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={simRunning}
                className="self-end px-3 py-1.5 text-xs font-medium rounded-lg bg-accent hover:bg-accent-hover text-white disabled:opacity-50"
              >
                {simRunning ? '...' : 'Preview'}
              </button>
            </div>
          </form>

          {simError && <p className="text-xs text-semantic-danger">{simError}</p>}

          {simResult && (
            <div className="p-3 rounded-lg bg-surface-elevated border border-border-subtle flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="text-txt-secondary">
                  {simResult.subject_name ? `${simResult.subject_name}: ` : 'Overall Semester: '}
                  <span className="font-mono text-txt-primary">
                    {simResult.baseline_percentage !== null ? `${simResult.baseline_percentage}%` : 'N/A'}
                  </span>
                  {' → '}
                  <span
                    className={`font-mono font-medium ${
                      simResult.is_below_threshold ? 'text-semantic-danger' : 'text-semantic-success'
                    }`}
                  >
                    {simResult.simulated_percentage !== null ? `${simResult.simulated_percentage}%` : 'N/A'}
                  </span>
                  {' '}
                  ({simResult.simulated_attended}/{simResult.simulated_eligible} eligible)
                </p>
                {simResult.projection_note && (
                  <p className="text-[11px] text-txt-muted">{simResult.projection_note}</p>
                )}
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                {!simResult.is_below_threshold ? (
                  <span className="px-2 py-0.5 rounded bg-semantic-success-subtle text-semantic-success border border-semantic-success/20">
                    Can miss {simResult.safe_to_miss} more
                  </span>
                ) : simResult.recovery_feasible && simResult.classes_needed_to_recover !== null ? (
                  <span className="px-2 py-0.5 rounded bg-semantic-danger-subtle text-semantic-danger border border-semantic-danger/20">
                    Need {simResult.classes_needed_to_recover} consecutive present
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-semantic-danger-subtle text-semantic-danger border border-semantic-danger/20">
                    Target unreachable
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Threshold Warning Banner */}
      {isOverallWarning && (
        <div className="p-3.5 rounded-xl bg-semantic-danger-subtle border border-semantic-danger/20 flex items-center justify-between text-xs text-semantic-danger">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Overall attendance is {overallPct}%, which is below your {warningThreshold}% threshold.
            </span>
          </div>
          <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-semantic-danger/10">
            Below threshold
          </span>
        </div>
      )}

      {/* Overall Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Overall Percentage Card */}
        <div className="col-span-2 lg:col-span-1 app-card p-4 rounded-xl flex flex-col justify-between">
          <div>
            <span className="text-xs font-normal text-txt-muted">Overall rate</span>
            <div className="mt-1 flex items-baseline space-x-2">
              <span className="text-[26px] font-medium font-mono tabular-nums text-txt-primary leading-none">
                {overallPct !== null && overallPct !== undefined ? `${overallPct}%` : 'N/A'}
              </span>
            </div>
            <p className="text-[11px] text-txt-muted mt-1">
              {overallPct === null ? 'No sessions logged' : `${summary?.total_attended} of ${summary?.total_eligible} eligible`}
            </p>
          </div>
          <div className="mt-2.5 w-full bg-surface-elevated rounded-full h-1.5 overflow-hidden border border-border-subtle">
            <div
              className={`h-full transition-[width] duration-300 ${isOverallWarning ? 'bg-semantic-danger' : 'bg-semantic-success'}`}
              style={{ width: `${Math.min(overallPct || 0, 100)}%` }}
            />
          </div>
        </div>

        {/* Attended */}
        <div className="app-card p-4 rounded-xl flex items-center space-x-3">
          <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle text-semantic-success">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-txt-muted font-normal">Attended</p>
            <p className="text-lg font-medium font-mono text-txt-primary leading-tight">{summary?.total_attended || 0}</p>
            <p className="text-[10px] text-txt-muted">Present</p>
          </div>
        </div>

        {/* Absent */}
        <div className="app-card p-4 rounded-xl flex items-center space-x-3">
          <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle text-semantic-danger">
            <XCircle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-txt-muted font-normal">Missed</p>
            <p className="text-lg font-medium font-mono text-txt-primary leading-tight">{summary?.total_absent || 0}</p>
            <p className="text-[10px] text-txt-muted">Unexcused</p>
          </div>
        </div>

        {/* Excused */}
        <div className="app-card p-4 rounded-xl flex items-center space-x-3">
          <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle text-txt-secondary">
            <HelpCircle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-txt-muted font-normal">Excused</p>
            <p className="text-lg font-medium font-mono text-txt-primary leading-tight">{summary?.total_excused || 0}</p>
            <p className="text-[10px] text-txt-muted">Authorized</p>
          </div>
        </div>

        {/* Cancelled */}
        <div className="app-card p-4 rounded-xl flex items-center space-x-3">
          <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle text-txt-muted">
            <MinusCircle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs text-txt-muted font-normal">Cancelled</p>
            <p className="text-lg font-medium font-mono text-txt-primary leading-tight">{summary?.total_cancelled || 0}</p>
            <p className="text-[10px] text-txt-muted">Excluded</p>
          </div>
        </div>
      </div>

      {/* Per-Subject Attendance Breakdown Cards */}
      <div className="space-y-3">
        <h3 className="text-xs font-medium text-txt-secondary">
          Course breakdown
        </h3>
        {(!summary?.subjects || summary.subjects.length === 0) ? (
          <div className="app-panel p-6 rounded-xl text-center text-xs text-txt-muted">
            No subjects configured yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {summary.subjects.map((s) => (
              <div
                key={s.subject_id}
                className={`app-card p-4 rounded-xl space-y-2.5 ${
                  s.is_warning ? 'border-semantic-danger/30' : ''
                }`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span
                      className="font-mono text-xs font-medium px-2 py-0.5 rounded border"
                      style={{
                        backgroundColor: `${s.subject_color || '#2563eb'}12`,
                        color: s.subject_color || '#2563eb',
                        borderColor: `${s.subject_color || '#2563eb'}30`,
                      }}
                    >
                      {s.subject_code}
                    </span>
                    <h4 className="text-sm font-medium text-txt-primary mt-1.5 truncate">{s.subject_name}</h4>
                  </div>
                  <div className="text-right">
                    <span
                      className={`text-base font-medium font-mono ${
                        s.is_warning ? 'text-semantic-danger' : 'text-txt-primary'
                      }`}
                    >
                      {s.percentage !== null ? `${s.percentage}%` : 'N/A'}
                    </span>
                    <p className={`text-[10px] font-mono ${s.is_warning ? 'text-semantic-danger' : 'text-txt-muted'}`}>
                      Target {s.target_threshold ?? warningThreshold}%{s.is_custom_threshold ? ' (Custom)' : ''}
                    </p>
                  </div>
                </div>

                <div className="w-full bg-surface-elevated rounded-full h-1.5 overflow-hidden border border-border-subtle">
                  <div
                    className={`h-full ${s.is_warning ? 'bg-semantic-danger' : 'bg-accent'}`}
                    style={{ width: `${s.percentage || 0}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-txt-secondary pt-0.5">
                  <span>
                    Attended: <span className="text-txt-primary font-mono">{s.attended}</span>/{s.total_eligible}
                  </span>
                  <span>
                    Absent: <span className={s.absent > 0 ? 'text-semantic-danger font-mono' : 'text-txt-secondary font-mono'}>{s.absent}</span>
                  </span>
                  {s.excused > 0 && <span>Excused: {s.excused}</span>}
                </div>

                {/* Deterministic Bunk / Recovery Projection */}
                <div className="pt-2 border-t border-border-subtle flex items-center justify-between text-[11px] gap-2">
                  {s.total_eligible === 0 ? (
                    <span className="text-txt-muted">No eligible classes logged yet</span>
                  ) : !s.is_warning ? (
                    <span className="text-semantic-success font-medium">
                      Safe to miss <span className="font-mono">{s.safe_to_miss ?? 0}</span> class{(s.safe_to_miss ?? 0) === 1 ? '' : 'es'}
                    </span>
                  ) : s.recovery_feasible && s.classes_needed_to_recover !== null && s.classes_needed_to_recover !== undefined ? (
                    <span className="text-semantic-danger font-medium">
                      Need <span className="font-mono">{s.classes_needed_to_recover}</span> in a row
                      {typeof s.attendance_deficit === 'number' && s.attendance_deficit > 0
                        ? ` (deficit: ${s.attendance_deficit})`
                        : ''}
                    </span>
                  ) : (
                    <span className="text-semantic-danger font-medium">
                      {s.target_threshold}% unreachable after absence
                    </span>
                  )}

                  {typeof s.remaining_scheduled_classes === 'number' && (
                    <span
                      className="text-[10px] font-mono text-txt-muted shrink-0"
                      title={
                        s.projected_max_percentage !== null && s.projected_max_percentage !== undefined
                          ? `Max achievable this semester: ${s.projected_max_percentage}%`
                          : undefined
                      }
                    >
                      {s.remaining_scheduled_classes} left
                      {s.projected_max_percentage !== null && s.projected_max_percentage !== undefined
                        ? ` (max ${s.projected_max_percentage}%)`
                        : ''}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* History Log & Filters */}
      <div className="app-panel rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
          <h3 className="text-sm font-medium text-txt-primary flex items-center space-x-2">
            <Calendar className="w-4 h-4 text-accent" />
            <span>Attendance history ({filteredRecords.length})</span>
          </h3>

          {/* Filter controls */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-2.5 py-1 text-xs app-input rounded-lg text-txt-secondary focus:outline-none"
            >
              <option value="all">All Courses</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1 text-xs app-input rounded-lg text-txt-secondary focus:outline-none capitalize"
            >
              <option value="all">All Statuses</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
              <option value="excused">Excused</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              placeholder="From"
              className="px-2 py-1 text-xs app-input rounded-lg text-txt-secondary focus:outline-none"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              placeholder="To"
              className="px-2 py-1 text-xs app-input rounded-lg text-txt-secondary focus:outline-none"
            />
            {(subjectFilter !== 'all' || statusFilter !== 'all' || dateFrom || dateTo) && (
              <button
                onClick={() => {
                  setSubjectFilter('all');
                  setStatusFilter('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="text-xs text-txt-muted hover:text-txt-primary underline px-1"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Table of Records */}
        {filteredRecords.length === 0 ? (
          <EmptyState
            icon={UserCheck}
            title="No attendance records found"
            description="No logs match your filter criteria or no attendance has been recorded yet."
            actionText={isReadOnly ? undefined : 'Record First Session'}
            onAction={isReadOnly ? undefined : openCreateModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] font-medium text-txt-muted border-b border-border-subtle">
                <tr>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Course</th>
                  <th className="py-2.5 px-3">Session</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filteredRecords.map((r) => {
                  let badge = 'bg-semantic-success-subtle text-semantic-success border-semantic-success/20';
                  if (r.status === 'absent') badge = 'bg-semantic-danger-subtle text-semantic-danger border-semantic-danger/20';
                  else if (r.status === 'excused') badge = 'bg-surface-elevated text-txt-secondary border-border-subtle';
                  else if (r.status === 'cancelled') badge = 'bg-surface-elevated text-txt-muted border-border-subtle';

                  return (
                    <tr key={r.id} className="hover:bg-surface-elevated/40 transition-colors">
                      <td className="py-2.5 px-3 font-mono text-txt-secondary">{r.date}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className="font-mono font-medium px-1.5 py-0.5 rounded text-[10px]"
                          style={{
                            backgroundColor: `${r.subject_color || '#2563eb'}12`,
                            color: r.subject_color || '#2563eb',
                          }}
                        >
                          {r.subject_code}
                        </span>
                        <span className="ml-2 font-normal text-txt-primary">{r.subject_name}</span>
                      </td>
                      <td className="py-2.5 px-3 text-txt-secondary">{r.session_name}</td>
                      <td className="py-2.5 px-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium capitalize border ${badge}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-txt-muted max-w-xs truncate">{r.notes || '—'}</td>
                      <td className="py-2.5 px-3 text-right space-x-1">
                        <button
                          onClick={() => openEditModal(r)}
                          disabled={isReadOnly}
                          className="p-1 text-txt-muted hover:text-txt-primary rounded hover:bg-surface-elevated transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          title={isReadOnly ? 'Archived semester is read-only' : 'Edit'}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(r)}
                          disabled={isReadOnly}
                          className="p-1 text-txt-muted hover:text-semantic-danger rounded hover:bg-surface-elevated transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          title={isReadOnly ? 'Archived semester is read-only' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-fadeIn">
          <div className="bg-surface border border-border-default rounded-xl max-w-md w-full p-5 shadow-xl animate-fadeIn">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <h3 className="text-sm font-medium text-txt-primary">
                {editingRecord ? 'Edit Attendance Record' : 'Record Class Attendance'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-txt-muted hover:text-txt-primary p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-3 p-2.5 rounded-lg bg-semantic-danger-subtle text-xs text-semantic-danger">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-normal text-txt-secondary mb-1">
                  Subject *
                </label>
                <select
                  required
                  value={formData.subject_id}
                  disabled={!!editingRecord}
                  onChange={(e) => setFormData({ ...formData, subject_id: parseInt(e.target.value) })}
                  className="w-full px-3 py-1.5 text-xs app-input rounded-lg disabled:opacity-50"
                >
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.code} - {sub.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.date}
                    disabled={!!editingRecord}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-normal text-txt-secondary mb-1">
                    Status *
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as AttendanceStatus })}
                    className="w-full px-3 py-1.5 text-xs app-input rounded-lg capitalize"
                  >
                    <option value="present">Present</option>
                    <option value="absent">Absent</option>
                    <option value="excused">Excused</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-normal text-txt-secondary mb-1">
                  Session Name
                </label>
                <input
                  type="text"
                  value={formData.session_name}
                  onChange={(e) => setFormData({ ...formData, session_name: e.target.value })}
                  placeholder="e.g. Morning Lecture, Lab Session 4"
                  className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-normal text-txt-secondary mb-1">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="e.g. Medical slip submitted, quiz given..."
                  className="w-full px-3 py-1.5 text-xs app-input rounded-lg"
                />
              </div>

              <div className="pt-2 border-t border-border-subtle flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-normal text-txt-primary bg-surface-elevated rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : editingRecord ? 'Save Changes' : 'Record Attendance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        title="Delete Attendance Record"
        message={`Are you sure you want to delete the attendance log for ${deleteTarget?.subject_name} on ${deleteTarget?.date}?`}
        confirmText="Delete Record"
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteAttendance(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
