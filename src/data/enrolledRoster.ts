import type { AssignmentCheckpoint, Student } from '../types.ts';

export const COURSE_TITLE = 'PF (C) - Lab';
export const SEMESTER_LABEL = 'Current Semester';

const ROSTER_NAMES: readonly string[] = [
  'Abdul Qadeer',
  'Abdullah Farooq Butt',
  'Abdullah Khalid',
  'Adil Nazir',
  'Aemal Nasir',
  'Alisha Fatima',
  'Aliya Imran',
  'Anas Ikram',
  'Ayesha Suhail',
  'Fazal Ur Rehman',
  'Fehmida Hussain',
  'Hafsa Saif',
  'Hashim Ali Imran',
  'Hassan Rauf',
  'Ibrar Ahmed',
  'Javeria Bibi',
  'Khalid',
  'Maham Zafar',
  'Maliha Farman',
  'Manal Khan',
  'Memona Shafaqat',
  'Mirwise Khan',
  'Mubarrah Shehzadi',
  'Muhammad Abdullah',
  'Muhammad Ahmad Ali',
  'Muhammad Bilal',
  'Muhammad Faheem Haid...',
  'Muhammad Gunj Haris',
  'Muhammad Ibrahim Khan',
  'Muhammad Moosa',
  'Muhammad Muneeb Tahir',
  'Muhammad Mustaqeem ...',
  'Muhammad Noman Wat...',
  'Muhammad Sadiq',
  'Muhammad Usman',
  'Muhammad Waqas',
  'Muzamil Ahmed',
  'Nafeh Umer',
  'Rabia Waheed',
  'Rao Muhammad Ali Suhail',
  'Sadam Hussain',
  'Shafay Abdul Rehman',
  'Syed Ashar Masood',
];

export function createInitialStudents(timestamp: string): Student[] {
  return ROSTER_NAMES.map((name, index) => ({
    id: `stu-${String(index + 1).padStart(2, '0')}`,
    name,
    section: COURSE_TITLE,
    enrolled: true,
    addedAt: timestamp,
  }));
}

export function createInitialCheckpoints(timestamp: string): AssignmentCheckpoint[] {
  return [
    {
      id: 'chk-1',
      title: 'Pair Formation & Project Idea',
      description:
        'Form a group of two enrolled classmates and submit your semester project title and idea proposal for instructor approval.',
      dueDate: '2026-12-12',
      maxMarks: 10,
      order: 1,
      createdAt: timestamp,
    },
    {
      id: 'chk-2',
      title: 'Algorithm Design & Flowchart',
      description:
        'Document core data structures, modular functions, input validation rules, and execution flow.',
      dueDate: '2026-12-20',
      maxMarks: 15,
      order: 2,
      createdAt: timestamp,
    },
    {
      id: 'chk-3',
      title: 'Core Implementation & Testing',
      description:
        'Build working program modules with persistent file handling and verify edge cases.',
      dueDate: '2027-01-05',
      maxMarks: 35,
      order: 3,
      createdAt: timestamp,
    },
    {
      id: 'chk-4',
      title: 'Final Evaluation & Viva',
      description:
        'Live project demonstration, code walkthrough, and final grading by the lab instructor.',
      dueDate: '2027-01-18',
      maxMarks: 40,
      order: 4,
      createdAt: timestamp,
    },
  ];
}
