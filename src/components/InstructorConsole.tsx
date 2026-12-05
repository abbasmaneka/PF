import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit2,
  FileText,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  addEnrolledStudent,
  createCheckpoint,
  deleteCheckpoint,
  dissolvePairRequest,
  exportClassHtmlReport,
  exportClassJsonBackup,
  reviewPairRequest,
  submitPairRequest,
  updateCheckpoint,
  updateEnrolledStudent,
  updatePairDetails,
} from '../api.ts';
import type {
  AssignmentCheckpoint,
  ClassState,
  PairRequest,
  PairStatus,
  ProjectCategory,
} from '../types.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface InstructorConsoleProps {
  state: ClassState;
  onStateMutated: () => Promise<void>;
  activeSection: 'overview' | 'proposals' | 'assignments' | 'roster';
  onNavigateSection: (section: 'overview' | 'proposals' | 'assignments' | 'roster') => void;
}

const CATEGORIES: ProjectCategory[] = [
  'Console Application',
  'File Management System',
  'Game & Simulation',
  'Data & Algorithms',
  'Utility Tool',
];

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function InstructorConsole({
  state,
  onStateMutated,
  activeSection,
  onNavigateSection,
}: InstructorConsoleProps) {
  const enrolledStudents = useMemo(
    () => state.students.filter((s) => s.enrolled),
    [state.students],
  );

  const studentMap = useMemo(
    () => new Map(state.students.map((s) => [s.id, s])),
    [state.students],
  );

  const pairedStudentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const pair of state.pairs) {
      ids.add(pair.student1Id);
      ids.add(pair.student2Id);
    }
    return ids;
  }, [state.pairs]);

  const unpairedEnrolled = useMemo(
    () => enrolledStudents.filter((s) => !pairedStudentIds.has(s.id)),
    [enrolledStudents, pairedStudentIds],
  );

  const stats = useMemo(() => {
    const pending = state.pairs.filter((p) => p.status === 'pending').length;
    const approved = state.pairs.filter((p) => p.status === 'approved').length;
    const revision = state.pairs.filter((p) => p.status === 'revision_requested').length;
    const pairedEnrolledCount = enrolledStudents.filter((s) =>
      pairedStudentIds.has(s.id),
    ).length;
    return {
      enrolled: enrolledStudents.length,
      pairedStudents: pairedEnrolledCount,
      unpairedStudents: enrolledStudents.length - pairedEnrolledCount,
      totalPairs: state.pairs.length,
      pending,
      approved,
      revision,
    };
  }, [enrolledStudents, pairedStudentIds, state.pairs]);

  // Proposals & Reviews state
  const [statusFilter, setStatusFilter] = useState<'all' | PairStatus>('all');
  const [proposalSearch, setProposalSearch] = useState<string>('');
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [busyPairId, setBusyPairId] = useState<string | null>(null);
  const [confirmDissolveId, setConfirmDissolveId] = useState<string | null>(null);

  // Manual Pair Drawer state
  const [showManualPairForm, setShowManualPairForm] = useState<boolean>(false);
  const [manualS1, setManualS1] = useState<string>('');
  const [manualS2, setManualS2] = useState<string>('');
  const [manualTitle, setManualTitle] = useState<string>('');
  const [manualCategory, setManualCategory] = useState<ProjectCategory>('Console Application');
  const [manualIdea, setManualIdea] = useState<string>('');

  // Assignment Checkpoints state
  const [showNewCheckpoint, setShowNewCheckpoint] = useState<boolean>(false);
  const [chkTitle, setChkTitle] = useState<string>('');
  const [chkDueDate, setChkDueDate] = useState<string>('2027-01-12');
  const [chkMarks, setChkMarks] = useState<number>(15);
  const [chkDesc, setChkDesc] = useState<string>('');
  const [editingCheckpoint, setEditingCheckpoint] = useState<AssignmentCheckpoint | null>(null);
  const [confirmDeleteChkId, setConfirmDeleteChkId] = useState<string | null>(null);

  // Roster Management state
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [rosterFilter, setRosterFilter] = useState<'all' | 'unpaired' | 'paired' | 'dropped'>('all');
  const [newStudentName, setNewStudentName] = useState<string>('');
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editingStudentName, setEditingStudentName] = useState<string>('');

  // Shared banner messages
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [shareUrl, setShareUrl] = useState<string>(() => {
    const origin = window.location.origin;
    return origin.includes('ais-dev-') ? origin.replace('ais-dev-', 'ais-pre-') : origin;
  });
  const [copiedType, setCopiedType] = useState<'link' | 'whatsapp' | null>(null);

  useEffect(() => {
    fetch('/api/share-info')
      .then((r) => r.json())
      .then((data: { shareUrl?: string }) => {
        if (data?.shareUrl) setShareUrl(data.shareUrl);
      })
      .catch(() => undefined);
  }, []);

  async function handleCopy(mode: 'link' | 'whatsapp') {
    const whatsappMessage = [
      `*${state.courseTitle} — Semester Project Group Registration*`,
      '',
      '1. Open the link below',
      '2. Select your name from the enrolled class list',
      '3. Pick your partner (group of 2) and submit your project idea for approval',
      '',
      shareUrl,
    ].join('\n');

    const text = mode === 'whatsapp' ? whatsappMessage : shareUrl;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(mode);
      setTimeout(() => setCopiedType(null), 2500);
    } catch {
      setErrorMsg('Could not copy automatically. Please copy the link manually.');
    }
  }

  async function handleManualRefresh() {
    setErrorMsg('');
    setRefreshing(true);
    try {
      await onStateMutated();
      setSuccessMsg('Latest student submissions synced.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to refresh submissions.');
    } finally {
      setRefreshing(false);
    }
  }

  const filteredPairs = useMemo(() => {
    const q = proposalSearch.trim().toLowerCase();
    return state.pairs.filter((pair) => {
      if (statusFilter !== 'all' && pair.status !== statusFilter) return false;
      if (!q) return true;
      const s1 = studentMap.get(pair.student1Id)?.name.toLowerCase() ?? '';
      const s2 = studentMap.get(pair.student2Id)?.name.toLowerCase() ?? '';
      return (
        pair.projectTitle.toLowerCase().includes(q) ||
        pair.projectIdea.toLowerCase().includes(q) ||
        s1.includes(q) ||
        s2.includes(q)
      );
    });
  }, [state.pairs, statusFilter, proposalSearch, studentMap]);

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return state.students.filter((student) => {
      const isPaired = pairedStudentIds.has(student.id);
      if (rosterFilter === 'unpaired' && (!student.enrolled || isPaired)) return false;
      if (rosterFilter === 'paired' && (!student.enrolled || !isPaired)) return false;
      if (rosterFilter === 'dropped' && student.enrolled) return false;
      if (!q) return true;
      return (
        student.name.toLowerCase().includes(q) || student.id.toLowerCase().includes(q)
      );
    });
  }, [state.students, pairedStudentIds, rosterFilter, rosterSearch]);

  async function handleReview(pair: PairRequest, decision: PairStatus) {
    setErrorMsg('');
    setSuccessMsg('');
    const draft = (feedbackDrafts[pair.id] ?? pair.instructorFeedback).trim();

    if (decision === 'revision_requested' && draft.length < 4) {
      setErrorMsg('Please write brief feedback before requesting revisions.');
      return;
    }

    setBusyPairId(pair.id);
    try {
      await reviewPairRequest(pair.id, {
        status: decision,
        instructorFeedback:
          draft ||
          (decision === 'approved'
            ? 'Project idea approved. Proceed with implementation checkpoints.'
            : ''),
      });
      setSuccessMsg(
        decision === 'approved'
          ? `Approved "${pair.projectTitle}".`
          : `Requested revision for "${pair.projectTitle}".`,
      );
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setBusyPairId(null);
    }
  }

  async function handleDissolvePair(pairId: string) {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyPairId(pairId);
    try {
      await dissolvePairRequest(pairId);
      setConfirmDissolveId(null);
      setSuccessMsg('Pair dissolved. Both students returned to the unpaired roster.');
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to dissolve pair.');
    } finally {
      setBusyPairId(null);
    }
  }

  async function handleCreateManualPair(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await submitPairRequest({
        student1Id: manualS1,
        student2Id: manualS2,
        submittedById: 'instructor',
        projectTitle: manualTitle,
        projectCategory: manualCategory,
        projectIdea: manualIdea,
        autoApprove: true,
      });
      setManualS1('');
      setManualS2('');
      setManualTitle('');
      setManualIdea('');
      setShowManualPairForm(false);
      setSuccessMsg('Instructor-assigned pair created and approved.');
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create manual pair.');
    }
  }

  async function handleCreateCheckpoint(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await createCheckpoint({
        title: chkTitle,
        description: chkDesc,
        dueDate: chkDueDate,
        maxMarks: Number(chkMarks) || 10,
      });
      setChkTitle('');
      setChkDesc('');
      setShowNewCheckpoint(false);
      setSuccessMsg('New project assignment checkpoint added.');
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add assignment.');
    }
  }

  async function handleSaveCheckpointEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCheckpoint) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await updateCheckpoint(editingCheckpoint.id, {
        title: editingCheckpoint.title,
        description: editingCheckpoint.description,
        dueDate: editingCheckpoint.dueDate,
        maxMarks: editingCheckpoint.maxMarks,
      });
      setEditingCheckpoint(null);
      setSuccessMsg('Assignment checkpoint updated.');
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update assignment.');
    }
  }

  async function handleDeleteCheckpoint(id: string) {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await deleteCheckpoint(id);
      setConfirmDeleteChkId(null);
      setSuccessMsg('Assignment checkpoint removed.');
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete assignment.');
    }
  }

  async function handleToggleCheckpointVerify(pair: PairRequest, checkpointId: string) {
    setErrorMsg('');
    const current = pair.checkpointSubmissions[checkpointId];
    const nextVerified = !(current?.instructorVerified ?? false);
    try {
      await updatePairDetails(pair.id, {
        checkpointId,
        completed: nextVerified ? true : current?.completed ?? false,
        instructorVerified: nextVerified,
      });
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify milestone.');
    }
  }

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const added = await addEnrolledStudent(newStudentName);
      setNewStudentName('');
      setSuccessMsg(`Added ${added.name} to the enrolled semester roster.`);
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add student.');
    }
  }

  async function handleSaveStudentName(studentId: string) {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await updateEnrolledStudent(studentId, { name: editingStudentName });
      setEditingStudentId(null);
      setEditingStudentName('');
      setSuccessMsg('Student record updated.');
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update student.');
    }
  }

  async function handleToggleEnrolled(studentId: string, enrolled: boolean) {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await updateEnrolledStudent(studentId, { enrolled });
      setSuccessMsg(enrolled ? 'Student marked as enrolled.' : 'Student marked as dropped.');
      await onStateMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update enrollment.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Shareable WhatsApp Student Link */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Share2 className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
            <span>Student Enrollment Link for WhatsApp Group</span>
          </div>
          <p className="text-xs text-slate-500 truncate font-mono">{shareUrl}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy('link')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{copiedType === 'link' ? 'Link Copied' : 'Copy Link'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy('whatsapp')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {copiedType === 'whatsapp' ? 'WhatsApp Message Copied' : 'Copy WhatsApp Message'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => exportClassHtmlReport(state)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save Report (HTML)</span>
          </button>

          <button
            type="button"
            onClick={() => exportClassJsonBackup(state)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save Backup (JSON)</span>
          </button>
        </div>
      </section>

      {/* 4-Column Tabular KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Enrolled Students</p>
          <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {stats.enrolled}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.unpairedStudents} unpaired · {stats.pairedStudents} paired
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Groups Formed</p>
          <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {stats.totalPairs}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Pairs of 2 ({Math.floor(stats.enrolled / 2)} target pairs)
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Pending Review</p>
          <p className="text-2xl font-semibold text-amber-700 mt-1 tabular-nums">
            {stats.pending}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {stats.revision} awaiting student revision
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Approved Projects</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-1 tabular-nums">
            {stats.approved}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {state.checkpoints.length} semester checkpoints active
          </p>
        </div>
      </section>

      {successMsg && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3 rounded-md"
        >
          {successMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-md"
        >
          {errorMsg}
        </div>
      )}

      {/* Pair Approval & Idea Review Queue */}
      {(activeSection === 'overview' || activeSection === 'proposals') && (
        <section className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pair Requests &amp; Project Idea Reviews
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Review each 2-student pair proposal, provide final feedback, and approve or request
                revisions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleManualRefresh()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowManualPairForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Assign Pair Manually</span>
              </button>
              {activeSection === 'overview' && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('proposals')}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Full Review Queue
                </button>
              )}
            </div>
          </div>

          {showManualPairForm && (
            <form
              onSubmit={handleCreateManualPair}
              className="p-6 bg-slate-50 border-b border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Instructor Manual Pair Assignment
                </h3>
                <button
                  type="button"
                  onClick={() => setShowManualPairForm(false)}
                  className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Student 1 (Unpaired)
                  </label>
                  <select
                    required
                    value={manualS1}
                    onChange={(e) => setManualS1(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">Select student...</option>
                    {unpairedEnrolled.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Student 2 (Unpaired)
                  </label>
                  <select
                    required
                    value={manualS2}
                    onChange={(e) => setManualS2(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">Select partner...</option>
                    {unpairedEnrolled
                      .filter((s) => s.id !== manualS1)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Project Title
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Bank Account Simulator"
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value as ProjectCategory)}
                    className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Project Scope / Idea
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="Brief description of the assigned semester project..."
                  value={manualIdea}
                  onChange={(e) => setManualIdea(e.target.value)}
                  className="w-full p-2.5 text-sm bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                >
                  Create &amp; Approve Pair
                </button>
              </div>
            </form>
          )}

          {/* Filters & Search */}
          <div className="px-6 py-3 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-slate-50/50">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit overflow-x-auto">
              {(
                [
                  { id: 'all', label: `All (${state.pairs.length})` },
                  { id: 'pending', label: `Pending (${stats.pending})` },
                  { id: 'approved', label: `Approved (${stats.approved})` },
                  { id: 'revision_requested', label: `Revision (${stats.revision})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                placeholder="Search student or project title..."
                value={proposalSearch}
                onChange={(e) => setProposalSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Proposals List */}
          <div className="divide-y divide-slate-200">
            {filteredPairs.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-900">
                  {state.pairs.length === 0
                    ? 'No student pairs have been submitted yet'
                    : 'No pairs match the selected filter'}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {state.pairs.length === 0
                    ? 'Switch to Student Portal to test submitting a pair request, or click "Assign Pair Manually" above to create one directly.'
                    : 'Clear your search query or switch to "All" to view other submissions.'}
                </p>
              </div>
            ) : (
              filteredPairs.map((pair) => {
                const s1 = studentMap.get(pair.student1Id);
                const s2 = studentMap.get(pair.student2Id);
                const draftFeedback = feedbackDrafts[pair.id] ?? pair.instructorFeedback;
                const isBusy = busyPairId === pair.id;

                return (
                  <div key={pair.id} className="p-6 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono">{pair.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{pair.projectCategory}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Submitted {formatDate(pair.createdAt)}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900">
                          {pair.projectTitle}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                          <Users className="w-4 h-4 text-slate-400" aria-hidden="true" />
                          <span className="font-medium text-slate-900">
                            {s1?.name ?? pair.student1Id}
                          </span>
                          <span className="text-slate-400">&amp;</span>
                          <span className="font-medium text-slate-900">
                            {s2?.name ?? pair.student2Id}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
                        <StatusIndicator status={pair.status} />
                        <span className="text-xs text-slate-500 tabular-nums">
                          Progress: {pair.progressPercent}%
                        </span>
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50 border border-slate-200 rounded-md p-3.5">
                      {pair.projectIdea}
                    </p>

                    <div className="space-y-2.5">
                      <label
                        htmlFor={`feedback-${pair.id}`}
                        className="block text-xs font-medium text-slate-700"
                      >
                        Instructor Final Review &amp; Feedback
                      </label>
                      <textarea
                        id={`feedback-${pair.id}`}
                        rows={2}
                        placeholder="Write project review comments, scope adjustments, or approval notes..."
                        value={draftFeedback}
                        onChange={(e) =>
                          setFeedbackDrafts((prev) => ({
                            ...prev,
                            [pair.id]: e.target.value,
                          }))
                        }
                        className="w-full p-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReview(pair, 'approved')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Approve Pair &amp; Idea</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReview(pair, 'revision_requested')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Request Revision</span>
                          </button>
                        </div>

                        {confirmDissolveId === pair.id ? (
                          <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-md px-3 py-1">
                            <span className="text-xs text-red-800 font-medium">
                              Dissolve pair?
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDissolvePair(pair.id)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDissolveId(null)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDissolveId(pair.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Dissolve Pair</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Assignment & Progress Monitor */}
      {(activeSection === 'overview' || activeSection === 'assignments') && (
        <section className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Assignment Checkpoints &amp; Milestones
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manage project deliverables, due dates, and grading weights for all pairs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewCheckpoint((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Checkpoint</span>
              </button>
            </div>

            {showNewCheckpoint && (
              <form
                onSubmit={handleCreateCheckpoint}
                className="p-6 bg-slate-50 border-b border-slate-200 space-y-4"
              >
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Checkpoint Title
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Mid-Term Code Review"
                      value={chkTitle}
                      onChange={(e) => setChkTitle(e.target.value)}
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Due Date
                    </label>
                    <input
                      type="date"
                      required
                      value={chkDueDate}
                      onChange={(e) => setChkDueDate(e.target.value)}
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Max Marks
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      required
                      value={chkMarks}
                      onChange={(e) => setChkMarks(Number(e.target.value))}
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Instructions
                  </label>
                  <input
                    type="text"
                    placeholder="What should student pairs submit or demonstrate?"
                    value={chkDesc}
                    onChange={(e) => setChkDesc(e.target.value)}
                    className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewCheckpoint(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                  >
                    Save Checkpoint
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-slate-200">
              {state.checkpoints.map((chk) => {
                const isEditing = editingCheckpoint?.id === chk.id;
                if (isEditing && editingCheckpoint) {
                  return (
                    <form
                      key={chk.id}
                      onSubmit={handleSaveCheckpointEdit}
                      className="p-5 bg-slate-50 space-y-3"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                        <input
                          type="text"
                          required
                          value={editingCheckpoint.title}
                          onChange={(e) =>
                            setEditingCheckpoint({ ...editingCheckpoint, title: e.target.value })
                          }
                          className="md:col-span-2 h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                        />
                        <input
                          type="date"
                          required
                          value={editingCheckpoint.dueDate}
                          onChange={(e) =>
                            setEditingCheckpoint({
                              ...editingCheckpoint,
                              dueDate: e.target.value,
                            })
                          }
                          className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                        />
                        <input
                          type="number"
                          min={1}
                          max={200}
                          required
                          value={editingCheckpoint.maxMarks}
                          onChange={(e) =>
                            setEditingCheckpoint({
                              ...editingCheckpoint,
                              maxMarks: Number(e.target.value),
                            })
                          }
                          className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-md tabular-nums"
                        />
                      </div>
                      <input
                        type="text"
                        value={editingCheckpoint.description}
                        onChange={(e) =>
                          setEditingCheckpoint({
                            ...editingCheckpoint,
                            description: e.target.value,
                          })
                        }
                        className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md cursor-pointer"
                        >
                          Save Changes
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCheckpoint(null)}
                          className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={chk.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {String(chk.order).padStart(2, '0')}. {chk.title}
                        </h3>
                        <span className="text-xs text-slate-500 tabular-nums">
                          · Due {chk.dueDate} · {chk.maxMarks} marks
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{chk.description}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingCheckpoint(chk)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      {confirmDeleteChkId === chk.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteCheckpoint(chk.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteChkId(null)}
                            className="px-2 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteChkId(chk.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Group Progress Matrix */}
          {state.pairs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg">
              <div className="px-6 py-4 border-b border-slate-200">
                <h3 className="text-base font-semibold text-slate-900">
                  Group Progress &amp; Checkpoint Verification
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any checkpoint cell to verify completion for a pair.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Pair &amp; Project</th>
                      <th className="py-2.5 px-4">Status</th>
                      {state.checkpoints.map((chk) => (
                        <th key={chk.id} className="py-2.5 px-3 text-center whitespace-nowrap">
                          C{chk.order}
                        </th>
                      ))}
                      <th className="py-2.5 px-4 text-right">Progress</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {state.pairs.map((pair) => {
                      const s1 = studentMap.get(pair.student1Id)?.name ?? pair.student1Id;
                      const s2 = studentMap.get(pair.student2Id)?.name ?? pair.student2Id;
                      return (
                        <tr key={pair.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{pair.projectTitle}</p>
                            <p className="text-xs text-slate-500">
                              {s1} &amp; {s2}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <StatusIndicator status={pair.status} />
                          </td>
                          {state.checkpoints.map((chk) => {
                            const sub = pair.checkpointSubmissions[chk.id];
                            const verified = Boolean(sub?.instructorVerified);
                            const completed = Boolean(sub?.completed);
                            return (
                              <td key={chk.id} className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  title={
                                    sub?.note
                                      ? `Note: ${sub.note}`
                                      : verified
                                        ? 'Verified'
                                        : completed
                                          ? 'Submitted by students — click to verify'
                                          : 'Not submitted — click to verify'
                                  }
                                  onClick={() => handleToggleCheckpointVerify(pair, chk.id)}
                                  className={`inline-flex items-center justify-center w-7 h-7 rounded border text-xs font-medium transition-colors cursor-pointer ${
                                    verified
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : completed
                                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                                        : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'
                                  }`}
                                >
                                  {verified ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : completed ? (
                                    '•'
                                  ) : (
                                    '—'
                                  )}
                                </button>
                              </td>
                            );
                          })}
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums">
                            {pair.progressPercent}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Enrolled Roster Management */}
      {(activeSection === 'overview' || activeSection === 'roster') && (
        <section className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Enrolled Class Roster ({state.courseTitle})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Only students marked as enrolled in the current semester can participate in pairs.
              </p>
            </div>

            <form onSubmit={handleAddStudent} className="flex items-center gap-2">
              <input
                type="text"
                required
                placeholder="Add late-enrolled student..."
                value={newStudentName}
                onChange={(e) => setNewStudentName(e.target.value)}
                className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-md w-56 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Student</span>
              </button>
            </form>
          </div>

          <div className="px-6 py-3 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-slate-50/50">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
              {(
                [
                  { id: 'all', label: `All (${state.students.length})` },
                  { id: 'unpaired', label: `Unpaired (${stats.unpairedStudents})` },
                  { id: 'paired', label: `Paired (${stats.pairedStudents})` },
                  {
                    id: 'dropped',
                    label: `Dropped (${state.students.length - stats.enrolled})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRosterFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    rosterFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                placeholder="Filter by student name..."
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">#</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Enrollment</th>
                  <th className="py-2.5 px-4">Pair Status</th>
                  <th className="py-2.5 px-4">Partner &amp; Project</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRoster.map((student, idx) => {
                  const pair = state.pairs.find(
                    (p) => p.student1Id === student.id || p.student2Id === student.id,
                  );
                  const partnerId = pair
                    ? pair.student1Id === student.id
                      ? pair.student2Id
                      : pair.student1Id
                    : '';
                  const partner = partnerId ? studentMap.get(partnerId) : undefined;
                  const isEditing = editingStudentId === student.id;

                  return (
                    <tr key={student.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-xs text-slate-500 font-mono tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-4">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editingStudentName}
                              onChange={(e) => setEditingStudentName(e.target.value)}
                              className="h-8 px-2 text-sm border border-slate-300 rounded"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveStudentName(student.id)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingStudentId(null)}
                              className="px-2 py-1 text-xs text-slate-600 border border-slate-300 rounded cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <span
                            className={`font-medium ${
                              student.enrolled ? 'text-slate-900' : 'text-slate-400 line-through'
                            }`}
                          >
                            {student.name}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        <span
                          className={
                            student.enrolled ? 'text-emerald-700 font-medium' : 'text-slate-500'
                          }
                        >
                          {student.enrolled ? 'Enrolled' : 'Dropped'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        {student.enrolled ? (
                          <StatusIndicator status={pair ? pair.status : 'unpaired'} />
                        ) : (
                          <span className="text-xs text-slate-400">Ineligible</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {pair
                          ? `${partner?.name ?? 'Partner'} · ${pair.projectTitle}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStudentId(student.id);
                              setEditingStudentName(student.name);
                            }}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Rename
                          </button>
                          <span className="text-slate-300" aria-hidden="true">
                            |
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleEnrolled(student.id, !student.enrolled)}
                            className={`text-xs font-medium cursor-pointer ${
                              student.enrolled
                                ? 'text-red-700 hover:text-red-800'
                                : 'text-blue-600 hover:text-blue-700'
                            }`}
                          >
                            {student.enrolled ? 'Mark Dropped' : 'Re-enroll'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
