export type PairStatus = 'pending' | 'approved' | 'revision_requested';

export type ProjectCategory =
  | 'Console Application'
  | 'File Management System'
  | 'Game & Simulation'
  | 'Data & Algorithms'
  | 'Utility Tool';

export interface Student {
  id: string;
  name: string;
  section: string;
  enrolled: boolean;
  addedAt: string;
}

export interface CheckpointSubmission {
  completed: boolean;
  note: string;
  updatedAt: string;
  instructorVerified: boolean;
}

export interface PairRequest {
  id: string;
  student1Id: string;
  student2Id: string;
  submittedById: string;
  projectTitle: string;
  projectCategory: ProjectCategory;
  projectIdea: string;
  status: PairStatus;
  instructorFeedback: string;
  reviewedAt: string | null;
  progressPercent: number;
  progressNote: string;
  checkpointSubmissions: Record<string, CheckpointSubmission>;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentCheckpoint {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  maxMarks: number;
  order: number;
  createdAt: string;
}

export interface ClassState {
  courseTitle: string;
  semesterLabel: string;
  students: Student[];
  pairs: PairRequest[];
  checkpoints: AssignmentCheckpoint[];
}
