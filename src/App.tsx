import { useCallback, useEffect, useState } from 'react';
import { Download, Lock } from 'lucide-react';
import {
  clearStoredInstructorToken,
  exportClassCsv,
  fetchClassState,
  verifyInstructorSession,
} from './api.ts';
import { InstructorConsole } from './components/InstructorConsole.tsx';
import { InstructorLogin } from './components/InstructorLogin.tsx';
import { StudentPortal } from './components/StudentPortal.tsx';
import type { ClassState } from './types.ts';

type WorkspaceRole = 'student' | 'instructor';
type StudentTab = 'form' | 'classmates';
type InstructorTab = 'overview' | 'proposals' | 'assignments' | 'roster';

export default function App() {
  const [role, setRole] = useState<WorkspaceRole>('student');
  const [instructorAuthed, setInstructorAuthed] = useState<boolean>(false);

  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => {
    return localStorage.getItem('pf_portal_student_id') || '';
  });

  const [studentTab, setStudentTab] = useState<StudentTab>('form');
  const [instructorTab, setInstructorTab] = useState<InstructorTab>('overview');
  const [classState, setClassState] = useState<ClassState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  const loadState = useCallback(async () => {
    try {
      const data = await fetchClassState();
      setClassState(data);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load class data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
    void verifyInstructorSession().then((ok) => setInstructorAuthed(ok));
  }, [loadState]);

  // Keep student and instructor views synced across devices/tabs
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadState();
      }
    }, 5000);

    const handleFocus = () => {
      void loadState();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadState();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadState]);

  function switchRole(nextRole: WorkspaceRole) {
    setRole(nextRole);
    void loadState();
  }

  function handleSelectStudent(studentId: string) {
    setSelectedStudentId(studentId);
    if (studentId) {
      localStorage.setItem('pf_portal_student_id', studentId);
    } else {
      localStorage.removeItem('pf_portal_student_id');
    }
  }

  function handleInstructorLock() {
    clearStoredInstructorToken();
    setInstructorAuthed(false);
    setRole('student');
  }

  const studentNavItems: { id: StudentTab; label: string }[] = [
    { id: 'form', label: 'Group & Idea' },
    { id: 'classmates', label: 'Classmates' },
  ];

  const instructorNavItems: { id: InstructorTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'proposals', label: 'Pair Reviews' },
    { id: 'assignments', label: 'Assignments' },
    { id: 'roster', label: 'Roster' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 1-row, 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setRole('student');
              setStudentTab('form');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            PF (C) Lab
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {role === 'student'
              ? studentNavItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStudentTab(item.id)}
                    className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      studentTab === item.id
                        ? 'border-blue-600 text-slate-900'
                        : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    {item.label}
                  </button>
                ))
              : instructorAuthed
                ? instructorNavItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setInstructorTab(item.id)}
                      className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        instructorTab === item.id
                          ? 'border-blue-600 text-slate-900'
                          : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))
                : null}
          </nav>

          <div className="shrink-0">
            {role === 'instructor' && instructorAuthed ? (
              <button
                type="button"
                disabled={!classState}
                onClick={() => classState && exportClassCsv(classState)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => switchRole(role === 'student' ? 'instructor' : 'student')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {role === 'student' ? (
                  <>
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Instructor Login</span>
                  </>
                ) : (
                  <span>Student View</span>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Workspace Toolbar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">
              {classState?.courseTitle ?? 'PF (C) - Lab'} ·{' '}
              {classState?.semesterLabel ?? 'Current Semester'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {role === 'student'
                ? 'Semester Project Pairing & Idea Submission'
                : 'Instructor Approval & Progress Console'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => switchRole('student')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  role === 'student'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Student Portal
              </button>
              <button
                type="button"
                onClick={() => switchRole('instructor')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  role === 'instructor'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {!instructorAuthed && <Lock className="w-3 h-3" aria-hidden="true" />}
                <span>Instructor Console</span>
              </button>
            </div>

            {role === 'instructor' && instructorAuthed && (
              <button
                type="button"
                onClick={handleInstructorLock}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lock Console
              </button>
            )}
          </div>
        </div>

        {/* Mobile Nav */}
        {role === 'student' ? (
          <div className="flex md:hidden items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
            {studentNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStudentTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                  studentTab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : instructorAuthed ? (
          <div className="flex md:hidden items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {instructorNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setInstructorTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                  instructorTab === item.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        {loading ? (
          <div className="space-y-4">
            <div className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
            <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
          </div>
        ) : !classState ? (
          <div className="bg-white border border-red-200 rounded-lg p-6 space-y-3">
            <p className="text-sm font-medium text-red-800">
              {loadError || 'Unable to load class data.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadState();
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : role === 'student' ? (
          <StudentPortal
            state={classState}
            selectedStudentId={selectedStudentId}
            onSelectStudent={handleSelectStudent}
            onStateMutated={loadState}
            activeSection={studentTab}
          />
        ) : !instructorAuthed ? (
          <InstructorLogin
            onAuthenticated={() => {
              setInstructorAuthed(true);
              void loadState();
            }}
          />
        ) : (
          <InstructorConsole
            state={classState}
            onStateMutated={loadState}
            activeSection={instructorTab}
            onNavigateSection={setInstructorTab}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>PF (C) - Lab · Semester Project Pairing System</span>
          <span className="tabular-nums">
            {classState
              ? `${classState.students.filter((s) => s.enrolled).length} Enrolled Students`
              : ''}
          </span>
        </div>
      </footer>
    </div>
  );
}
