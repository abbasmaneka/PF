import { asc, desc, eq, or } from 'drizzle-orm';
import {
  COURSE_TITLE,
  SEMESTER_LABEL,
  createInitialCheckpoints,
  createInitialStudents,
} from '../data/enrolledRoster.ts';
import type {
  AssignmentCheckpoint,
  CheckpointSubmission,
  ClassState,
  PairRequest,
  PairStatus,
  ProjectCategory,
  Student,
} from '../types.ts';
import { db } from './index.ts';
import {
  checkpointSubmissions,
  checkpoints,
  pairs,
  students,
} from './schema.ts';

let seedDone = false;

async function ensureSeeded(): Promise<void> {
  if (seedDone) return;
  try {
    const existingStudents = await db.select({ id: students.id }).from(students).limit(1);
    if (existingStudents.length === 0) {
      const now = new Date().toISOString();
      const initialStudents = createInitialStudents(now);
      await db
        .insert(students)
        .values(
          initialStudents.map((s) => ({
            id: s.id,
            name: s.name,
            section: s.section,
            enrolled: s.enrolled,
            addedAt: new Date(s.addedAt),
          })),
        )
        .onConflictDoNothing();
    }

    const existingCheckpoints = await db
      .select({ id: checkpoints.id })
      .from(checkpoints)
      .limit(1);
    if (existingCheckpoints.length === 0) {
      const now = new Date().toISOString();
      const initialCheckpoints = createInitialCheckpoints(now);
      await db
        .insert(checkpoints)
        .values(
          initialCheckpoints.map((c) => ({
            id: c.id,
            title: c.title,
            description: c.description,
            dueDate: c.dueDate,
            maxMarks: c.maxMarks,
            orderNum: c.order,
            createdAt: new Date(c.createdAt),
          })),
        )
        .onConflictDoNothing();
    }
    seedDone = true;
  } catch (error) {
    console.error('Database seed check failed:', error);
    throw new Error('Unable to initialize semester roster in database.', { cause: error });
  }
}

function mapPairRow(
  row: typeof pairs.$inferSelect,
  subs: (typeof checkpointSubmissions.$inferSelect)[],
): PairRequest {
  const checkpointSubmissionsMap: Record<string, CheckpointSubmission> = {};
  for (const sub of subs) {
    checkpointSubmissionsMap[sub.checkpointId] = {
      completed: sub.completed,
      note: sub.note,
      updatedAt: sub.updatedAt.toISOString(),
      instructorVerified: sub.instructorVerified,
    };
  }

  return {
    id: row.id,
    student1Id: row.student1Id,
    student2Id: row.student2Id,
    submittedById: row.submittedById,
    projectTitle: row.projectTitle,
    projectCategory: row.projectCategory as ProjectCategory,
    projectIdea: row.projectIdea,
    status: row.status as PairStatus,
    instructorFeedback: row.instructorFeedback,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    progressPercent: row.progressPercent,
    progressNote: row.progressNote,
    checkpointSubmissions: checkpointSubmissionsMap,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getFullClassState(): Promise<ClassState> {
  try {
    await ensureSeeded();

    const [studentRows, pairRows, checkpointRows, submissionRows] = await Promise.all([
      db.select().from(students).orderBy(asc(students.name)),
      db.select().from(pairs).orderBy(desc(pairs.createdAt)),
      db.select().from(checkpoints).orderBy(asc(checkpoints.orderNum)),
      db.select().from(checkpointSubmissions),
    ]);

    const subsByPair = new Map<string, (typeof checkpointSubmissions.$inferSelect)[]>();
    for (const sub of submissionRows) {
      const list = subsByPair.get(sub.pairId) ?? [];
      list.push(sub);
      subsByPair.set(sub.pairId, list);
    }

    return {
      courseTitle: COURSE_TITLE,
      semesterLabel: SEMESTER_LABEL,
      students: studentRows.map((s) => ({
        id: s.id,
        name: s.name,
        section: s.section,
        enrolled: s.enrolled,
        addedAt: s.addedAt.toISOString(),
      })),
      pairs: pairRows.map((p) => mapPairRow(p, subsByPair.get(p.id) ?? [])),
      checkpoints: checkpointRows.map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        dueDate: c.dueDate,
        maxMarks: c.maxMarks,
        order: c.orderNum,
        createdAt: c.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    console.error('Database read failed:', error);
    throw new Error('Unable to load class data from database.', { cause: error });
  }
}

export async function createPairInDb(input: {
  id: string;
  student1Id: string;
  student2Id: string;
  submittedByUid?: string | null;
  submittedById: string;
  projectTitle: string;
  projectCategory: ProjectCategory;
  projectIdea: string;
  autoApprove: boolean;
}): Promise<PairRequest> {
  await ensureSeeded();
  try {
    return await db.transaction(async (tx) => {
      const [s1] = await tx
        .select()
        .from(students)
        .where(eq(students.id, input.student1Id))
        .limit(1);
      const [s2] = await tx
        .select()
        .from(students)
        .where(eq(students.id, input.student2Id))
        .limit(1);

      if (!s1 || !s1.enrolled || !s2 || !s2.enrolled) {
        throw Object.assign(
          new Error('Only students enrolled in the current semester can form a pair.'),
          { statusCode: 400 },
        );
      }

      const existing1 = await tx
        .select()
        .from(pairs)
        .where(
          or(eq(pairs.student1Id, input.student1Id), eq(pairs.student2Id, input.student1Id)),
        )
        .limit(1);
      if (existing1.length > 0) {
        throw Object.assign(
          new Error(`${s1.name} is already assigned to a pair (${existing1[0].projectTitle}).`),
          { statusCode: 409 },
        );
      }

      const existing2 = await tx
        .select()
        .from(pairs)
        .where(
          or(eq(pairs.student1Id, input.student2Id), eq(pairs.student2Id, input.student2Id)),
        )
        .limit(1);
      if (existing2.length > 0) {
        throw Object.assign(
          new Error(`${s2.name} is already assigned to a pair (${existing2[0].projectTitle}).`),
          { statusCode: 409 },
        );
      }

      const now = new Date();
      const status: PairStatus = input.autoApprove ? 'approved' : 'pending';
      const [inserted] = await tx
        .insert(pairs)
        .values({
          id: input.id,
          student1Id: input.student1Id,
          student2Id: input.student2Id,
          submittedByUid: input.submittedByUid ?? null,
          submittedById: input.submittedById,
          projectTitle: input.projectTitle,
          projectCategory: input.projectCategory,
          projectIdea: input.projectIdea,
          status,
          instructorFeedback: input.autoApprove ? 'Paired and approved by instructor.' : '',
          reviewedAt: input.autoApprove ? now : null,
          progressPercent: input.autoApprove ? 25 : 10,
          progressNote: '',
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const [chk1] = await tx
        .select()
        .from(checkpoints)
        .where(eq(checkpoints.id, 'chk-1'))
        .limit(1);

      let subs: (typeof checkpointSubmissions.$inferSelect)[] = [];
      if (chk1) {
        const [subRow] = await tx
          .insert(checkpointSubmissions)
          .values({
            pairId: inserted.id,
            checkpointId: chk1.id,
            completed: true,
            note: 'Pair formed and project proposal submitted.',
            instructorVerified: input.autoApprove,
            updatedAt: now,
          })
          .returning();
        subs = [subRow];
      }

      return mapPairRow(inserted, subs);
    });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    console.error('Database pair creation failed:', error);
    throw new Error('Unable to save pair request.', { cause: error });
  }
}

export async function updatePairInDb(
  pairId: string,
  isInstructor: boolean,
  updates: {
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
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(pairs).where(eq(pairs.id, pairId)).limit(1);
      if (!existing) {
        throw Object.assign(new Error('Pair request not found.'), { statusCode: 404 });
      }

      const now = new Date();
      let nextTitle = existing.projectTitle;
      let nextIdea = existing.projectIdea;
      let nextCategory = existing.projectCategory;
      let nextStatus = existing.status;

      if (typeof updates.projectTitle === 'string' || typeof updates.projectIdea === 'string') {
        if (existing.status === 'approved' && !isInstructor) {
          throw Object.assign(
            new Error('Approved proposals can only be modified by the instructor.'),
            { statusCode: 403 },
          );
        }
        nextTitle = updates.projectTitle ?? existing.projectTitle;
        nextIdea = updates.projectIdea ?? existing.projectIdea;
        nextCategory = updates.projectCategory ?? existing.projectCategory;
        if (nextTitle.length < 3 || nextIdea.length < 15) {
          throw Object.assign(
            new Error('Project title (3+ chars) and project idea (15+ chars) are required.'),
            { statusCode: 400 },
          );
        }
        if (existing.status === 'revision_requested') {
          nextStatus = 'pending';
        }
      }

      let nextProgressPercent =
        typeof updates.progressPercent === 'number' && Number.isFinite(updates.progressPercent)
          ? Math.max(0, Math.min(100, Math.round(updates.progressPercent)))
          : existing.progressPercent;
      const nextProgressNote =
        typeof updates.progressNote === 'string' ? updates.progressNote : existing.progressNote;

      if (updates.checkpointId) {
        const [chk] = await tx
          .select()
          .from(checkpoints)
          .where(eq(checkpoints.id, updates.checkpointId))
          .limit(1);
        if (chk) {
          const allSubs = await tx
            .select()
            .from(checkpointSubmissions)
            .where(eq(checkpointSubmissions.pairId, pairId));
          const currentSub = allSubs.find((s) => s.checkpointId === updates.checkpointId);

          await tx
            .insert(checkpointSubmissions)
            .values({
              pairId,
              checkpointId: updates.checkpointId,
              completed:
                typeof updates.completed === 'boolean'
                  ? updates.completed
                  : currentSub?.completed ?? false,
              note:
                typeof updates.checkpointNote === 'string'
                  ? updates.checkpointNote
                  : currentSub?.note ?? '',
              instructorVerified:
                typeof updates.instructorVerified === 'boolean'
                  ? updates.instructorVerified
                  : currentSub?.instructorVerified ?? false,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [checkpointSubmissions.pairId, checkpointSubmissions.checkpointId],
              set: {
                completed:
                  typeof updates.completed === 'boolean'
                    ? updates.completed
                    : currentSub?.completed ?? false,
                note:
                  typeof updates.checkpointNote === 'string'
                    ? updates.checkpointNote
                    : currentSub?.note ?? '',
                instructorVerified:
                  typeof updates.instructorVerified === 'boolean'
                    ? updates.instructorVerified
                    : currentSub?.instructorVerified ?? false,
                updatedAt: now,
              },
            });

          const allCheckpoints = await tx.select().from(checkpoints);
          const refreshedSubs = await tx
            .select()
            .from(checkpointSubmissions)
            .where(eq(checkpointSubmissions.pairId, pairId));

          if (allCheckpoints.length > 0) {
            const doneCount = allCheckpoints.filter((c) =>
              refreshedSubs.some((s) => s.checkpointId === c.id && s.completed),
            ).length;
            nextProgressPercent = Math.round((doneCount / allCheckpoints.length) * 100);
          }
        }
      }

      const [updatedRow] = await tx
        .update(pairs)
        .set({
          projectTitle: nextTitle,
          projectIdea: nextIdea,
          projectCategory: nextCategory,
          status: nextStatus,
          progressPercent: nextProgressPercent,
          progressNote: nextProgressNote,
          updatedAt: now,
        })
        .where(eq(pairs.id, pairId))
        .returning();

      const subs = await tx
        .select()
        .from(checkpointSubmissions)
        .where(eq(checkpointSubmissions.pairId, pairId));

      return mapPairRow(updatedRow, subs);
    });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    console.error('Database pair update failed:', error);
    throw new Error('Unable to update pair.', { cause: error });
  }
}

export async function reviewPairInDb(
  pairId: string,
  decision: PairStatus,
  feedback: string,
): Promise<PairRequest> {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(pairs).where(eq(pairs.id, pairId)).limit(1);
      if (!existing) {
        throw Object.assign(new Error('Pair request not found.'), { statusCode: 404 });
      }

      const now = new Date();
      const nextProgress =
        decision === 'approved' && existing.progressPercent < 25 ? 25 : existing.progressPercent;

      const [updated] = await tx
        .update(pairs)
        .set({
          status: decision,
          instructorFeedback: feedback,
          reviewedAt: now,
          updatedAt: now,
          progressPercent: nextProgress,
        })
        .where(eq(pairs.id, pairId))
        .returning();

      if (decision === 'approved') {
        const [chk1] = await tx
          .select()
          .from(checkpoints)
          .where(eq(checkpoints.id, 'chk-1'))
          .limit(1);
        if (chk1) {
          await tx
            .insert(checkpointSubmissions)
            .values({
              pairId,
              checkpointId: 'chk-1',
              completed: true,
              note: 'Proposal approved.',
              instructorVerified: true,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [checkpointSubmissions.pairId, checkpointSubmissions.checkpointId],
              set: {
                completed: true,
                instructorVerified: true,
                updatedAt: now,
              },
            });
        }
      }

      const subs = await tx
        .select()
        .from(checkpointSubmissions)
        .where(eq(checkpointSubmissions.pairId, pairId));

      return mapPairRow(updated, subs);
    });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    console.error('Database review failed:', error);
    throw new Error('Unable to save review.', { cause: error });
  }
}

export async function deletePairInDb(pairId: string, isInstructor: boolean): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(pairs).where(eq(pairs.id, pairId)).limit(1);
      if (!existing) {
        throw Object.assign(new Error('Pair request not found.'), { statusCode: 404 });
      }
      if (existing.status === 'approved' && !isInstructor) {
        throw Object.assign(
          new Error('Approved pairs can only be dissolved by the instructor.'),
          { statusCode: 403 },
        );
      }
      await tx.delete(pairs).where(eq(pairs.id, pairId));
    });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    console.error('Database pair delete failed:', error);
    throw new Error('Unable to dissolve pair.', { cause: error });
  }
}

export async function addStudentInDb(id: string, name: string): Promise<Student> {
  try {
    const all = await db.select().from(students);
    const duplicate = all.some((s) => s.name.toLowerCase() === name.toLowerCase());
    if (duplicate) {
      throw Object.assign(new Error('This student is already on the semester roster.'), {
        statusCode: 409,
      });
    }
    const [inserted] = await db
      .insert(students)
      .values({
        id,
        name,
        section: COURSE_TITLE,
        enrolled: true,
      })
      .returning();
    return {
      id: inserted.id,
      name: inserted.name,
      section: inserted.section,
      enrolled: inserted.enrolled,
      addedAt: inserted.addedAt.toISOString(),
    };
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    console.error('Database add student failed:', error);
    throw new Error('Unable to add student.', { cause: error });
  }
}

export async function updateStudentInDb(
  studentId: string,
  updates: { name?: string; enrolled?: boolean },
): Promise<Student> {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(students)
        .where(eq(students.id, studentId))
        .limit(1);
      if (!existing) {
        throw Object.assign(new Error('Student not found.'), { statusCode: 404 });
      }

      if (updates.enrolled === false) {
        const activePair = await tx
          .select()
          .from(pairs)
          .where(or(eq(pairs.student1Id, studentId), eq(pairs.student2Id, studentId)))
          .limit(1);
        if (activePair.length > 0) {
          throw Object.assign(
            new Error('Dissolve this student’s current pair before marking them as unenrolled.'),
            { statusCode: 409 },
          );
        }
      }

      const [updated] = await tx
        .update(students)
        .set({
          name: updates.name ?? existing.name,
          enrolled: typeof updates.enrolled === 'boolean' ? updates.enrolled : existing.enrolled,
        })
        .where(eq(students.id, studentId))
        .returning();

      return {
        id: updated.id,
        name: updated.name,
        section: updated.section,
        enrolled: updated.enrolled,
        addedAt: updated.addedAt.toISOString(),
      };
    });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    console.error('Database update student failed:', error);
    throw new Error('Unable to update student.', { cause: error });
  }
}

export async function createCheckpointInDb(input: {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  maxMarks: number;
}): Promise<AssignmentCheckpoint> {
  try {
    const existing = await db.select({ id: checkpoints.id }).from(checkpoints);
    const [inserted] = await db
      .insert(checkpoints)
      .values({
        id: input.id,
        title: input.title,
        description: input.description,
        dueDate: input.dueDate,
        maxMarks: input.maxMarks,
        orderNum: existing.length + 1,
      })
      .returning();

    return {
      id: inserted.id,
      title: inserted.title,
      description: inserted.description,
      dueDate: inserted.dueDate,
      maxMarks: inserted.maxMarks,
      order: inserted.orderNum,
      createdAt: inserted.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Database create checkpoint failed:', error);
    throw new Error('Unable to create assignment.', { cause: error });
  }
}

export async function updateCheckpointInDb(
  checkpointId: string,
  updates: { title?: string; description?: string; dueDate?: string; maxMarks?: number },
): Promise<AssignmentCheckpoint> {
  try {
    const [existing] = await txSelectCheckpoint(checkpointId);
    if (!existing) {
      throw Object.assign(new Error('Assignment checkpoint not found.'), { statusCode: 404 });
    }
    const [updated] = await db
      .update(checkpoints)
      .set({
        title: updates.title ?? existing.title,
        description: updates.description ?? existing.description,
        dueDate: updates.dueDate ?? existing.dueDate,
        maxMarks: updates.maxMarks ?? existing.maxMarks,
      })
      .where(eq(checkpoints.id, checkpointId))
      .returning();

    return {
      id: updated.id,
      title: updated.title,
      description: updated.description,
      dueDate: updated.dueDate,
      maxMarks: updated.maxMarks,
      order: updated.orderNum,
      createdAt: updated.createdAt.toISOString(),
    };
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    console.error('Database update checkpoint failed:', error);
    throw new Error('Unable to update assignment.', { cause: error });
  }
}

async function txSelectCheckpoint(checkpointId: string) {
  return db.select().from(checkpoints).where(eq(checkpoints.id, checkpointId)).limit(1);
}

export async function deleteCheckpointInDb(checkpointId: string): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(checkpoints)
        .where(eq(checkpoints.id, checkpointId))
        .limit(1);
      if (!existing) {
        throw Object.assign(new Error('Assignment checkpoint not found.'), { statusCode: 404 });
      }
      await tx.delete(checkpoints).where(eq(checkpoints.id, checkpointId));
      const remaining = await tx
        .select()
        .from(checkpoints)
        .orderBy(asc(checkpoints.orderNum));
      for (let i = 0; i < remaining.length; i++) {
        await tx
          .update(checkpoints)
          .set({ orderNum: i + 1 })
          .where(eq(checkpoints.id, remaining[i].id));
      }
    });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) {
      throw error;
    }
    console.error('Database delete checkpoint failed:', error);
    throw new Error('Unable to delete assignment.', { cause: error });
  }
}
