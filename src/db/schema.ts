import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const students = pgTable('students', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  section: text('section').notNull(),
  enrolled: boolean('enrolled').notNull().default(true),
  addedAt: timestamp('added_at').defaultNow().notNull(),
});

export const pairs = pgTable('pairs', {
  id: text('id').primaryKey(),
  student1Id: text('student1_id')
    .notNull()
    .references(() => students.id),
  student2Id: text('student2_id')
    .notNull()
    .references(() => students.id),
  submittedByUid: text('submitted_by_uid').references(() => users.uid),
  submittedById: text('submitted_by_id').notNull(),
  projectTitle: text('project_title').notNull(),
  projectCategory: text('project_category').notNull().default('Console Application'),
  projectIdea: text('project_idea').notNull(),
  status: text('status').notNull().default('pending'),
  instructorFeedback: text('instructor_feedback').notNull().default(''),
  reviewedAt: timestamp('reviewed_at'),
  progressPercent: integer('progress_percent').notNull().default(10),
  progressNote: text('progress_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const checkpoints = pgTable('checkpoints', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  dueDate: text('due_date').notNull(),
  maxMarks: integer('max_marks').notNull().default(10),
  orderNum: integer('order_num').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const checkpointSubmissions = pgTable(
  'checkpoint_submissions',
  {
    id: serial('id').primaryKey(),
    pairId: text('pair_id')
      .notNull()
      .references(() => pairs.id, { onDelete: 'cascade' }),
    checkpointId: text('checkpoint_id')
      .notNull()
      .references(() => checkpoints.id, { onDelete: 'cascade' }),
    completed: boolean('completed').notNull().default(false),
    note: text('note').notNull().default(''),
    instructorVerified: boolean('instructor_verified').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('checkpoint_submissions_pair_chk_idx').on(table.pairId, table.checkpointId),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  submittedPairs: many(pairs),
}));

export const pairsRelations = relations(pairs, ({ one, many }) => ({
  student1: one(students, {
    fields: [pairs.student1Id],
    references: [students.id],
  }),
  student2: one(students, {
    fields: [pairs.student2Id],
    references: [students.id],
  }),
  submittedByUser: one(users, {
    fields: [pairs.submittedByUid],
    references: [users.uid],
  }),
  submissions: many(checkpointSubmissions),
}));

export const checkpointSubmissionsRelations = relations(
  checkpointSubmissions,
  ({ one }) => ({
    pair: one(pairs, {
      fields: [checkpointSubmissions.pairId],
      references: [pairs.id],
    }),
    checkpoint: one(checkpoints, {
      fields: [checkpointSubmissions.checkpointId],
      references: [checkpoints.id],
    }),
  }),
);
