import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  Award,
  UserCheck,
  CheckSquare,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import { api } from '../api/client';
import {
  HistoricalAnalyticsOverview,
  Semester,
  Subject,
} from '../types';
import { AcademicLoader } from '../components/AcademicLoader';
import { EmptyState } from '../components/EmptyState';

interface AnalyticsPageProps {
  semesters: Semester[];
  subjects: Subject[];
  viewedSemesterId: number | null;
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  semesters,
  subjects,
  viewedSemesterId,
}) => {
  const [filterSemesterId, setFilterSemesterId] = useState<string>('all');
  const [filterSubjectId, setFilterSubjectId] = useState<string>('all');
  const [data, setData] = useState<HistoricalAnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.analytics.overview({
        semester_id: filterSemesterId === 'all' ? null : parseInt(filterSemesterId, 10),
        subject_id: filterSubjectId === 'all' ? null : parseInt(filterSubjectId, 10),
      });
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to load historical academic analytics.');
    } finally {
      setLoading(false);
    }
  }, [filterSemesterId, filterSubjectId]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  if (loading && !data) {
    return (
      <div className="p-4 sm:p-8 max-w-7xl mx-auto flex items-center justify-center min-h-[50vh]">
        <AcademicLoader module="subjects" size="lg" message="Aggregating academic analytics..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 sm:p-8 max-w-7xl mx-auto">
        <div className="p-4 rounded-xl bg-semantic-danger-subtle border border-semantic-danger/20 text-xs text-semantic-danger flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={fetchAnalytics} className="underline font-medium">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const deg = data?.degree_summary;
  const trends = data?.semester_trends || [];
  const subjRows = data?.subject_analytics || [];

  const gpaPoints = trends.filter((t) => t.display_gpa !== null && t.display_gpa !== undefined);
  const cgpaPoints = trends.filter((t) => t.cumulative_cgpa !== null && t.cumulative_cgpa !== undefined);
  const maxGpaValue = Math.max(
    10,
    ...gpaPoints.map((t) => t.display_gpa || 0),
    ...cgpaPoints.map((t) => t.cumulative_cgpa || 0)
  );

  // SVG Trend Chart Geometry
  const svgW = 640;
  const svgH = 200;
  const padX = 44;
  const padY = 22;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const getX = (idx: number, total: number) =>
    total <= 1 ? padX + plotW / 2 : padX + (idx / (total - 1)) * plotW;
  const getY = (val: number) => padY + plotH - (Math.min(val, maxGpaValue) / maxGpaValue) * plotH;

  const gpaPath = trends
    .map((t, idx) =>
      t.display_gpa !== null && t.display_gpa !== undefined
        ? `${idx === 0 || trends[idx - 1]?.display_gpa == null ? 'M' : 'L'} ${getX(idx, trends.length).toFixed(1)} ${getY(t.display_gpa).toFixed(1)}`
        : ''
    )
    .filter(Boolean)
    .join(' ');

  const cgpaPath = trends
    .map((t, idx) =>
      t.cumulative_cgpa !== null && t.cumulative_cgpa !== undefined
        ? `${idx === 0 || trends[idx - 1]?.cumulative_cgpa == null ? 'M' : 'L'} ${getX(idx, trends.length).toFixed(1)} ${getY(t.cumulative_cgpa).toFixed(1)}`
        : ''
    )
    .filter(Boolean)
    .join(' ');

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-medium text-txt-primary tracking-tight">
            Historical Academic Analytics
          </h2>
          <p className="text-xs sm:text-sm text-txt-secondary mt-1">
            Multi-semester GPA/CGPA progression, credit completion, attendance, and assessment performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <select
            aria-label="Filter analytics by semester"
            value={filterSemesterId}
            onChange={(e) => {
              setFilterSemesterId(e.target.value);
              setFilterSubjectId('all');
            }}
            className="px-2.5 py-1.5 text-xs app-input rounded-lg"
          >
            <option value="all">All Semesters ({semesters.length})</option>
            {viewedSemesterId && (
              <option value={String(viewedSemesterId)}>Current Viewed Semester</option>
            )}
            {semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter analytics by subject"
            value={filterSubjectId}
            onChange={(e) => setFilterSubjectId(e.target.value)}
            className="px-2.5 py-1.5 text-xs app-input rounded-lg"
          >
            <option value="all">All Subjects</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.code} — {sub.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Degree KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="app-card p-4 rounded-xl space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-txt-muted">Latest CGPA</span>
            <Award className="w-4 h-4 text-accent" />
          </div>
          <p className="text-2xl font-medium font-mono tabular-nums text-txt-primary">
            {deg?.latest_cgpa !== null && deg?.latest_cgpa !== undefined
              ? deg.latest_cgpa.toFixed(2)
              : 'N/A'}
          </p>
          <p className="text-[11px] text-txt-muted">
            {deg?.cgpa_blocked_reason
              ? 'Mixed scale blocked'
              : deg?.cgpa_is_approximate
              ? 'Approximate (historical GPA)'
              : deg?.cgpa_source_label === 'official_confirmed'
              ? 'Official record'
              : deg?.latest_cgpa != null
              ? 'Calculated credit-weighted'
              : 'Insufficient records'}
          </p>
        </div>

        <div className="app-card p-4 rounded-xl space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-txt-muted">Earned Credits</span>
            <BookOpen className="w-4 h-4 text-txt-muted" />
          </div>
          <p className="text-2xl font-medium font-mono tabular-nums text-txt-primary">
            {deg?.total_earned_credits ?? 0}
            {deg?.graduation_credits_required ? ` / ${deg.graduation_credits_required}` : ''}
          </p>
          {deg?.degree_completion_percentage !== null && deg?.degree_completion_percentage !== undefined ? (
            <div className="pt-1 space-y-1">
              <div className="w-full h-1.5 rounded-full bg-surface-elevated overflow-hidden border border-border-subtle">
                <div
                  className="h-full bg-accent"
                  style={{ width: `${Math.min(100, deg.degree_completion_percentage)}%` }}
                />
              </div>
              <p className="text-[10px] font-mono text-txt-secondary">
                {deg.degree_completion_percentage}% of required credits
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-txt-muted">Target credits unconfigured</p>
          )}
        </div>

        <div className="app-card p-4 rounded-xl space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-txt-muted">Overall Attendance</span>
            <UserCheck className="w-4 h-4 text-txt-muted" />
          </div>
          <p className="text-2xl font-medium font-mono tabular-nums text-txt-primary">
            {deg?.overall_attendance_percentage !== null && deg?.overall_attendance_percentage !== undefined
              ? `${deg.overall_attendance_percentage}%`
              : 'N/A'}
          </p>
          <p className="text-[11px] text-txt-muted">
            {deg?.semesters_count || 0} semester{(deg?.semesters_count || 0) === 1 ? '' : 's'} tracked
          </p>
        </div>

        <div className="app-card p-4 rounded-xl space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-txt-muted">Tasks &amp; Arrears</span>
            <CheckSquare className="w-4 h-4 text-txt-muted" />
          </div>
          <p className="text-2xl font-medium font-mono tabular-nums text-txt-primary">
            {deg?.overall_assignment_completion_percentage !== null &&
            deg?.overall_assignment_completion_percentage !== undefined
              ? `${deg.overall_assignment_completion_percentage}%`
              : 'N/A'}
          </p>
          <p className="text-[11px] text-txt-muted">
            {deg?.unresolved_arrears_count
              ? `${deg.unresolved_arrears_count} unresolved arrear(s)`
              : `${deg?.total_repeated_attempts || 0} repeated attempt(s)`}
          </p>
        </div>
      </div>

      {/* Honest Data / Configuration Notes */}
      {data?.notes && data.notes.length > 0 && (
        <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle text-xs text-txt-secondary space-y-1">
          {data.notes.map((n, i) => (
            <div key={i} className="flex items-center space-x-2">
              <AlertCircle className="w-3.5 h-3.5 text-txt-muted shrink-0" />
              <span>{n}</span>
            </div>
          ))}
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. SVG GPA & CGPA Progression Chart */}
        <div className="app-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <TrendingUp className="w-4 h-4 text-accent" />
              <h3 className="text-sm font-medium text-txt-primary">GPA &amp; CGPA Trend</h3>
            </div>
            <div className="flex items-center space-x-3 text-[11px] text-txt-secondary">
              <span className="inline-flex items-center space-x-1">
                <span className="w-2.5 h-0.5 bg-accent inline-block" />
                <span>Semester GPA</span>
              </span>
              <span className="inline-flex items-center space-x-1">
                <span className="w-2.5 h-0.5 border-t-2 border-dashed border-emerald-500 inline-block" />
                <span>Cumulative CGPA</span>
              </span>
            </div>
          </div>

          {gpaPoints.length === 0 && cgpaPoints.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title="No GPA data recorded yet"
              description="Record official semester GPAs or graded subject results to plot progression."
            />
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                role="img"
                aria-label="Semester GPA and cumulative CGPA progression chart"
                className="w-full h-48 select-none"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const yVal = frac * maxGpaValue;
                  const yPos = getY(yVal);
                  return (
                    <g key={frac}>
                      <line
                        x1={padX}
                        y1={yPos}
                        x2={svgW - padX}
                        y2={yPos}
                        stroke="var(--border-subtle)"
                        strokeWidth="1"
                      />
                      <text
                        x={padX - 8}
                        y={yPos + 3}
                        textAnchor="end"
                        fill="var(--text-muted)"
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {yVal.toFixed(1)}
                      </text>
                    </g>
                  );
                })}

                {cgpaPath && (
                  <path
                    d={cgpaPath}
                    fill="none"
                    stroke="var(--semantic-success, #10b981)"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                  />
                )}
                {gpaPath && (
                  <path
                    d={gpaPath}
                    fill="none"
                    stroke="var(--accent-primary, #2563eb)"
                    strokeWidth="2.5"
                  />
                )}

                {trends.map((t, idx) => {
                  const x = getX(idx, trends.length);
                  return (
                    <g key={t.semester_id}>
                      {t.display_gpa !== null && t.display_gpa !== undefined && (
                        <circle
                          cx={x}
                          cy={getY(t.display_gpa)}
                          r="4.5"
                          fill={t.gpa_source_label === 'official' ? 'var(--accent-primary, #2563eb)' : 'var(--bg-surface)'}
                          stroke="var(--accent-primary, #2563eb)"
                          strokeWidth="2"
                        >
                          <title>
                            {`${t.semester_name}: ${t.display_gpa.toFixed(2)} (${t.gpa_source_label})`}
                          </title>
                        </circle>
                      )}
                      {t.cumulative_cgpa !== null && t.cumulative_cgpa !== undefined && (
                        <circle
                          cx={x}
                          cy={getY(t.cumulative_cgpa)}
                          r="3.5"
                          fill="var(--semantic-success, #10b981)"
                        >
                          <title>
                            {`${t.semester_name} CGPA: ${t.cumulative_cgpa.toFixed(2)}${t.cgpa_is_approximate ? ' (approximate)' : ''}`}
                          </title>
                        </circle>
                      )}
                      <text
                        x={x}
                        y={svgH - 4}
                        textAnchor="middle"
                        fill="var(--text-secondary)"
                        fontSize="10"
                      >
                        {t.semester_name.length > 12 ? `${t.semester_name.slice(0, 11)}…` : t.semester_name}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* 2. SVG Subject Attendance & Internal Performance Bar Comparison */}
        <div className="app-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-txt-primary">Subject Attendance vs. Internal Marks</h3>
            <div className="flex items-center space-x-3 text-[11px] text-txt-secondary">
              <span className="inline-flex items-center space-x-1">
                <span className="w-2 h-2 rounded-sm bg-accent inline-block" />
                <span>Attendance %</span>
              </span>
              <span className="inline-flex items-center space-x-1">
                <span className="w-2 h-2 rounded-sm bg-emerald-500 inline-block" />
                <span>Internal %</span>
              </span>
            </div>
          </div>

          {subjRows.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No subjects match current filter"
              description="Add courses or adjust the semester/subject filter to compare performance."
            />
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {subjRows.map((sub) => {
                const intPct = sub.internal_percentage ?? sub.official_internal_percentage;
                return (
                  <div key={`${sub.semester_id}-${sub.subject_id}`} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-txt-primary truncate">
                        <span className="font-mono text-txt-secondary mr-1.5">{sub.subject_code}</span>
                        {sub.subject_name}
                      </span>
                      <span className="font-mono text-[11px] text-txt-muted shrink-0 ml-2">
                        Att: {sub.attendance_percentage !== null && sub.attendance_percentage !== undefined ? `${sub.attendance_percentage}%` : '—'}
                        {' · '}
                        Int: {intPct !== null && intPct !== undefined ? `${intPct}%` : '—'}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="w-full h-2 rounded bg-surface-elevated overflow-hidden">
                        <div
                          className={`h-full ${sub.attendance_is_warning ? 'bg-semantic-danger' : 'bg-accent'}`}
                          style={{ width: `${Math.min(100, sub.attendance_percentage ?? 0)}%` }}
                          title={
                            sub.attendance_percentage !== null && sub.attendance_percentage !== undefined
                              ? `Attendance: ${sub.attendance_percentage}%`
                              : 'No attendance logged'
                          }
                        />
                      </div>
                      <div className="w-full h-1.5 rounded bg-surface-elevated overflow-hidden">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${Math.min(100, intPct ?? 0)}%` }}
                          title={
                            intPct !== null && intPct !== undefined
                              ? `Internal marks: ${intPct}%`
                              : 'No graded internal marks'
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Semester-to-Semester Comparison Table */}
      <div className="app-panel rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-medium text-txt-primary">Semester-by-Semester Comparison</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[11px] text-txt-muted border-b border-border-subtle">
              <tr>
                <th className="py-2 px-3">Semester</th>
                <th className="py-2 px-3">GPA</th>
                <th className="py-2 px-3">CGPA</th>
                <th className="py-2 px-3">Credits</th>
                <th className="py-2 px-3">Attendance</th>
                <th className="py-2 px-3">Internals Avg</th>
                <th className="py-2 px-3">Assignments</th>
                <th className="py-2 px-3">Repeats / Fails</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {trends.map((row) => (
                <tr key={row.semester_id} className="hover:bg-surface-elevated/40">
                  <td className="py-2.5 px-3 font-medium text-txt-primary">
                    {row.semester_name}
                    <span className="ml-1.5 text-[10px] font-mono text-txt-muted capitalize">
                      ({row.status})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    {row.display_gpa !== null && row.display_gpa !== undefined ? (
                      <span>
                        {row.display_gpa.toFixed(2)}{' '}
                        <span className="text-[10px] text-txt-muted">({row.gpa_source_label})</span>
                      </span>
                    ) : (
                      <span className="text-txt-muted">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    {row.cumulative_cgpa !== null && row.cumulative_cgpa !== undefined ? (
                      <span>
                        {row.cumulative_cgpa.toFixed(2)}
                        {row.cgpa_is_approximate ? ' ~' : ''}
                      </span>
                    ) : (
                      <span className="text-txt-muted">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{row.earned_credits}</td>
                  <td className="py-2.5 px-3 font-mono">
                    {row.attendance_percentage !== null && row.attendance_percentage !== undefined
                      ? `${row.attendance_percentage}%`
                      : '—'}
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    {row.internal_average_percentage !== null && row.internal_average_percentage !== undefined ? (
                      <span>
                        {row.internal_average_percentage}%
                        {row.subjects_count !== undefined && row.internal_subjects_with_marks !== undefined && (
                          <span className="ml-1 text-[10px] text-txt-muted">
                            ({row.internal_subjects_with_marks}/{row.subjects_count} subj)
                          </span>
                        )}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    {row.total_assignments > 0
                      ? `${row.completed_assignments}/${row.total_assignments} (${row.assignment_completion_percentage}%)`
                      : '—'}
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    {row.unresolved_arrears_count > 0 ? (
                      <span className="text-semantic-danger">{row.unresolved_arrears_count} unresolved</span>
                    ) : row.repeated_attempts_count > 0 ? (
                      <span className="text-txt-secondary">{row.repeated_attempts_count} cleared</span>
                    ) : (
                      <span className="text-txt-muted">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
