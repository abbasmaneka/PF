import type {
  AssignmentCheckpoint,
  ClassState,
  PairRequest,
  PairStatus,
  ProjectCategory,
  Student,
} from './types.ts';

const INSTRUCTOR_TOKEN_KEY = 'pf_instructor_session_token';

function readInstructorToken(): string | null {
  try {
    return sessionStorage.getItem(INSTRUCTOR_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredInstructorToken(): string | null {
  return readInstructorToken();
}

export function clearStoredInstructorToken(): void {
  try {
    sessionStorage.removeItem(INSTRUCTOR_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

function getAuthHeaders(includeJson = true): HeadersInit {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  const token = readInstructorToken();
  if (token) {
    headers['X-Instructor-Token'] = token;
  }
  return headers;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      clearStoredInstructorToken();
    }
    const message =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function instructorLogin(password: string): Promise<string> {
  const res = await fetch('/api/instructor/login', {
    method: 'POST',
    headers: getAuthHeaders(true),
    body: JSON.stringify({ password }),
  });
  const data = await parseResponse<{ token: string }>(res);
  try {
    sessionStorage.setItem(INSTRUCTOR_TOKEN_KEY, data.token);
  } catch {
    // ignore storage errors
  }
  return data.token;
}

export async function verifyInstructorSession(): Promise<boolean> {
  if (!readInstructorToken()) return false;
  try {
    const res = await fetch('/api/instructor/verify', {
      headers: getAuthHeaders(false),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({ authenticated: false }))) as {
      authenticated?: boolean;
    };
    if (!data.authenticated) {
      clearStoredInstructorToken();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function fetchClassState(): Promise<ClassState> {
  const res = await fetch('/api/state', {
    headers: getAuthHeaders(false),
    cache: 'no-store',
  });
  return parseResponse<ClassState>(res);
}

export async function submitPairRequest(payload: {
  student1Id: string;
  student2Id: string;
  submittedById?: string;
  projectTitle: string;
  projectCategory?: ProjectCategory;
  projectIdea: string;
  autoApprove?: boolean;
}): Promise<PairRequest> {
  const res = await fetch('/api/pairs', {
    method: 'POST',
    headers: getAuthHeaders(true),
    body: JSON.stringify({
      ...payload,
      projectCategory: payload.projectCategory ?? 'Console Application',
    }),
  });
  return parseResponse<PairRequest>(res);
}

export async function updatePairDetails(
  pairId: string,
  payload: {
    projectTitle?: string;
    projectCategory?: ProjectCategory;
    projectIdea?: string;
    progressNote?: string;
    progressPercent?: number;
    checkpointId?: string;
    completed?: boolean;
    checkpointNote?: string;
    instructorVerified?: boolean;
  },
): Promise<PairRequest> {
  const res = await fetch(`/api/pairs/${encodeURIComponent(pairId)}`, {
    method: 'PATCH',
    headers: getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  return parseResponse<PairRequest>(res);
}

export async function reviewPairRequest(
  pairId: string,
  payload: {
    status: PairStatus;
    instructorFeedback: string;
  },
): Promise<PairRequest> {
  const res = await fetch(`/api/pairs/${encodeURIComponent(pairId)}/review`, {
    method: 'POST',
    headers: getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  return parseResponse<PairRequest>(res);
}

export async function dissolvePairRequest(pairId: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/pairs/${encodeURIComponent(pairId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(false),
  });
  return parseResponse<{ ok: boolean }>(res);
}

export async function addEnrolledStudent(name: string): Promise<Student> {
  const res = await fetch('/api/students', {
    method: 'POST',
    headers: getAuthHeaders(true),
    body: JSON.stringify({ name }),
  });
  return parseResponse<Student>(res);
}

export async function updateEnrolledStudent(
  studentId: string,
  payload: { name?: string; enrolled?: boolean },
): Promise<Student> {
  const res = await fetch(`/api/students/${encodeURIComponent(studentId)}`, {
    method: 'PATCH',
    headers: getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  return parseResponse<Student>(res);
}

export async function createCheckpoint(payload: {
  title: string;
  description: string;
  dueDate: string;
  maxMarks: number;
}): Promise<AssignmentCheckpoint> {
  const res = await fetch('/api/checkpoints', {
    method: 'POST',
    headers: getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  return parseResponse<AssignmentCheckpoint>(res);
}

export async function updateCheckpoint(
  checkpointId: string,
  payload: {
    title?: string;
    description?: string;
    dueDate?: string;
    maxMarks?: number;
  },
): Promise<AssignmentCheckpoint> {
  const res = await fetch(`/api/checkpoints/${encodeURIComponent(checkpointId)}`, {
    method: 'PATCH',
    headers: getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  return parseResponse<AssignmentCheckpoint>(res);
}

export async function deleteCheckpoint(checkpointId: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/checkpoints/${encodeURIComponent(checkpointId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(false),
  });
  return parseResponse<{ ok: boolean }>(res);
}

export function exportClassCsv(state: ClassState): void {
  const studentMap = new Map(state.students.map((s) => [s.id, s]));
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows: string[][] = [
    [
      'Student ID',
      'Student Name',
      'Section',
      'Enrollment Status',
      'Pairing Status',
      'Partner Name',
      'Project Title',
      'Project Idea',
      'Progress (%)',
      'Instructor Feedback',
    ],
  ];

  for (const student of state.students) {
    const pair = state.pairs.find(
      (p) => p.student1Id === student.id || p.student2Id === student.id,
    );
    const partnerId = pair
      ? pair.student1Id === student.id
        ? pair.student2Id
        : pair.student1Id
      : '';
    const partner = partnerId ? studentMap.get(partnerId)?.name ?? '' : '';

    rows.push([
      student.id,
      student.name,
      student.section,
      student.enrolled ? 'Enrolled' : 'Dropped',
      pair ? pair.status : 'unpaired',
      partner,
      pair?.projectTitle ?? '',
      pair?.projectIdea ?? '',
      pair ? `${pair.progressPercent}%` : '0%',
      pair?.instructorFeedback ?? '',
    ]);
  }

  const csvContent = rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
  triggerFileDownload(csvContent, 'text/csv;charset=utf-8;', 'pf-c-lab-project-pairs.csv');
}

function triggerFileDownload(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportClassJsonBackup(state: ClassState): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    ...state,
  };
  triggerFileDownload(
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;',
    'pf-c-lab-backup.json',
  );
}

export function exportClassHtmlReport(state: ClassState): void {
  const studentMap = new Map(state.students.map((s) => [s.id, s]));
  const escapeHtml = (val: string) =>
    val
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const pairRows = state.pairs
    .map((pair, idx) => {
      const s1 = studentMap.get(pair.student1Id)?.name ?? pair.student1Id;
      const s2 = studentMap.get(pair.student2Id)?.name ?? pair.student2Id;
      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(s1)}</strong> &amp; <strong>${escapeHtml(s2)}</strong></td>
        <td>${escapeHtml(pair.projectTitle)}</td>
        <td>${escapeHtml(pair.projectIdea)}</td>
        <td>${escapeHtml(pair.status.replace('_', ' '))}</td>
        <td>${escapeHtml(pair.instructorFeedback || '—')}</td>
      </tr>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(state.courseTitle)} — Semester Project Pairs</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 1100px; margin: 32px auto; padding: 0 20px; }
    h1 { font-size: 22px; margin-bottom: 4px; }
    p.meta { color: #475569; font-size: 13px; margin-top: 0; margin-bottom: 24px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 10px 12px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-weight: 600; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(state.courseTitle)} — Semester Project Groups</h1>
  <p class="meta">Exported ${escapeHtml(new Date().toLocaleString())} · Enrolled Students: ${state.students.filter((s) => s.enrolled).length} · Submitted Pairs: ${state.pairs.length}</p>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Group Members (2)</th>
        <th>Project Title</th>
        <th>Project Idea</th>
        <th>Status</th>
        <th>Instructor Feedback</th>
      </tr>
    </thead>
    <tbody>
      ${pairRows || '<tr><td colspan="6">No pairs submitted yet.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;

  triggerFileDownload(html, 'text/html;charset=utf-8;', 'pf-c-lab-report.html');
}
