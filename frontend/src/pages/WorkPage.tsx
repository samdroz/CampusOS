import React, { useMemo, useState, useEffect, useRef } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Pencil, Pin, Plus, Search, Trash2 } from 'lucide-react';
import { Assignment, Exam, ExamTopicItem, Note, Priority, Semester, Subject, UnifiedCalendarItem } from '../types';
import { CalendarSection } from '../components/CalendarSection';
import {
  Button,
  Card,
  Chip,
  DatePicker,
  Drawer,
  EmptyNotice,
  HeroCard,
  ListRow,
  MeterBar,
  MilestoneList,
  NoticeCard,
  SegmentedTabs,
  Stat,
  TimePicker,
} from '../components/ui';
import { ConfirmModal } from '../components/ConfirmModal';
import { addLocalDaysIso } from '../utils/date';

export type WorkTab = 'assignments' | 'exams' | 'notes' | 'calendar';

interface WorkPageProps {
  activeTab: WorkTab;
  onChangeTab: (tab: WorkTab) => void;
  viewedSemester?: Semester | null;
  subjects: Subject[];
  assignments: Assignment[];
  exams: Exam[];
  notes: Note[];
  isReadOnly?: boolean;
  onRefreshData?: () => Promise<void>;
  onOpenSourceRecord?: (item: UnifiedCalendarItem) => void;
  selectedExamId?: number | null;
  onSelectExam?: (id: number | null) => void;
  initialEditExamId?: number | null;
  onClearInitialEditExam?: () => void;
  initialEditAssignId?: number | null;
  onClearInitialEditAssign?: () => void;
  onCreateAssignment: (data: Partial<Assignment>) => Promise<void>;
  onUpdateAssignment: (id: number, data: Partial<Assignment>) => Promise<void>;
  onDeleteAssignment: (id: number) => Promise<void>;
  onToggleAssignmentComplete: (assignment: Assignment) => void;
  onCreateExam: (data: Partial<Exam>) => Promise<void>;
  onUpdateExam: (id: number, data: Partial<Exam>) => Promise<void>;
  onDeleteExam: (id: number) => Promise<void>;
  onCreateNote: (data: Partial<Note>) => Promise<Note | void>;
  onUpdateNote: (id: number, data: Partial<Note>) => Promise<Note | void>;
  onDeleteNote: (id: number) => Promise<void>;
  onNotify: (kind: 'success' | 'error', title: string, msg?: string) => void;
}

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr.slice(0, 10) + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export const WorkPage: React.FC<WorkPageProps> = ({
  activeTab,
  onChangeTab,
  viewedSemester = null,
  subjects,
  assignments,
  exams,
  notes,
  isReadOnly = false,
  onRefreshData,
  onOpenSourceRecord,
  selectedExamId = null,
  onSelectExam,
  initialEditExamId = null,
  onClearInitialEditExam,
  initialEditAssignId = null,
  onClearInitialEditAssign,
  onCreateAssignment,
  onUpdateAssignment,
  onDeleteAssignment,
  onToggleAssignmentComplete,
  onCreateExam,
  onUpdateExam,
  onDeleteExam,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onNotify,
}) => {
  // Assignments filter state
  const [assignStatusFilter, setAssignStatusFilter] = useState<'open' | 'done' | 'all'>('open');
  const [assignSubjectFilter, setAssignSubjectFilter] = useState<number | 'all'>('all');
  const [doneExpanded, setDoneExpanded] = useState(false);

  // Assignment Drawer
  const [assignDrawerOpen, setAssignDrawerOpen] = useState(false);
  const [editingAssign, setEditingAssign] = useState<Assignment | null>(null);
  const [assignForm, setAssignForm] = useState({
    title: '',
    subject_id: subjects[0]?.id || 0,
    due_date: addLocalDaysIso(3),
    priority: 'medium' as Priority,
    description: '',
  });
  const [savingAssign, setSavingAssign] = useState(false);

  // Exam Drawer & Topic input
  const [examDrawerOpen, setExamDrawerOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [examError, setExamError] = useState<string | null>(null);
  const [examForm, setExamForm] = useState({
    title: '',
    subject_id: subjects[0]?.id || 0,
    exam_date: addLocalDaysIso(7),
    start_time: '09:30',
    end_time: '',
    location: '',
    weight: '',
    notes: '',
  });
  const [savingExam, setSavingExam] = useState(false);
  const [newTopicText, setNewTopicText] = useState('');

  // Notes filter & Drawer editor with autosave
  const [noteSearch, setNoteSearch] = useState('');
  const [noteSubjectFilter, setNoteSubjectFilter] = useState<number | 'all'>('all');
  const [noteColorFilter, setNoteColorFilter] = useState<'all' | 'yellow' | 'blue' | 'green'>('all');
  const [noteDrawerOpen, setNoteDrawerOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [noteForm, setNoteForm] = useState<{
    title: string;
    content: string;
    subject_id: number | '';
    tags: string;
    color: 'yellow' | 'blue' | 'green';
    is_pinned: boolean;
  }>({
    title: '',
    content: '',
    subject_id: '',
    tags: '',
    color: 'yellow',
    is_pinned: false,
  });
  const [noteSaveState, setNoteSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const autosaveTimerRef = useRef<number | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState<{
    kind: 'assignment' | 'exam' | 'note';
    id: number;
    label: string;
  } | null>(null);

  // Debounced autosave for existing notes
  useEffect(() => {
    if (!noteDrawerOpen || !editingNote || isReadOnly) return;
    if (!noteForm.title.trim()) return;
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(async () => {
      setNoteSaveState('saving');
      try {
        await onUpdateNote(editingNote.id, {
          title: noteForm.title.trim(),
          content: noteForm.content || ' ',
          subject_id: noteForm.subject_id === '' ? 0 : Number(noteForm.subject_id),
          tags: noteForm.tags || null,
          color: noteForm.color,
          is_pinned: noteForm.is_pinned,
        });
        setNoteSaveState('saved');
      } catch {
        setNoteSaveState('idle');
      }
    }, 650);
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [noteForm, noteDrawerOpen, editingNote, isReadOnly, onUpdateNote]);

  // Filtered Assignments & Grouping
  const filteredAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (assignSubjectFilter !== 'all' && a.subject_id !== assignSubjectFilter) return false;
      if (assignStatusFilter === 'open' && a.status === 'completed') return false;
      if (assignStatusFilter === 'done' && a.status !== 'completed') return false;
      return true;
    });
  }, [assignments, assignSubjectFilter, assignStatusFilter]);

  const groupedAssignments = useMemo(() => {
    const overdue: Assignment[] = [];
    const thisWeek: Assignment[] = [];
    const later: Assignment[] = [];
    const done: Assignment[] = [];

    for (const a of filteredAssignments) {
      if (a.status === 'completed') {
        done.push(a);
        continue;
      }
      const d = daysUntil(a.due_date);
      if (a.is_overdue || d < 0) overdue.push(a);
      else if (d <= 7) thisWeek.push(a);
      else later.push(a);
    }
    return { overdue, thisWeek, later, done };
  }, [filteredAssignments]);

  const openAssignmentsCount = assignments.filter((a) => a.status !== 'completed').length;
  const dueThisWeekCount = assignments.filter(
    (a) => a.status !== 'completed' && !a.is_overdue && daysUntil(a.due_date) <= 7
  ).length;
  const overdueCount = assignments.filter((a) => a.status !== 'completed' && a.is_overdue).length;

  // Exams grouping
  const upcomingExams = useMemo(
    () => exams.filter((e) => !e.is_past).sort((a, b) => a.exam_date.localeCompare(b.exam_date)),
    [exams]
  );
  const pastExams = useMemo(
    () => exams.filter((e) => e.is_past).sort((a, b) => b.exam_date.localeCompare(a.exam_date)),
    [exams]
  );
  const nextExam = upcomingExams[0] || null;
  const detailExam = selectedExamId ? exams.find((e) => e.id === selectedExamId) || null : null;

  // Filtered Notes (pinned first)
  const filteredNotes = useMemo(() => {
    return [...notes]
      .filter((n) => {
        if (noteSubjectFilter !== 'all' && n.subject_id !== noteSubjectFilter) return false;
        if (noteColorFilter !== 'all' && (n.color || 'yellow') !== noteColorFilter) return false;
        if (noteSearch.trim()) {
          const q = noteSearch.toLowerCase();
          if (
            !n.title.toLowerCase().includes(q) &&
            !n.content.toLowerCase().includes(q) &&
            !(n.tags || '').toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned));
  }, [notes, noteSubjectFilter, noteColorFilter, noteSearch]);

  const openCreateAssign = () => {
    if (isReadOnly) return;
    setEditingAssign(null);
    setAssignForm({
      title: '',
      subject_id: subjects[0]?.id || 0,
      due_date: addLocalDaysIso(3),
      priority: 'medium',
      description: '',
    });
    setAssignDrawerOpen(true);
  };

  const openEditAssign = (a: Assignment) => {
    if (isReadOnly) return;
    setEditingAssign(a);
    setAssignForm({
      title: a.title,
      subject_id: a.subject_id,
      due_date: a.due_date.slice(0, 10),
      priority: a.priority,
      description: a.description || '',
    });
    setAssignDrawerOpen(true);
  };

  const openCreateExam = () => {
    if (isReadOnly) return;
    setEditingExam(null);
    setExamError(null);
    setExamForm({
      title: '',
      subject_id: subjects[0]?.id || 0,
      exam_date: addLocalDaysIso(7),
      start_time: '09:30',
      end_time: '',
      location: '',
      weight: '',
      notes: '',
    });
    setExamDrawerOpen(true);
  };

  const openEditExam = (ex: Exam) => {
    if (isReadOnly) return;
    setEditingExam(ex);
    setExamError(null);
    setExamForm({
      title: ex.title,
      subject_id: ex.subject_id,
      exam_date: ex.exam_date.slice(0, 10),
      start_time: ex.start_time || '09:30',
      end_time: ex.end_time || '',
      location: ex.location || '',
      weight: ex.weight !== null && ex.weight !== undefined ? String(ex.weight) : '',
      notes: ex.notes || '',
    });
    setExamDrawerOpen(true);
  };

  useEffect(() => {
    if (!initialEditExamId) return;
    const found = exams.find((ex) => ex.id === initialEditExamId);
    if (found) {
      openEditExam(found);
      onClearInitialEditExam?.();
    }
  }, [initialEditExamId, exams]);

  useEffect(() => {
    if (!initialEditAssignId) return;
    const found = assignments.find((a) => a.id === initialEditAssignId);
    if (found) {
      openEditAssign(found);
      onClearInitialEditAssign?.();
    }
  }, [initialEditAssignId, assignments]);

  const openCreateNote = () => {
    if (isReadOnly) return;
    setEditingNote(null);
    setNoteSaveState('idle');
    setNoteForm({
      title: '',
      content: '',
      subject_id: '',
      tags: '',
      color: 'yellow',
      is_pinned: false,
    });
    setNoteDrawerOpen(true);
  };

  const openEditNote = (n: Note) => {
    setEditingNote(n);
    setNoteSaveState('saved');
    setNoteForm({
      title: n.title,
      content: n.content,
      subject_id: n.subject_id ?? '',
      tags: n.tags || '',
      color: n.color || 'yellow',
      is_pinned: n.is_pinned,
    });
    setNoteDrawerOpen(true);
  };

  const handleToggleExamTopic = async (exam: Exam, idx: number) => {
    if (isReadOnly) return;
    const topics: ExamTopicItem[] = [...(exam.topics || [])];
    topics[idx] = { ...topics[idx], done: !topics[idx].done };
    await onUpdateExam(exam.id, { topics });
  };

  const handleAddExamTopic = async (exam: Exam, e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicText.trim() || isReadOnly) return;
    const topics: ExamTopicItem[] = [...(exam.topics || []), { text: newTopicText.trim(), done: false }];
    await onUpdateExam(exam.id, { topics });
    setNewTopicText('');
  };

  return (
    <div className="space-y-6">
      {detailExam ? (() => {
        const topics = detailExam.topics || [];
        const doneTopics = topics.filter((t) => t.done).length;
        const linkedNotes = notes.filter((n) => n.subject_id === detailExam.subject_id);
        const linkedAssignments = assignments.filter((a) => a.subject_id === detailExam.subject_id);

        return (
          <>
            <div className="flex items-center justify-between gap-3">
              <Button variant="secondary" size="compact" onClick={() => onSelectExam?.(null)}>
                <ArrowLeft className="w-4 h-4" />
            <span>Back to exams</span>
          </Button>
          {!isReadOnly && (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="compact"
                onClick={() => openEditExam(detailExam)}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit exam</span>
              </Button>
              <Button
                variant="danger"
                size="compact"
                onClick={() =>
                  setDeleteConfirm({ kind: 'exam', id: detailExam.id, label: detailExam.title })
                }
              >
                Delete exam
              </Button>
            </div>
          )}
        </div>

        <HeroCard
          eyebrow={`${detailExam.subject_code || ''} · ${detailExam.exam_date} at ${detailExam.start_time}${
            detailExam.end_time ? ` – ${detailExam.end_time}` : ''
          }`}
          headline={detailExam.title}
          supporting={
            [
              detailExam.location ? `Venue: ${detailExam.location}` : 'Venue not set',
              detailExam.weight !== null && detailExam.weight !== undefined
                ? `Weight: ${detailExam.weight}%`
                : null,
              detailExam.notes || null,
            ]
              .filter(Boolean)
              .join(' · ')
          }
          rightContent={
            <Stat
              value={detailExam.days_remaining <= 0 ? 'Today' : `${detailExam.days_remaining}d`}
              label={detailExam.days_remaining > 14 ? 'Plenty of time to plan.' : 'Days remaining'}
            />
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <Card
            title="Syllabus topics"
            headerRight={
              topics.length > 0 ? (
                <span className="text-[13px] font-medium text-[var(--ink-2)] tabular-nums">
                  {doneTopics} of {topics.length} revised
                </span>
              ) : null
            }
          >
            {topics.length > 0 && (
              <div className="mb-4">
                <MeterBar
                  value={Math.round((doneTopics / topics.length) * 100)}
                  target={100}
                  status={doneTopics === topics.length ? 'good' : 'warn'}
                />
              </div>
            )}

            {topics.length === 0 ? (
              <EmptyNotice message="Add syllabus units to track your revision progress." />
            ) : (
              <MilestoneList
                items={topics.map((t, idx) => ({
                  id: `${detailExam.id}-t-${idx}`,
                  title: t.text,
                  status: t.done ? 'done' : 'upcoming',
                  dateLabel: t.done ? 'Revised' : 'Pending',
                  onToggle: !isReadOnly ? () => handleToggleExamTopic(detailExam, idx) : undefined,
                }))}
              />
            )}

            {!isReadOnly && (
              <form
                onSubmit={(e) => handleAddExamTopic(detailExam, e)}
                className="mt-4 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={newTopicText}
                  onChange={(e) => setNewTopicText(e.target.value)}
                  placeholder="Add syllabus topic..."
                  className="flex-1 px-3.5 text-[14px] app-input"
                />
                <Button type="submit" size="compact">
                  Add
                </Button>
              </form>
            )}
          </Card>

          <div className="space-y-5">
            <Card title="Linked assignments">
              {linkedAssignments.length === 0 ? (
                <EmptyNotice message="No assignments for this subject." />
              ) : (
                <div className="space-y-2">
                  {linkedAssignments.slice(0, 4).map((a) => (
                    <ListRow
                      key={a.id}
                      checked={a.status === 'completed'}
                      title={a.title}
                      rightText={a.due_date.slice(0, 10)}
                    />
                  ))}
                </div>
              )}
            </Card>
            <Card title="Linked notes">
              {linkedNotes.length === 0 ? (
                <EmptyNotice message="No notes for this subject." />
              ) : (
                <div className="space-y-2">
                  {linkedNotes.slice(0, 3).map((n) => (
                    <ListRow
                      key={n.id}
                      title={n.title}
                      rightText={n.is_pinned ? 'Pinned' : undefined}
                      rightVariant="saffron"
                    />
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
          </>
        );
      })() : (
        <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          tabs={[
            { id: 'assignments', label: 'Assignments' },
            { id: 'exams', label: 'Exams' },
            { id: 'notes', label: 'Notes' },
            { id: 'calendar', label: 'Calendar' },
          ]}
          activeId={activeTab}
          onChange={onChangeTab}
          ariaLabel="Work tabs"
        />

        {!isReadOnly && activeTab !== 'calendar' && (
          <Button
            variant="primary"
            size="compact"
            onClick={() => {
              if (activeTab === 'assignments') openCreateAssign();
              else if (activeTab === 'exams') openCreateExam();
              else openCreateNote();
            }}
          >
            <Plus className="w-4 h-4" />
            <span>
              {activeTab === 'assignments'
                ? 'Assignment'
                : activeTab === 'exams'
                ? 'Schedule exam'
                : 'Note'}
            </span>
          </Button>
        )}
      </div>

      {activeTab === 'calendar' && (
        <div className="campus-tab-enter">
          <CalendarSection
            viewedSemester={viewedSemester}
            isReadOnly={isReadOnly}
            onRefreshData={onRefreshData || (async () => {})}
            onOpenSourceRecord={onOpenSourceRecord}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 1: ASSIGNMENTS */}
      {activeTab === 'assignments' && (
        <div className="space-y-5">
          <HeroCard
            headline={
              openAssignmentsCount === 0
                ? 'Nothing due. Enjoy the quiet.'
                : `${dueThisWeekCount} due this week, ${overdueCount} overdue`
            }
            supporting={`${openAssignmentsCount} open ${
              openAssignmentsCount === 1 ? 'assignment' : 'assignments'
            } across ${subjects.length} subjects`}
            rightContent={
              <SegmentedTabs
                tabs={[
                  { id: 'open', label: 'Open' },
                  { id: 'done', label: 'Done' },
                  { id: 'all', label: 'All' },
                ]}
                activeId={assignStatusFilter}
                onChange={setAssignStatusFilter}
                ariaLabel="Assignment status filter"
              />
            }
          >
            {subjects.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAssignSubjectFilter('all')}
                  className={`px-3 py-1 rounded-full text-[13px] font-medium transition-colors ${
                    assignSubjectFilter === 'all'
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                      : 'bg-[var(--surface-soft)] text-[var(--ink-2)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  All subjects
                </button>
                {subjects.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setAssignSubjectFilter(s.id)}
                    className={`px-3 py-1 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                      assignSubjectFilter === s.id
                        ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                        : 'bg-[var(--surface-soft)] text-[var(--ink-2)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: s.color }}
                      aria-hidden="true"
                    />
                    <span>{s.short_name || s.code}</span>
                  </button>
                ))}
              </div>
            )}
          </HeroCard>

          {filteredAssignments.length === 0 ? (
            <Card>
              <EmptyNotice
                message="Nothing due. Enjoy the quiet."
                actionLabel={!isReadOnly ? 'Add assignment' : undefined}
                onAction={openCreateAssign}
              />
            </Card>
          ) : (
            <div className="space-y-5">
              {groupedAssignments.overdue.length > 0 && (
                <Card title="Overdue">
                  <div className="space-y-2">
                    {groupedAssignments.overdue.map((a) => (
                      <ListRow
                        key={a.id}
                        checked={false}
                        onToggle={!isReadOnly ? () => onToggleAssignmentComplete(a) : undefined}
                        title={a.title}
                        subjectLabel={a.subject_code}
                        subjectColor={a.subject_color}
                        rightText={`Due ${a.due_date.slice(0, 10)}`}
                        rightVariant="risk"
                        onClick={() => openEditAssign(a)}
                      />
                    ))}
                  </div>
                </Card>
              )}

              {groupedAssignments.thisWeek.length > 0 && (
                <Card title="This week">
                  <div className="space-y-2">
                    {groupedAssignments.thisWeek.map((a) => {
                      const d = daysUntil(a.due_date);
                      return (
                        <ListRow
                          key={a.id}
                          checked={false}
                          onToggle={!isReadOnly ? () => onToggleAssignmentComplete(a) : undefined}
                          title={a.title}
                          subjectLabel={a.subject_code}
                          subjectColor={a.subject_color}
                          rightText={d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `${d}d left`}
                          rightVariant={d <= 2 ? 'saffron' : 'neutral'}
                          onClick={() => openEditAssign(a)}
                        />
                      );
                    })}
                  </div>
                </Card>
              )}

              {groupedAssignments.later.length > 0 && (
                <Card title="Later">
                  <div className="space-y-2">
                    {groupedAssignments.later.map((a) => (
                      <ListRow
                        key={a.id}
                        checked={false}
                        onToggle={!isReadOnly ? () => onToggleAssignmentComplete(a) : undefined}
                        title={a.title}
                        subjectLabel={a.subject_code}
                        subjectColor={a.subject_color}
                        rightText={a.due_date.slice(0, 10)}
                        rightVariant="neutral"
                        onClick={() => openEditAssign(a)}
                      />
                    ))}
                  </div>
                </Card>
              )}

              {groupedAssignments.done.length > 0 && (
                <Card
                  title={`Done (${groupedAssignments.done.length})`}
                  headerRight={
                    <button
                      type="button"
                      onClick={() => setDoneExpanded((v) => !v)}
                      className="text-[13px] font-semibold text-[var(--primary)] inline-flex items-center gap-1"
                    >
                      {doneExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      <span>{doneExpanded ? 'Hide' : 'Show'}</span>
                    </button>
                  }
                >
                  {(doneExpanded || assignStatusFilter === 'done') && (
                    <div className="space-y-2">
                      {groupedAssignments.done.map((a) => (
                        <ListRow
                          key={a.id}
                          checked
                          onToggle={!isReadOnly ? () => onToggleAssignmentComplete(a) : undefined}
                          title={a.title}
                          subjectLabel={a.subject_code}
                          subjectColor={a.subject_color}
                          rightText="Done"
                          rightVariant="good"
                          onClick={() => openEditAssign(a)}
                        />
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: EXAMS */}
      {activeTab === 'exams' && (
        <div className="space-y-6">
          {!nextExam ? (
            <Card>
              <EmptyNotice
                message="No exams scheduled."
                actionLabel={!isReadOnly ? 'Schedule exam' : undefined}
                onAction={openCreateExam}
              />
            </Card>
          ) : (
            <>
              <HeroCard
                eyebrow={`Next exam · ${nextExam.subject_code || ''}`}
                headline={nextExam.title}
                supporting={`${nextExam.exam_date} at ${nextExam.start_time}${
                  nextExam.location ? ` · ${nextExam.location}` : ''
                }`}
                rightContent={
                  <div className="text-left md:text-right">
                    <div className="font-display text-[44px] font-bold leading-none tabular-nums text-[var(--ink)]">
                      {nextExam.days_remaining === 0 ? 'Today' : `${nextExam.days_remaining}d`}
                    </div>
                    <p className="text-[13px] text-[var(--ink-2)] mt-1">
                      {nextExam.days_remaining > 14
                        ? `${nextExam.days_remaining} days to go. Plenty of time to plan.`
                        : 'Open exam to manage revision checklist.'}
                    </p>
                  </div>
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {nextExam.topics && nextExam.topics.length > 0 ? (
                    <span className="text-[14px] text-[var(--ink-2)]">
                      {nextExam.topics.filter((t) => t.done).length} of {nextExam.topics.length} units revised
                    </span>
                  ) : (
                    <span className="text-[14px] text-[var(--ink-2)]">
                      Track syllabus topics and linked notes inside exam details.
                    </span>
                  )}
                  <div className="flex items-center gap-2">
                    {!isReadOnly && (
                      <Button variant="secondary" size="compact" onClick={() => openEditExam(nextExam)}>
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit exam</span>
                      </Button>
                    )}
                    <Button variant="secondary" size="compact" onClick={() => onSelectExam?.(nextExam.id)}>
                      Open prep checklist
                    </Button>
                  </div>
                </div>
              </HeroCard>

              {upcomingExams.length > 1 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {upcomingExams.slice(1).map((ex) => (
                    <div
                      key={ex.id}
                      className="text-left bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] rounded-[22px] p-5 transition-colors space-y-2 flex flex-col justify-between"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectExam?.(ex.id)}
                        className="text-left space-y-2 w-full"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Chip variant="neutral" dotColor={ex.subject_color}>
                            {ex.subject_code}
                          </Chip>
                          <Chip variant={ex.is_imminent ? 'saffron' : 'neutral'}>
                            {ex.days_remaining}d left
                          </Chip>
                        </div>
                        <h3 className="font-semibold text-[15px] text-[var(--ink)]">{ex.title}</h3>
                        <p className="text-[13px] text-[var(--muted)]">
                          {ex.exam_date} · {ex.start_time}
                          {ex.location ? ` · ${ex.location}` : ''}
                        </p>
                      </button>
                      {!isReadOnly && (
                        <div className="pt-2 flex justify-end border-t border-[var(--border)]">
                          <button
                            type="button"
                            onClick={() => openEditExam(ex)}
                            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--primary)] hover:underline"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {pastExams.length > 0 && (
            <Card title="Past examinations">
              <div className="space-y-2">
                {pastExams.map((ex) => (
                  <ListRow
                    key={ex.id}
                    title={ex.title}
                    subjectLabel={ex.subject_code}
                    subjectColor={ex.subject_color}
                    rightText={ex.exam_date}
                    onClick={() => onSelectExam?.(ex.id)}
                  />
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: NOTES */}
      {activeTab === 'notes' && (
        <div className="space-y-5">
          <Card>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={noteSearch}
                  onChange={(e) => setNoteSearch(e.target.value)}
                  placeholder="Search notes..."
                  aria-label="Search notes"
                  className="w-full pl-10 pr-4 text-[14px] app-input"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'yellow', 'blue', 'green'] as const).map((clr) => (
                  <button
                    key={clr}
                    type="button"
                    onClick={() => setNoteColorFilter(clr)}
                    className={`px-3 py-1.5 rounded-full text-[13px] font-medium capitalize transition-colors ${
                      noteColorFilter === clr
                        ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                        : 'bg-[var(--surface-soft)] text-[var(--ink-2)]'
                    }`}
                  >
                    {clr}
                  </button>
                ))}
                <select
                  aria-label="Filter notes by subject"
                  value={noteSubjectFilter}
                  onChange={(e) =>
                    setNoteSubjectFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  className="px-3.5 text-[13px] app-input"
                >
                  <option value="all">All subjects</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.short_name || s.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </Card>

          {filteredNotes.length === 0 ? (
            <Card>
              <EmptyNotice
                message="Pin your first note."
                actionLabel={!isReadOnly ? 'Add note' : undefined}
                onAction={openCreateNote}
              />
            </Card>
          ) : (
            <div className="columns-1 md:columns-2 lg:columns-3 gap-5 space-y-5">
              {filteredNotes.map((n) => (
                <div key={n.id} className="break-inside-avoid">
                  <NoticeCard
                    title={n.title}
                    body={n.content}
                    source={n.subject_code || 'General'}
                    color={n.color || 'yellow'}
                    pinned={n.is_pinned}
                    onClick={() => openEditNote(n)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Assignment Drawer */}
      <Drawer
        isOpen={assignDrawerOpen}
        onClose={() => setAssignDrawerOpen(false)}
        title={editingAssign ? 'Edit assignment' : 'Add assignment'}
        footer={
          <div className="w-full flex items-center justify-between">
            {editingAssign ? (
              <Button
                variant="danger"
                size="compact"
                onClick={() => {
                  setAssignDrawerOpen(false);
                  setDeleteConfirm({
                    kind: 'assignment',
                    id: editingAssign.id,
                    label: editingAssign.title,
                  });
                }}
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="compact" onClick={() => setAssignDrawerOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="assign-form" size="compact" disabled={savingAssign}>
                {savingAssign ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </div>
        }
      >
        <form
          id="assign-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingAssign(true);
            try {
              if (editingAssign) {
                await onUpdateAssignment(editingAssign.id, assignForm);
              } else {
                await onCreateAssignment(assignForm);
              }
              setAssignDrawerOpen(false);
            } catch (err: any) {
              onNotify('error', 'Failed to save assignment', err?.message);
            } finally {
              setSavingAssign(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Title
            </label>
            <input
              type="text"
              required
              value={assignForm.title}
              onChange={(e) => setAssignForm({ ...assignForm, title: e.target.value })}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Subject
            </label>
            <select
              required
              value={assignForm.subject_id}
              onChange={(e) => setAssignForm({ ...assignForm, subject_id: Number(e.target.value) })}
              className="w-full px-3.5 text-[14px] app-input"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Due date
              </label>
              <DatePicker
                value={assignForm.due_date}
                onChange={(iso) => setAssignForm({ ...assignForm, due_date: iso })}
                ariaLabel="Due date"
                required
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Priority
              </label>
              <select
                value={assignForm.priority}
                onChange={(e) => setAssignForm({ ...assignForm, priority: e.target.value as Priority })}
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Notes
            </label>
            <textarea
              rows={3}
              value={assignForm.description}
              onChange={(e) => setAssignForm({ ...assignForm, description: e.target.value })}
              className="w-full p-3.5 text-[14px] app-input"
            />
          </div>
        </form>
      </Drawer>

      {/* Exam Drawer */}
      <Drawer
        isOpen={examDrawerOpen}
        onClose={() => setExamDrawerOpen(false)}
        title={editingExam ? 'Edit exam' : 'Schedule exam'}
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            {editingExam && !isReadOnly ? (
              <Button
                variant="danger"
                size="compact"
                onClick={() => {
                  setExamDrawerOpen(false);
                  setDeleteConfirm({ kind: 'exam', id: editingExam.id, label: editingExam.title });
                }}
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="compact" onClick={() => setExamDrawerOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="exam-form" size="compact" disabled={savingExam}>
                {savingExam ? 'Saving...' : editingExam ? 'Save changes' : 'Save exam'}
              </Button>
            </div>
          </div>
        }
      >
        <form
          id="exam-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setExamError(null);
            if (!examForm.exam_date) {
              setExamError('Please enter a valid examination date.');
              return;
            }
            if (!examForm.start_time) {
              setExamError('Please enter a valid start time.');
              return;
            }
            if (examForm.end_time && examForm.end_time < examForm.start_time) {
              setExamError('End time cannot be earlier than start time.');
              return;
            }
            const payload: Partial<Exam> = {
              title: examForm.title.trim(),
              subject_id: examForm.subject_id,
              exam_date: examForm.exam_date,
              start_time: examForm.start_time,
              end_time: examForm.end_time || null,
              location: examForm.location.trim() || null,
              weight: examForm.weight !== '' ? parseFloat(examForm.weight) : null,
              notes: examForm.notes.trim() || null,
            };
            setSavingExam(true);
            try {
              if (editingExam) {
                await onUpdateExam(editingExam.id, payload);
              } else {
                await onCreateExam(payload);
              }
              setExamDrawerOpen(false);
            } catch (err: any) {
              setExamError(err?.message || 'Failed to save examination.');
            } finally {
              setSavingExam(false);
            }
          }}
          className="space-y-4"
        >
          {examError && (
            <div
              role="alert"
              className="p-3 rounded-[14px] bg-[var(--risk-bg)] text-[var(--risk)] text-[13px] font-medium"
            >
              {examError}
            </div>
          )}
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Exam title
            </label>
            <input
              type="text"
              required
              value={examForm.title}
              onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
              placeholder="e.g. Internal Assessment 1"
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Subject
            </label>
            <select
              required
              value={examForm.subject_id}
              onChange={(e) => setExamForm({ ...examForm, subject_id: Number(e.target.value) })}
              className="w-full px-3.5 text-[14px] app-input"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Date
            </label>
            <DatePicker
              value={examForm.exam_date}
              onChange={(iso) => setExamForm({ ...examForm, exam_date: iso })}
              ariaLabel="Exam date"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Start time
              </label>
              <TimePicker
                value={examForm.start_time}
                onChange={(hhmm) => setExamForm({ ...examForm, start_time: hhmm })}
                ariaLabel="Exam start time"
                required
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                End time (optional)
              </label>
              <TimePicker
                value={examForm.end_time}
                onChange={(hhmm) => setExamForm({ ...examForm, end_time: hhmm })}
                ariaLabel="Exam end time"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Room / Hall (Venue)
              </label>
              <input
                type="text"
                value={examForm.location}
                onChange={(e) => setExamForm({ ...examForm, location: e.target.value })}
                placeholder="e.g. Hall A"
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Weight % (optional)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={examForm.weight}
                onChange={(e) => setExamForm({ ...examForm, weight: e.target.value })}
                placeholder="e.g. 40"
                className="w-full px-3.5 text-[14px] app-input"
              />
            </div>
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Description / Notes (optional)
            </label>
            <textarea
              rows={2}
              value={examForm.notes}
              onChange={(e) => setExamForm({ ...examForm, notes: e.target.value })}
              placeholder="Exam format, calculator rules, or instructions..."
              className="w-full p-3 text-[14px] app-input resize-none"
            />
          </div>
        </form>
      </Drawer>

      {/* Note Drawer Editor (with Autosave) */}
      <Drawer
        isOpen={noteDrawerOpen}
        onClose={() => setNoteDrawerOpen(false)}
        title={editingNote ? 'Edit note' : 'Add note'}
        subtitle={
          editingNote
            ? noteSaveState === 'saving'
              ? 'Saving...'
              : noteSaveState === 'saved'
              ? 'Saved'
              : undefined
            : undefined
        }
        footer={
          <div className="w-full flex items-center justify-between">
            {editingNote && !isReadOnly ? (
              <Button
                variant="danger"
                size="compact"
                onClick={() => {
                  setNoteDrawerOpen(false);
                  setDeleteConfirm({ kind: 'note', id: editingNote.id, label: editingNote.title });
                }}
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="compact" onClick={() => setNoteDrawerOpen(false)}>
                {editingNote ? 'Close' : 'Cancel'}
              </Button>
              {!editingNote && !isReadOnly && (
                <Button type="submit" form="note-form" size="compact">
                  Save note
                </Button>
              )}
            </div>
          </div>
        }
      >
        <form
          id="note-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!noteForm.title.trim()) return;
            await onCreateNote({
              title: noteForm.title.trim(),
              content: noteForm.content || ' ',
              subject_id: noteForm.subject_id === '' ? undefined : Number(noteForm.subject_id),
              tags: noteForm.tags || undefined,
              color: noteForm.color,
              is_pinned: noteForm.is_pinned,
            });
            setNoteDrawerOpen(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Title
            </label>
            <input
              type="text"
              required
              disabled={isReadOnly}
              value={noteForm.title}
              onChange={(e) => setNoteForm({ ...noteForm, title: e.target.value })}
              className="w-full px-3.5 text-[14px] app-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Subject
              </label>
              <select
                disabled={isReadOnly}
                value={noteForm.subject_id}
                onChange={(e) =>
                  setNoteForm({
                    ...noteForm,
                    subject_id: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
                className="w-full px-3.5 text-[14px] app-input"
              >
                <option value="">General</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
                Notice colour
              </label>
              <div className="flex items-center gap-2 min-h-[44px]">
                {(['yellow', 'blue', 'green'] as const).map((clr) => (
                  <button
                    key={clr}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => setNoteForm({ ...noteForm, color: clr })}
                    className={`px-3 py-1.5 rounded-full text-[13px] font-medium capitalize border ${
                      noteForm.color === clr
                        ? 'border-[var(--primary)] bg-[var(--primary-bg)] text-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--surface-soft)] text-[var(--ink-2)]'
                    }`}
                  >
                    {clr}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-[14px] text-[var(--ink)] cursor-pointer">
            <input
              type="checkbox"
              disabled={isReadOnly}
              checked={noteForm.is_pinned}
              onChange={(e) => setNoteForm({ ...noteForm, is_pinned: e.target.checked })}
            />
            <Pin className="w-4 h-4 text-[var(--pin)]" />
            <span>Pin to notice board</span>
          </label>

          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5">
              Content
            </label>
            <textarea
              rows={9}
              disabled={isReadOnly}
              value={noteForm.content}
              onChange={(e) => setNoteForm({ ...noteForm, content: e.target.value })}
              placeholder="Write lecture notes, checklists, or key reminders..."
              className="w-full p-3.5 text-[14px] app-input leading-relaxed"
            />
          </div>
        </form>
      </Drawer>

      <ConfirmModal
        isOpen={deleteConfirm !== null}
        title={`Delete ${deleteConfirm?.kind}`}
        message={`Permanently delete "${deleteConfirm?.label}"?`}
        confirmText="Delete"
        isDanger
        onCancel={() => setDeleteConfirm(null)}
        onConfirm={async () => {
          if (!deleteConfirm) return;
          if (deleteConfirm.kind === 'assignment') await onDeleteAssignment(deleteConfirm.id);
          else if (deleteConfirm.kind === 'exam') {
            await onDeleteExam(deleteConfirm.id);
            onSelectExam?.(null);
          } else await onDeleteNote(deleteConfirm.id);
          setDeleteConfirm(null);
        }}
      />
    </div>
  );
};
