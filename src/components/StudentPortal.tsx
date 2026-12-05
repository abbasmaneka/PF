import { useMemo, useState } from 'react';
import { Edit3, Search, Send, Trash2, Users } from 'lucide-react';
import {
  dissolvePairRequest,
  submitPairRequest,
  updatePairDetails,
} from '../api.ts';
import type { ClassState, PairRequest, Student } from '../types.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface StudentPortalProps {
  state: ClassState;
  selectedStudentId: string;
  onSelectStudent: (studentId: string) => void;
  onStateMutated: () => Promise<void>;
  activeSection: 'form' | 'classmates';
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function StudentPortal({
  state,
  selectedStudentId,
  onSelectStudent,
  onStateMutated,
  activeSection,
}: StudentPortalProps) {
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

  const currentStudent = selectedStudentId ? studentMap.get(selectedStudentId) : undefined;

  const currentPair: PairRequest | undefined = useMemo(() => {
    if (!selectedStudentId) return undefined;
    return state.pairs.find(
      (p) => p.student1Id === selectedStudentId || p.student2Id === selectedStudentId,
    );
  }, [state.pairs, selectedStudentId]);

  const availablePartners = useMemo(() => {
    return enrolledStudents.filter(
      (s) => s.id !== selectedStudentId && !pairedStudentIds.has(s.id),
    );
  }, [enrolledStudents, selectedStudentId, pairedStudentIds]);

  const [partnerId, setPartnerId] = useState<string>('');
  const [projectTitle, setProjectTitle] = useState<string>('');
  const [projectIdea, setProjectIdea] = useState<string>('');
  const [partnerSearch, setPartnerSearch] = useState<string>('');
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [actionMessage, setActionMessage] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [isEditingProposal, setIsEditingProposal] = useState<boolean>(false);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editIdea, setEditIdea] = useState<string>('');
  const [confirmWithdraw, setConfirmWithdraw] = useState<boolean>(false);

  const filteredAvailablePartners = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    if (!q) return availablePartners;
    return availablePartners.filter(
      (s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q),
    );
  }, [availablePartners, partnerSearch]);

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return enrolledStudents;
    return enrolledStudents.filter(
      (s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q),
    );
  }, [enrolledStudents, rosterSearch]);

  const partnerStudent: Student | undefined = useMemo(() => {
    if (!currentPair || !currentStudent) return undefined;
    const otherId =
      currentPair.student1Id === currentStudent.id
        ? currentPair.student2Id
        : currentPair.student1Id;
    return studentMap.get(otherId);
  }, [currentPair, currentStudent, studentMap]);

  async function handleSubmitPair(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    setActionMessage('');

    if (!selectedStudentId) {
      setFormError('Please select your name first.');
      return;
    }
    if (!partnerId) {
      setFormError('Please pick a classmate to form a group of two.');
      return;
    }

    setSubmitting(true);
    try {
      await submitPairRequest({
        student1Id: selectedStudentId,
        student2Id: partnerId,
        submittedById: selectedStudentId,
        projectTitle,
        projectIdea,
      });
      setPartnerId('');
      setProjectTitle('');
      setProjectIdea('');
      setActionMessage('Your group and project idea have been submitted for instructor approval.');
      await onStateMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit pair request.');
    } finally {
      setSubmitting(false);
    }
  }

  function startEditingProposal() {
    if (!currentPair) return;
    setEditTitle(currentPair.projectTitle);
    setEditIdea(currentPair.projectIdea);
    setFormError('');
    setIsEditingProposal(true);
  }

  async function handleSaveProposalRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPair) return;
    setFormError('');
    setSubmitting(true);
    try {
      await updatePairDetails(currentPair.id, {
        projectTitle: editTitle,
        projectIdea: editIdea,
      });
      setIsEditingProposal(false);
      setActionMessage('Updated project idea resubmitted for instructor review.');
      await onStateMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save updates.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdrawPair() {
    if (!currentPair) return;
    setSubmitting(true);
    setFormError('');
    try {
      await dissolvePairRequest(currentPair.id);
      setConfirmWithdraw(false);
      setActionMessage('Pair request withdrawn. You can now choose a new partner.');
      await onStateMutated();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to withdraw pair.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Simple 1-Step Student Selector */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Step 1 · Select Your Name
            </h2>
            <p className="text-sm text-slate-600">
              Only the {enrolledStudents.length} students enrolled in {state.courseTitle} for the
              current semester can form a pair.
            </p>
          </div>
          <div className="w-full lg:w-96 shrink-0">
            <label htmlFor="student-identity-select" className="sr-only">
              Select your name
            </label>
            <select
              id="student-identity-select"
              value={selectedStudentId}
              onChange={(e) => {
                onSelectStudent(e.target.value);
                setPartnerId('');
                setFormError('');
                setActionMessage('');
                setIsEditingProposal(false);
                setConfirmWithdraw(false);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">Choose your name from PF (C) - Lab...</option>
              {enrolledStudents.map((student) => {
                const isPaired = pairedStudentIds.has(student.id);
                return (
                  <option key={student.id} value={student.id}>
                    {student.name} {isPaired ? '(Paired)' : '(Available)'}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </section>

      {actionMessage && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3 rounded-md"
        >
          {actionMessage}
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-md"
        >
          {formError}
        </div>
      )}

      {activeSection === 'form' && (
        <>
          {!currentStudent ? (
            <section className="bg-white border border-slate-200 rounded-lg p-8">
              <div className="max-w-xl space-y-2">
                <h3 className="text-lg font-semibold text-slate-900">
                  Form Your Group of Two &amp; Share Your Project Idea
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Choose your name above, select one enrolled classmate as your partner, and write
                  your semester project idea for final review and approval.
                </p>
              </div>
            </section>
          ) : currentPair ? (
            <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
              <div className="p-6 flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="tabular-nums">
                      Submitted {formatDate(currentPair.createdAt)}
                    </span>
                  </div>
                  <h3 className="text-xl font-semibold text-slate-900">
                    {currentPair.projectTitle}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700 pt-1">
                    <Users className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span className="font-medium text-slate-900">{currentStudent.name}</span>
                    <span className="text-slate-400">&amp;</span>
                    <span className="font-medium text-slate-900">
                      {partnerStudent?.name ?? 'Partner'}
                    </span>
                  </div>
                </div>

                <div className="shrink-0">
                  <StatusIndicator status={currentPair.status} />
                </div>
              </div>

              <div className="p-6 space-y-5">
                {!isEditingProposal ? (
                  <div className="space-y-4">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-500 mb-1.5">
                        Your Project Idea
                      </h4>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                        {currentPair.projectIdea}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-100">
                      <h4 className="text-xs font-semibold text-slate-500 mb-1.5">
                        Instructor Review &amp; Feedback
                      </h4>
                      {currentPair.instructorFeedback ? (
                        <p className="text-sm text-slate-800 leading-relaxed bg-slate-50 border border-slate-200 rounded-md p-3.5">
                          {currentPair.instructorFeedback}
                        </p>
                      ) : (
                        <p className="text-sm text-slate-500">
                          Waiting for instructor review and feedback.
                        </p>
                      )}
                    </div>

                    {currentPair.status !== 'approved' && (
                      <div className="pt-2 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={startEditingProposal}
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {currentPair.status === 'revision_requested'
                              ? 'Revise & Resubmit Idea'
                              : 'Edit Project Idea'}
                          </span>
                        </button>

                        {!confirmWithdraw ? (
                          <button
                            type="button"
                            onClick={() => setConfirmWithdraw(true)}
                            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                            <span>Withdraw Request</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-md px-3 py-1.5">
                            <span className="text-xs text-red-800 font-medium">
                              Withdraw this pair?
                            </span>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={handleWithdrawPair}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmWithdraw(false)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleSaveProposalRevision} className="space-y-4">
                    <div>
                      <label
                        htmlFor="edit-project-title"
                        className="block text-sm font-medium text-slate-700 mb-1"
                      >
                        Project Title
                      </label>
                      <input
                        id="edit-project-title"
                        type="text"
                        required
                        minLength={3}
                        maxLength={140}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="edit-project-idea"
                        className="block text-sm font-medium text-slate-700 mb-1"
                      >
                        Project Idea
                      </label>
                      <textarea
                        id="edit-project-idea"
                        required
                        minLength={3}
                        rows={4}
                        maxLength={1500}
                        value={editIdea}
                        onChange={(e) => setEditIdea(e.target.value)}
                        className="w-full p-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        {submitting ? 'Saving...' : 'Resubmit Idea'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingProposal(false)}
                        className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </section>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Step 2: Form a Group of Two + Project Idea */}
              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
                <div className="mb-5">
                  <h3 className="text-lg font-semibold text-slate-900">
                    Step 2 · Make a Group of Two &amp; Tell Your Idea
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Choose one available classmate and describe the project you will build for
                    instructor approval. Each student can enroll in one group only.
                  </p>
                </div>

                <form onSubmit={handleSubmitPair} className="space-y-4 flex-1 flex flex-col">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Student 1 (You)
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={currentStudent.name}
                        className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-700"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="partner-select"
                        className="block text-sm font-medium text-slate-700 mb-1"
                      >
                        Student 2 (Partner)
                      </label>
                      <select
                        id="partner-select"
                        required
                        value={partnerId}
                        onChange={(e) => setPartnerId(e.target.value)}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">Select available classmate...</option>
                        {availablePartners.map((student) => (
                          <option key={student.id} value={student.id}>
                            {student.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="project-title"
                      className="block text-sm font-medium text-slate-700 mb-1"
                    >
                      Project Title
                    </label>
                    <input
                      id="project-title"
                      type="text"
                      required
                      minLength={3}
                      maxLength={140}
                      placeholder="e.g., Student Attendance & Grade Manager"
                      value={projectTitle}
                      onChange={(e) => setProjectTitle(e.target.value)}
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="flex-1">
                    <label
                      htmlFor="project-idea"
                      className="block text-sm font-medium text-slate-700 mb-1"
                    >
                      Project Idea (For Final Review &amp; Feedback)
                    </label>
                    <textarea
                      id="project-idea"
                      required
                      minLength={3}
                      rows={5}
                      maxLength={1500}
                      placeholder="Explain what your project will do and what main features you plan to build."
                      value={projectIdea}
                      onChange={(e) => setProjectIdea(e.target.value)}
                      className="w-full p-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {formError && (
                    <p className="text-xs font-medium text-red-700" role="alert">
                      {formError}
                    </p>
                  )}

                  <div className="pt-2 flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={submitting || availablePartners.length === 0}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>{submitting ? 'Submitting...' : 'Submit Group & Idea'}</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Quick Available Classmates Picker */}
              <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
                <div className="mb-3">
                  <h3 className="text-base font-semibold text-slate-900">
                    Available Classmates
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {availablePartners.length} enrolled students still looking for a partner
                  </p>
                </div>

                <div className="relative mb-3">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    placeholder="Search classmate..."
                    value={partnerSearch}
                    onChange={(e) => setPartnerSearch(e.target.value)}
                    className="w-full h-9 pl-9 pr-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="border border-slate-200 rounded-md divide-y divide-slate-100 overflow-y-auto max-h-80 flex-1">
                  {filteredAvailablePartners.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-500">
                      No matching classmates available.
                    </div>
                  ) : (
                    filteredAvailablePartners.map((student) => {
                      const isChosen = partnerId === student.id;
                      return (
                        <div
                          key={student.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm ${
                            isChosen ? 'bg-blue-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <span className="font-medium text-slate-900 truncate">
                            {student.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPartnerId(student.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              isChosen
                                ? 'bg-blue-600 text-white'
                                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {isChosen ? 'Selected' : 'Pick Partner'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {activeSection === 'classmates' && (
        <section className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Enrolled Classmates ({state.courseTitle})
              </h3>
              <p className="text-xs text-slate-500 tabular-nums">
                {enrolledStudents.length} students enrolled · {availablePartners.length} unpaired
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                placeholder="Search student..."
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-2.5 px-4">#</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Partner</th>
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

                  return (
                    <tr key={student.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-xs text-slate-500 font-mono tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{student.name}</td>
                      <td className="py-2.5 px-4">
                        <StatusIndicator status={pair ? pair.status : 'unpaired'} />
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {partner ? partner.name : 'Available'}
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
