import crypto from 'crypto';
import * as dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  addStudentInDb,
  createCheckpointInDb,
  createPairInDb,
  deleteCheckpointInDb,
  deletePairInDb,
  getFullClassState,
  reviewPairInDb,
  updateCheckpointInDb,
  updatePairInDb,
  updateStudentInDb,
} from './src/db/repository.ts';
import type { PairStatus, ProjectCategory } from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rawInstructorPassword = process.env.INSTRUCTOR_PASSWORD?.trim();
const INSTRUCTOR_PASSWORD =
  rawInstructorPassword && rawInstructorPassword !== 'MY_INSTRUCTOR_PASSWORD'
    ? rawInstructorPassword
    : 'pf-instructor-2026';
const TOKEN_SECRET = crypto
  .createHash('sha256')
  .update(`pf-c-lab-auth:${INSTRUCTOR_PASSWORD}`)
  .digest('hex');

const ALLOWED_CATEGORIES: readonly ProjectCategory[] = [
  'Console Application',
  'File Management System',
  'Game & Simulation',
  'Data & Algorithms',
  'Utility Tool',
];

function createInstructorToken(): string {
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${expiresAt}.${nonce}`;
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyInstructorToken(token: string | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expiresStr, nonce, providedSig] = parts;
  const expiresAt = Number(expiresStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;
  const payload = `${expiresStr}.${nonce}`;
  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractInstructorToken(req: express.Request): string | undefined {
  const header = req.headers['x-instructor-token'];
  if (typeof header === 'string' && header.trim()) {
    return header.trim();
  }
  return undefined;
}

function requireInstructor(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const token = extractInstructorToken(req);
  if (!verifyInstructorToken(token)) {
    res.status(401).json({ error: 'Instructor password authentication required.' });
    return;
  }
  next();
}

function safeComparePassword(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '256kb' }));

  app.get('/api/share-info', (req, res) => {
    const rawAppUrl = process.env.APP_URL?.trim();
    const requestOrigin = req.headers.host
      ? `${req.headers['x-forwarded-proto'] || req.protocol || 'https'}://${req.headers.host}`
      : '';
    const baseUrl = rawAppUrl || requestOrigin;
    const shareUrl = baseUrl.includes('ais-dev-')
      ? baseUrl.replace('ais-dev-', 'ais-pre-')
      : baseUrl;
    res.json({ shareUrl });
  });

  // Instructor password authentication (no student sign-in required)
  app.post('/api/instructor/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Please enter the instructor password.' });
      return;
    }
    if (!safeComparePassword(password, INSTRUCTOR_PASSWORD)) {
      res.status(401).json({ error: 'Incorrect instructor password.' });
      return;
    }
    const token = createInstructorToken();
    res.json({ token });
  });

  app.get('/api/instructor/verify', (req, res) => {
    const token = extractInstructorToken(req);
    res.json({ authenticated: verifyInstructorToken(token) });
  });

  // Get full class state from PostgreSQL
  app.get('/api/state', async (_req, res) => {
    try {
      const state = await getFullClassState();
      res.json(state);
    } catch (error) {
      console.error('Failed to read class state:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load class data.',
      });
    }
  });

  // Submit a new pair request with project idea
  app.post('/api/pairs', async (req, res) => {
    try {
      const student1Id = sanitizeText(req.body?.student1Id, 64);
      const student2Id = sanitizeText(req.body?.student2Id, 64);
      const submittedById = sanitizeText(req.body?.submittedById, 64) || student1Id;
      const projectTitle = sanitizeText(req.body?.projectTitle, 140);
      const projectIdea = sanitizeText(req.body?.projectIdea, 1500);
      const rawCategory = sanitizeText(req.body?.projectCategory, 60) as ProjectCategory;
      const projectCategory: ProjectCategory = ALLOWED_CATEGORIES.includes(rawCategory)
        ? rawCategory
        : 'Console Application';
      const requestAutoApprove = Boolean(req.body?.autoApprove);
      const isInstructor = verifyInstructorToken(extractInstructorToken(req));
      const autoApprove = requestAutoApprove && isInstructor;

      if (!student1Id || !student2Id) {
        res.status(400).json({ error: 'Both students must be selected to form a pair.' });
        return;
      }
      if (student1Id === student2Id) {
        res.status(400).json({ error: 'A group of two must consist of two different students.' });
        return;
      }
      if (projectTitle.length < 3) {
        res.status(400).json({ error: 'Please enter a project title (at least 3 characters).' });
        return;
      }
      if (projectIdea.length < 15) {
        res.status(400).json({
          error: 'Please describe your project idea (at least 15 characters) for instructor review.',
        });
        return;
      }

      const created = await createPairInDb({
        id: makeId('pair'),
        student1Id,
        student2Id,
        submittedByUid: null,
        submittedById,
        projectTitle,
        projectCategory,
        projectIdea,
        autoApprove,
      });

      res.status(201).json(created);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to submit pair request.',
      });
    }
  });

  // Update project idea (students) or checkpoints (instructor)
  app.patch('/api/pairs/:id', async (req, res) => {
    try {
      const pairId = sanitizeText(req.params.id, 64);
      const isInstructor = verifyInstructorToken(extractInstructorToken(req));

      if ((req.body?.checkpointId || typeof req.body?.progressPercent === 'number') && !isInstructor) {
        res.status(401).json({
          error: 'Instructor authentication required to update checkpoint status.',
        });
        return;
      }

      const rawCategory =
        typeof req.body?.projectCategory === 'string'
          ? (sanitizeText(req.body.projectCategory, 60) as ProjectCategory)
          : undefined;

      const updated = await updatePairInDb(pairId, isInstructor, {
        projectTitle:
          typeof req.body?.projectTitle === 'string'
            ? sanitizeText(req.body.projectTitle, 140)
            : undefined,
        projectIdea:
          typeof req.body?.projectIdea === 'string'
            ? sanitizeText(req.body.projectIdea, 1500)
            : undefined,
        projectCategory:
          rawCategory && ALLOWED_CATEGORIES.includes(rawCategory) ? rawCategory : undefined,
        progressNote:
          typeof req.body?.progressNote === 'string'
            ? sanitizeText(req.body.progressNote, 800)
            : undefined,
        progressPercent:
          typeof req.body?.progressPercent === 'number' ? req.body.progressPercent : undefined,
        checkpointId: req.body?.checkpointId
          ? sanitizeText(req.body.checkpointId, 64)
          : undefined,
        completed:
          typeof req.body?.completed === 'boolean' ? req.body.completed : undefined,
        checkpointNote:
          typeof req.body?.checkpointNote === 'string'
            ? sanitizeText(req.body.checkpointNote, 500)
            : undefined,
        instructorVerified:
          typeof req.body?.instructorVerified === 'boolean'
            ? req.body.instructorVerified
            : undefined,
      });

      res.json(updated);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to update pair.',
      });
    }
  });

  // Instructor review action
  app.post('/api/pairs/:id/review', requireInstructor, async (req, res) => {
    try {
      const pairId = sanitizeText(req.params.id, 64);
      const decision = sanitizeText(req.body?.status, 32) as PairStatus;
      const feedback = sanitizeText(req.body?.instructorFeedback, 1500);

      if (!['approved', 'revision_requested', 'pending'].includes(decision)) {
        res.status(400).json({ error: 'Invalid review status.' });
        return;
      }
      if (decision === 'revision_requested' && feedback.length < 4) {
        res.status(400).json({
          error: 'Please include brief feedback explaining what needs revision.',
        });
        return;
      }

      const reviewed = await reviewPairInDb(pairId, decision, feedback);
      res.json(reviewed);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to save review.',
      });
    }
  });

  // Dissolve / delete a pair request
  app.delete('/api/pairs/:id', async (req, res) => {
    try {
      const pairId = sanitizeText(req.params.id, 64);
      const isInstructor = verifyInstructorToken(extractInstructorToken(req));
      await deletePairInDb(pairId, isInstructor);
      res.json({ ok: true });
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to dissolve pair.',
      });
    }
  });

  // Instructor: add enrolled student
  app.post('/api/students', requireInstructor, async (req, res) => {
    try {
      const name = sanitizeText(req.body?.name, 100);
      if (name.length < 2) {
        res.status(400).json({ error: 'Student name must be at least 2 characters.' });
        return;
      }
      const created = await addStudentInDb(makeId('stu'), name);
      res.status(201).json(created);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to add student.',
      });
    }
  });

  // Instructor: update student name or enrollment status
  app.patch('/api/students/:id', requireInstructor, async (req, res) => {
    try {
      const studentId = sanitizeText(req.params.id, 64);
      const name =
        typeof req.body?.name === 'string' ? sanitizeText(req.body.name, 100) : undefined;
      if (name !== undefined && name.length < 2) {
        res.status(400).json({ error: 'Student name must be at least 2 characters.' });
        return;
      }
      const updated = await updateStudentInDb(studentId, {
        name,
        enrolled: typeof req.body?.enrolled === 'boolean' ? req.body.enrolled : undefined,
      });
      res.json(updated);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to update student.',
      });
    }
  });

  // Instructor: create assignment checkpoint
  app.post('/api/checkpoints', requireInstructor, async (req, res) => {
    try {
      const title = sanitizeText(req.body?.title, 120);
      const description = sanitizeText(req.body?.description, 600);
      const dueDate = sanitizeText(req.body?.dueDate, 32);
      const maxMarks = Number(req.body?.maxMarks);

      if (title.length < 3) {
        res.status(400).json({ error: 'Assignment title must be at least 3 characters.' });
        return;
      }
      if (!dueDate) {
        res.status(400).json({ error: 'Please provide a due date.' });
        return;
      }

      const created = await createCheckpointInDb({
        id: makeId('chk'),
        title,
        description: description || 'Complete this project milestone and log notes.',
        dueDate,
        maxMarks:
          Number.isFinite(maxMarks) && maxMarks > 0 ? Math.min(200, Math.round(maxMarks)) : 10,
      });
      res.status(201).json(created);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to create assignment.',
      });
    }
  });

  // Instructor: update assignment checkpoint
  app.patch('/api/checkpoints/:id', requireInstructor, async (req, res) => {
    try {
      const checkpointId = sanitizeText(req.params.id, 64);
      const title =
        typeof req.body?.title === 'string' ? sanitizeText(req.body.title, 120) : undefined;
      const updated = await updateCheckpointInDb(checkpointId, {
        title: title && title.length >= 3 ? title : undefined,
        description:
          typeof req.body?.description === 'string'
            ? sanitizeText(req.body.description, 600)
            : undefined,
        dueDate:
          typeof req.body?.dueDate === 'string' && req.body.dueDate.trim()
            ? sanitizeText(req.body.dueDate, 32)
            : undefined,
        maxMarks:
          typeof req.body?.maxMarks === 'number' && Number.isFinite(req.body.maxMarks)
            ? Math.max(1, Math.min(200, Math.round(req.body.maxMarks)))
            : undefined,
      });
      res.json(updated);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to update assignment.',
      });
    }
  });

  // Instructor: delete assignment checkpoint
  app.delete('/api/checkpoints/:id', requireInstructor, async (req, res) => {
    try {
      const checkpointId = sanitizeText(req.params.id, 64);
      await deleteCheckpointInDb(checkpointId);
      res.json({ ok: true });
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode || 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to delete assignment.',
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PF (C) Lab Portal running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
