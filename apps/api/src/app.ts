import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { DateTime } from 'luxon';
import mongoose from 'mongoose';
import { addWorkingDays, countPausedWorkingDays, deadlineFromSubmission, workingDaysBetween, TIME_ZONE } from './calendar.js';
import { serverNow } from './clock.js';
import { AuditEvent, Grievance, Holiday, Notification, ProjectPackage, Routing, Setting, User, categories, type Category, type Role } from './models.js';
import { canAccessGrievance, isOfficer, isObjectId, serializeUser, toClientGrievance, visibleAuditFilter, type AuthenticatedRequest, type AuthenticatedUser } from './security.js';

const app = express();
const jwtSecret = process.env.JWT_SECRET ?? 'local-demo-secret-change-before-deployment';
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR ?? './uploads');
const databaseUnavailableMessage = 'Database is temporarily unreachable. The API is retrying its MongoDB connection; please try again shortly.';
fs.mkdirSync(uploadDirectory, { recursive: true });

app.use(cors({ origin: process.env.FRONTEND_ORIGIN?.split(',') ?? '*', credentials: false }));
app.use(express.json({ limit: '1mb' }));
app.use('/api/auth/login', rateLimit({ windowMs: 60_000, limit: 20 }));

type AsyncHandler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<unknown>;
const route = (handler: AsyncHandler) => (req: Request, res: Response, next: NextFunction) =>
  Promise.resolve(handler(req as AuthenticatedRequest, res, next)).catch(next);

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    const claims = jwt.verify(token, jwtSecret) as AuthenticatedUser;
    req.user = claims;
    next();
  } catch {
    res.status(401).json({ error: 'Session is invalid or expired. Please sign in again.' });
  }
}

function requireRole(...allowed: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !allowed.includes(req.user.role)) {
      res.status(403).json({ error: 'Your role is not allowed to perform this action.' });
      return;
    }
    next();
  };
}

function requireObjectId(value: string): boolean {
  return isObjectId(value);
}

async function holidaySet(): Promise<Set<string>> {
  const holidays = await Holiday.find({}, { date: 1, _id: 0 }).lean();
  return new Set(holidays.map((holiday) => holiday.date));
}

async function recordAudit(
  grievanceId: mongoose.Types.ObjectId,
  user: AuthenticatedUser,
  action: string,
  field: string,
  oldValue: unknown,
  newValue: unknown,
  at: Date
): Promise<void> {
  await AuditEvent.create({
    grievanceId,
    actorId: user.id,
    actorName: user.name,
    action,
    field,
    oldValue,
    newValue,
    at
  });
}

const auditedGrievanceFields = [
  'status',
  'currentLevel',
  'currentOfficerId',
  'currentDeadlineAt',
  'acknowledgementDeadlineAt',
  'resolutionDeadlineAt',
  'pausedAt',
  'pausedWorkingDays',
  'reopenedAt',
  'resolvedAt',
  'closedAt',
  'reopenDeadlineAt',
  'escalationCount',
  'lastEscalatedDeadlineAt'
] as const;

function auditValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (value instanceof mongoose.Types.ObjectId) return value.toString();
  return value;
}

async function recordGrievanceChanges(
  grievance: InstanceType<typeof Grievance>,
  previous: Record<string, unknown>,
  user: AuthenticatedUser,
  action: string,
  at: Date
): Promise<void> {
  const events = auditedGrievanceFields.flatMap((field) => {
    const oldValue = auditValue(previous[field]);
    const newValue = auditValue(grievance.get(field));
    if (JSON.stringify(oldValue) === JSON.stringify(newValue)) return [];
    return [recordAudit(grievance._id, user, action, field, oldValue, newValue, at)];
  });
  await Promise.all(events);
}

async function notify(
  recipientIds: string[],
  grievanceId: mongoose.Types.ObjectId,
  title: string,
  message: string
): Promise<void> {
  const uniqueIds = [...new Set(recipientIds)].filter(requireObjectId);
  if (uniqueIds.length === 0) return;
  await Notification.insertMany(uniqueIds.flatMap((recipientId) => ['in_app', 'email'].map((channel) => ({
    recipientId,
    grievanceId,
    channel,
    title,
    message
  }))));
}

function safeAttachment(file: Express.Multer.File, user: AuthenticatedUser) {
  return {
    filename: path.basename(file.filename),
    originalName: path.basename(file.originalname),
    mimeType: file.mimetype,
    size: file.size,
    uploadedBy: user.id,
    uploadedAt: new Date()
  };
}

function subjectSimilarity(left: string, right: string): number {
  const a = new Set(left.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const b = new Set(right.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  if (a.size === 0 || b.size === 0) return 0;
  const intersection = [...a].filter((word) => b.has(word)).length;
  return intersection / new Set([...a, ...b]).size;
}

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => callback(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, callback) => {
    const allowed = /^(image\/(jpeg|png|webp)|application\/pdf)$/i.test(file.mimetype);
    if (!allowed) return callback(new Error('Only JPEG, PNG, WebP, or PDF attachments are accepted.'));
    return callback(null, true);
  }
});

app.get('/api/health', (_req, res) => {
  const connected = mongoose.connection.readyState === 1;
  return res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'degraded',
    database: connected ? 'connected' : 'unavailable'
  });
});

app.use('/api', (_req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: databaseUnavailableMessage });
  }
  return next();
});

app.post('/api/auth/login', route(async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });
  const user = await User.findOne({ email, active: true });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  const actor = serializeUser(user);
  const token = jwt.sign(actor, jwtSecret, { expiresIn: '8h' });
  return res.json({ token, user: actor });
}));

app.get('/api/auth/me', requireAuth, route(async (req, res) => res.json({ user: req.user })));

app.get('/api/grievances', requireAuth, route(async (req, res) => {
  const filter = req.user!.role === 'contractor'
    ? { companyId: req.user!.companyId }
    : req.user!.role === 'admin'
      ? {}
      : { currentOfficerId: req.user!.id };
  const grievances = await Grievance.find(filter).sort({ updatedAt: -1 }).lean();
  return res.json({ grievances: grievances.map((item) => toClientGrievance(item, req.user!)) });
}));

app.get('/api/grievances/duplicates', requireAuth, route(async (req, res) => {
  if (req.user!.role !== 'contractor') return res.status(403).json({ error: 'Only contractors can check for similar grievances.' });
  const { packageId, category, subject } = req.query;
  if (typeof packageId !== 'string' || typeof category !== 'string' || typeof subject !== 'string') {
    return res.status(400).json({ error: 'Package, category, and subject are required.' });
  }
  const now = await serverNow();
  const candidates = await Grievance.find({
    companyId: req.user!.companyId,
    packageId,
    category,
    createdAt: { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) }
  }).sort({ createdAt: -1 }).limit(50).lean();
  const duplicates = candidates
    .map((item) => ({ item, similarity: subjectSimilarity(item.subject, subject) }))
    .filter(({ similarity }) => similarity >= 0.6)
    .map(({ item, similarity }) => ({ ...toClientGrievance(item, req.user!), similarity }));
  return res.json({ duplicates });
}));

app.post('/api/grievances', requireAuth, requireRole('contractor'), route(async (req, res) => {
  const { packageId, category, subject, description, amountInvolved, relatedReference, linkTo } = req.body as Record<string, unknown>;
  if (typeof packageId !== 'string' || typeof category !== 'string' || !categories.includes(category as Category)
      || typeof subject !== 'string' || subject.trim().length < 4
      || typeof description !== 'string' || description.trim().length < 8) {
    return res.status(400).json({ error: 'Provide a valid package, category, subject, and description.' });
  }
  if (!req.user!.packageIds.includes(packageId)) {
    return res.status(403).json({ error: 'Your company is not assigned to this package.' });
  }
  if (amountInvolved !== undefined && amountInvolved !== null
      && (typeof amountInvolved !== 'number' || !Number.isFinite(amountInvolved) || amountInvolved < 0)) {
    return res.status(400).json({ error: 'Amount involved must be a non-negative number.' });
  }
  const routing = await Routing.findOne({ packageId, category }).lean();
  if (!routing) return res.status(422).json({ error: 'No officer routing is configured for this package and category.' });

  let linkedGrievance: Record<string, unknown> | undefined;
  if (typeof linkTo === 'string') {
    if (!requireObjectId(linkTo)) return res.status(400).json({ error: 'The linked grievance reference is invalid.' });
    const existing = await Grievance.findOne({ _id: linkTo, companyId: req.user!.companyId }).lean();
    if (!existing) return res.status(404).json({ error: 'The linked grievance was not found for your company.' });
    linkedGrievance = existing as unknown as Record<string, unknown>;
  } else {
    const now = await serverNow();
    const candidates = await Grievance.find({
      companyId: req.user!.companyId,
      packageId,
      category,
      createdAt: { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) }
    }).sort({ createdAt: -1 }).limit(50).lean();
    const similar = candidates.find((candidate) => subjectSimilarity(candidate.subject, subject) >= 0.6);
    if (similar) {
      return res.status(409).json({
        error: 'A similar grievance from your company was raised in the last 30 days.',
        possibleDuplicate: toClientGrievance(similar, req.user!)
      });
    }
  }

  const now = await serverNow();
  const holidays = await holidaySet();
  const ackDeadline = deadlineFromSubmission(now, 2, holidays);
  const resolutionDeadline = deadlineFromSubmission(now, 7, holidays);
  const grievanceNumber = `GRV-${DateTime.fromJSDate(now, { zone: TIME_ZONE }).toFormat('yyyy')}-${randomUUID().slice(0, 6).toUpperCase()}`;
  const grievance = await Grievance.create({
    grievanceNumber,
    companyId: req.user!.companyId,
    raisedBy: req.user!.id,
    packageId,
    category,
    subject: subject.trim(),
    description: description.trim(),
    amountInvolved: amountInvolved ?? undefined,
    relatedReference: typeof relatedReference === 'string' ? relatedReference.trim() : undefined,
    linkedTo: linkedGrievance?._id,
    status: 'submitted',
    currentLevel: 1,
    currentOfficerId: routing.level1OfficerId,
    routingSnapshot: {
      level1OfficerId: routing.level1OfficerId,
      level2OfficerId: routing.level2OfficerId,
      level3OfficerId: routing.level3OfficerId
    },
    submittedAt: now,
    originalDeadlineAt: ackDeadline,
    currentDeadlineAt: ackDeadline,
    acknowledgementDeadlineAt: ackDeadline,
    resolutionDeadlineAt: resolutionDeadline
  });
  const initialValues: Record<string, unknown> = {
    grievanceNumber,
    packageId,
    category,
    subject: subject.trim(),
    description: description.trim(),
    amountInvolved: amountInvolved ?? null,
    relatedReference: typeof relatedReference === 'string' ? relatedReference.trim() : null,
    linkedTo: linkedGrievance?._id ?? null,
    status: 'submitted',
    currentLevel: 1,
    currentOfficerId: routing.level1OfficerId,
    currentDeadlineAt: ackDeadline,
    acknowledgementDeadlineAt: ackDeadline,
    resolutionDeadlineAt: resolutionDeadline
  };
  await Promise.all([
    ...Object.entries(initialValues).map(([field, value]) => recordAudit(
      grievance._id,
      req.user!,
      'submitted',
      field,
      null,
      auditValue(value),
      now
    )),
    notify([String(routing.level1OfficerId)], grievance._id, 'New grievance assigned', `${grievanceNumber} is awaiting acknowledgement.`)
  ]);
  return res.status(201).json({ grievance: toClientGrievance(grievance.toObject(), req.user!) });
}));

app.get('/api/grievances/:id', requireAuth, route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid grievance id.' });
  const grievance = await Grievance.findById(req.params.id).lean();
  if (!grievance) return res.status(404).json({ error: 'Grievance not found.' });
  if (!canAccessGrievance(req.user!, grievance.companyId, String(grievance.currentOfficerId))) return res.status(404).json({ error: 'Grievance not found.' });
  const historyQuery = AuditEvent.find({ grievanceId: grievance._id, ...visibleAuditFilter(req.user!) }).sort({ at: 1 });
  if (!isOfficer(req.user!.role)) historyQuery.select('-actorId');
  const history = await historyQuery.lean();
  return res.json({ grievance: toClientGrievance(grievance, req.user!), history });
}));

app.post('/api/grievances/:id/actions', requireAuth, route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid grievance id.' });
  const action = typeof req.body.action === 'string' ? req.body.action : '';
  const reply = typeof req.body.reply === 'string' ? req.body.reply.trim() : '';
  const grievance = await Grievance.findById(req.params.id);
  if (!grievance) return res.status(404).json({ error: 'Grievance not found.' });
  if (!canAccessGrievance(req.user!, grievance.companyId, String(grievance.currentOfficerId))) return res.status(404).json({ error: 'Grievance not found.' });

  const now = await serverNow();
  const holidays = await holidaySet();
  const previousValues = Object.fromEntries(
    auditedGrievanceFields.map((field) => [field, grievance.get(field)])
  );
  let recipientIds: string[] = [String(grievance.raisedBy)];
  let actionLabel = action;

  if (action === 'acknowledge' || action === 'start_review' || action === 'request_information' || action === 'resolve') {
    if (!isOfficer(req.user!.role)) return res.status(403).json({ error: 'Only officers can perform this action.' });
    if (String(grievance.currentOfficerId) !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'This grievance is assigned to another officer.' });
    }
  }

  switch (action) {
    case 'acknowledge':
      if (grievance.status !== 'submitted' || req.user!.role !== 'officer_l1' && req.user!.role !== 'admin') {
        return res.status(409).json({ error: 'Only the assigned Level 1 officer can acknowledge a submitted grievance.' });
      }
      grievance.status = 'acknowledged';
      grievance.acknowledgementDeadlineAt = undefined;
      grievance.currentDeadlineAt = grievance.resolutionDeadlineAt ?? deadlineFromSubmission(grievance.submittedAt, 7, holidays);
      break;
    case 'start_review':
      if (!['acknowledged', 'reopened'].includes(grievance.status)
          && !(grievance.status === 'submitted' && grievance.currentLevel > 1)) {
        return res.status(409).json({ error: 'Only acknowledged, escalated, or reopened grievances can enter review.' });
      }
      grievance.status = 'under_review';
      break;
    case 'request_information':
      if (grievance.status !== 'under_review' || reply.length < 3) return res.status(409).json({ error: 'A message is required to request information during review.' });
      grievance.status = 'awaiting_contractor';
      grievance.pausedAt = now;
      actionLabel = 'requested_information';
      break;
    case 'contractor_reply':
      if (req.user!.role !== 'contractor' || grievance.status !== 'awaiting_contractor' || !grievance.pausedAt || reply.length < 2) {
        return res.status(409).json({ error: 'A contractor reply is allowed only while information is awaited.' });
      }
      if (grievance.companyId !== req.user!.companyId) return res.status(404).json({ error: 'Grievance not found.' });
      {
        const pausedDays = countPausedWorkingDays(grievance.pausedAt, now, holidays);
        grievance.pausedWorkingDays += pausedDays;
        grievance.currentDeadlineAt = addWorkingDays(grievance.currentDeadlineAt, pausedDays, holidays);
        if (grievance.resolutionDeadlineAt) grievance.resolutionDeadlineAt = addWorkingDays(grievance.resolutionDeadlineAt, pausedDays, holidays);
        if (grievance.acknowledgementDeadlineAt) grievance.acknowledgementDeadlineAt = addWorkingDays(grievance.acknowledgementDeadlineAt, pausedDays, holidays);
        grievance.status = 'under_review';
        grievance.pausedAt = undefined;
      }
      actionLabel = 'contractor_replied';
      break;
    case 'resolve':
      if (!['acknowledged', 'under_review', 'reopened'].includes(grievance.status) || reply.length < 3) {
        return res.status(409).json({ error: 'A written resolution is required for a grievance under review.' });
      }
      grievance.status = 'resolved';
      grievance.resolvedAt = now;
      grievance.currentDeadlineAt = deadlineFromSubmission(now, 10, holidays);
      grievance.reopenDeadlineAt = grievance.currentDeadlineAt;
      recipientIds = [String(grievance.raisedBy)];
      actionLabel = 'resolved';
      break;
    case 'close':
      if (req.user!.role !== 'contractor' || grievance.companyId !== req.user!.companyId || grievance.status !== 'resolved') {
        return res.status(409).json({ error: 'Only the owning contractor can accept a resolved grievance.' });
      }
      if (grievance.reopenDeadlineAt && now > grievance.reopenDeadlineAt) return res.status(409).json({ error: 'The 10-working-day dispute window has expired.' });
      grievance.status = 'closed';
      grievance.closedAt = now;
      actionLabel = 'accepted_and_closed';
      break;
    case 'reopen':
      if (req.user!.role !== 'contractor' || grievance.companyId !== req.user!.companyId || grievance.status !== 'resolved') {
        return res.status(409).json({ error: 'Only the owning contractor can dispute a resolved grievance.' });
      }
      if (grievance.reopenDeadlineAt && now > grievance.reopenDeadlineAt) return res.status(409).json({ error: 'The 10-working-day dispute window has expired.' });
      if (reply.length < 3) return res.status(400).json({ error: 'Explain why you dispute the resolution.' });
      grievance.status = 'reopened';
      grievance.reopenedAt = now;
      grievance.currentDeadlineAt = deadlineFromSubmission(now, 7, holidays);
      actionLabel = 'reopened';
      break;
    default:
      return res.status(400).json({ error: 'Unsupported grievance action.' });
  }

  if (reply && ['requested_information', 'contractor_replied', 'resolved', 'reopened'].includes(actionLabel)) {
    grievance.publicMessages.push({
      text: reply,
      authorId: new mongoose.Types.ObjectId(req.user!.id),
      authorName: req.user!.name,
      authorRole: req.user!.role,
      createdAt: now
    } as never);
  } else if (reply) {
    grievance.internalNotes.push({
      text: reply,
      authorId: new mongoose.Types.ObjectId(req.user!.id),
      authorName: req.user!.name,
      createdAt: now,
      attachments: []
    } as never);
  }
  await grievance.save();
  const auditEvents = [
    recordGrievanceChanges(grievance, previousValues, req.user!, actionLabel, now)
  ];
  if (reply && ['requested_information', 'contractor_replied', 'resolved', 'reopened'].includes(actionLabel)) {
    auditEvents.push(recordAudit(
      grievance._id,
      req.user!,
      actionLabel,
      'publicMessages',
      null,
      reply,
      now
    ));
  }
  await Promise.all([
    ...auditEvents,
    notify(recipientIds, grievance._id, `Grievance ${actionLabel.replaceAll('_', ' ')}`, `${grievance.grievanceNumber} is now ${grievance.status.replaceAll('_', ' ')}.`)
  ]);
  return res.json({ grievance: toClientGrievance(grievance.toObject(), req.user!) });
}));

app.post('/api/grievances/:id/internal-notes', requireAuth, requireRole('officer_l1', 'officer_l2', 'officer_l3', 'admin'), upload.array('attachments', 5), route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid grievance id.' });
  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  if (text.length < 2) return res.status(400).json({ error: 'Internal note text is required.' });
  const grievance = await Grievance.findById(req.params.id);
  if (!grievance) return res.status(404).json({ error: 'Grievance not found.' });
  if (!canAccessGrievance(req.user!, grievance.companyId, String(grievance.currentOfficerId))) return res.status(404).json({ error: 'Grievance not found.' });
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  grievance.internalNotes.push({
    text,
    authorId: new mongoose.Types.ObjectId(req.user!.id),
    authorName: req.user!.name,
    createdAt: await serverNow(),
    attachments: files.map((file) => safeAttachment(file, req.user!))
  } as never);
  await grievance.save();
  const at = await serverNow();
  await Promise.all([
    recordAudit(grievance._id, req.user!, 'internal_note_added', 'internalNotes', null, text, at),
    ...(files.length > 0 ? [recordAudit(
      grievance._id,
      req.user!,
      'internal_note_added',
      'internalNotes',
      null,
      files.map((file) => path.basename(file.originalname)),
      at
    )] : [])
  ]);
  return res.status(201).json({ grievance: toClientGrievance(grievance.toObject(), req.user!) });
}));

app.get('/api/grievances/:id/internal-notes/:noteId/attachments/:attachmentId', requireAuth, requireRole('officer_l1', 'officer_l2', 'officer_l3', 'admin'), route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid grievance id.' });
  const grievance = await Grievance.findById(req.params.id).lean();
  if (!grievance || !canAccessGrievance(req.user!, grievance.companyId, String(grievance.currentOfficerId))) {
    return res.status(404).json({ error: 'Attachment not found.' });
  }
  const note = grievance.internalNotes.find((item) => String(item._id) === req.params.noteId);
  const attachment = note?.attachments.find((item) => String(item._id) === req.params.attachmentId);
  if (!attachment) return res.status(404).json({ error: 'Attachment not found.' });
  return res.download(path.join(uploadDirectory, path.basename(attachment.filename)), path.basename(attachment.originalName));
}));

app.post('/api/grievances/:id/attachments', requireAuth, upload.array('attachments', 5), route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid grievance id.' });
  const grievance = await Grievance.findById(req.params.id);
  if (!grievance || !canAccessGrievance(req.user!, grievance.companyId, String(grievance.currentOfficerId))) return res.status(404).json({ error: 'Grievance not found.' });
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const previousCount = grievance.attachments.length;
  grievance.attachments.push(...files.map((file) => safeAttachment(file, req.user!)) as never[]);
  await grievance.save();
  if (files.length > 0) {
    await recordAudit(
      grievance._id,
      req.user!,
      'attachment_added',
      'attachments',
      previousCount,
      files.map((file) => path.basename(file.originalname)),
      await serverNow()
    );
  }
  return res.status(201).json({ attachments: grievance.attachments });
}));

app.get('/api/grievances/:id/attachments/:attachmentId', requireAuth, route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid grievance id.' });
  const grievance = await Grievance.findById(req.params.id).lean();
  if (!grievance || !canAccessGrievance(req.user!, grievance.companyId, String(grievance.currentOfficerId))) return res.status(404).json({ error: 'Attachment not found.' });
  const attachment = grievance.attachments.find((item) => String(item._id) === req.params.attachmentId);
  if (!attachment) return res.status(404).json({ error: 'Attachment not found.' });
  return res.download(path.join(uploadDirectory, path.basename(attachment.filename)), path.basename(attachment.originalName));
}));

app.get('/api/grievances/:id/history', requireAuth, route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid grievance id.' });
  const grievance = await Grievance.findById(req.params.id).select('companyId currentOfficerId').lean();
  if (!grievance || !canAccessGrievance(req.user!, grievance.companyId, String(grievance.currentOfficerId))) return res.status(404).json({ error: 'Grievance not found.' });
  const historyQuery = AuditEvent.find({ grievanceId: req.params.id, ...visibleAuditFilter(req.user!) }).sort({ at: 1 });
  if (!isOfficer(req.user!.role)) historyQuery.select('-actorId');
  const history = await historyQuery.lean();
  return res.json({ history });
}));

app.get('/api/notifications', requireAuth, route(async (req, res) => {
  const notifications = await Notification.find({ recipientId: req.user!.id, channel: 'in_app' }).sort({ createdAt: -1 }).limit(100).lean();
  return res.json({ notifications });
}));

app.patch('/api/notifications/:id/read', requireAuth, route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid notification id.' });
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipientId: req.user!.id, readAt: null },
    { $set: { readAt: await serverNow() } },
    { new: true }
  ).lean();
  if (!notification) return res.status(404).json({ error: 'Unread notification not found.' });
  return res.json({ notification });
}));

app.get('/api/dashboard', requireAuth, requireRole('officer_l1', 'officer_l2', 'officer_l3', 'admin'), route(async (req, res) => {
  const filter = req.user!.role === 'admin' ? {} : { currentOfficerId: req.user!.id };
  const grievances = await Grievance.find(filter).lean();
  const holidays = await holidaySet();
  const now = await serverNow();
  const open = grievances.filter((item) => !['resolved', 'closed', 'breached'].includes(item.status));
  const overdue = open.filter((item) => item.status !== 'awaiting_contractor' && item.currentDeadlineAt <= now).length;
  const byLevel = [1, 2, 3].map((level) => ({ name: `Level ${level}`, value: open.filter((item) => item.currentLevel === level).length }));
  const byCategory = categories.map((category) => ({
    name: category.replaceAll('_', ' '),
    count: open.filter((item) => item.category === category).length
  }));
  const ageing = [
    { name: '0–7 days', min: 0, max: 7 },
    { name: '8–15 days', min: 8, max: 15 },
    { name: '16–30 days', min: 16, max: 30 },
    { name: 'Over 30 days', min: 31, max: Number.POSITIVE_INFINITY }
  ].map((bucket) => ({
    name: bucket.name,
    count: open.filter((item) => {
      const age = workingDaysBetween(item.submittedAt, now, holidays);
      return age >= bucket.min && age <= bucket.max;
    }).length
  }));
  const firstMonth = DateTime.fromJSDate(now, { zone: TIME_ZONE }).startOf('month').minus({ months: 3 });
  const activity = Array.from({ length: 4 }, (_, index) => {
    const monthStart = firstMonth.plus({ months: index });
    const nextMonth = monthStart.plus({ months: 1 });
    const start = monthStart.toMillis();
    const end = nextMonth.toMillis();
    return {
      month: monthStart.toFormat('LLL'),
      submitted: grievances.filter((item) => {
        const time = DateTime.fromJSDate(item.submittedAt, { zone: TIME_ZONE }).toMillis();
        return time >= start && time < end;
      }).length,
      resolved: grievances.filter((item) => {
        if (!item.resolvedAt) return false;
        const time = DateTime.fromJSDate(item.resolvedAt, { zone: TIME_ZONE }).toMillis();
        return time >= start && time < end;
      }).length
    };
  });
  const officers = [...new Set(grievances.map((item) => String(item.currentOfficerId)))];
  const officerUsers = await User.find({ _id: { $in: officers } }).select('name').lean();
  const officerNames = new Map(officerUsers.map((officer) => [String(officer._id), officer.name]));
  const breachRate = officers.map((officerId) => {
    const assigned = grievances.filter((item) => String(item.currentOfficerId) === officerId);
    const breached = assigned.filter((item) => item.status === 'breached').length;
    return { officerId, name: officerNames.get(officerId) ?? 'Officer', rate: assigned.length === 0 ? 0 : Math.round((breached / assigned.length) * 100) };
  });
  const resolved = grievances.filter((item) => item.resolvedAt);
  const averageResolutionWorkingDays = resolved.length === 0 ? 0 : Math.round(
    resolved.reduce((total, item) => total + workingDaysBetween(item.submittedAt, item.resolvedAt!, holidays), 0) / resolved.length * 10
  ) / 10;
  return res.json({ openTotal: open.length, overdue, byLevel, byCategory, ageing, activity, breachRate, averageResolutionWorkingDays });
}));

app.get('/api/admin/holidays', requireAuth, requireRole('admin'), route(async (_req, res) => {
  const holidays = await Holiday.find({}).sort({ date: 1 }).lean();
  return res.json({ holidays });
}));

app.post('/api/admin/holidays', requireAuth, requireRole('admin'), route(async (req, res) => {
  const { date, name } = req.body as { date?: unknown; name?: unknown };
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof name !== 'string' || name.trim().length < 2) {
    return res.status(400).json({ error: 'Provide a valid YYYY-MM-DD date and holiday name.' });
  }
  const holiday = await Holiday.findOneAndUpdate({ date }, { $set: { date, name: name.trim() } }, { upsert: true, new: true });
  return res.status(201).json({ holiday });
}));

app.delete('/api/admin/holidays/:id', requireAuth, requireRole('admin'), route(async (req, res) => {
  if (!requireObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid holiday id.' });
  const result = await Holiday.findByIdAndDelete(req.params.id);
  if (!result) return res.status(404).json({ error: 'Holiday not found.' });
  return res.status(204).send();
}));

app.get('/api/admin/routing', requireAuth, requireRole('admin'), route(async (_req, res) => {
  const routing = await Routing.find({}).populate('level1OfficerId level2OfficerId level3OfficerId', 'name email role').lean();
  return res.json({ routing });
}));

app.put('/api/admin/routing', requireAuth, requireRole('admin'), route(async (req, res) => {
  const { packageId, category, level1OfficerId, level2OfficerId, level3OfficerId } = req.body as Record<string, unknown>;
  const ids = [level1OfficerId, level2OfficerId, level3OfficerId];
  if (typeof packageId !== 'string' || typeof category !== 'string' || !categories.includes(category as Category)
      || ids.some((id) => typeof id !== 'string' || !requireObjectId(id))) {
    return res.status(400).json({ error: 'Provide a package, category, and valid officer ids for all three levels.' });
  }
  const [level1, level2, level3] = await Promise.all(ids.map((id) => User.findById(id).lean()));
  if (level1?.role !== 'officer_l1' || level2?.role !== 'officer_l2' || level3?.role !== 'officer_l3') {
    return res.status(422).json({ error: 'Each routing level must reference an active officer with the matching role.' });
  }
  const routing = await Routing.findOneAndUpdate(
    { packageId, category },
    { $set: { packageId, category, level1OfficerId, level2OfficerId, level3OfficerId } },
    { upsert: true, new: true, runValidators: true }
  ).lean();
  return res.json({ routing });
}));

app.get('/api/admin/users', requireAuth, requireRole('admin'), route(async (_req, res) => {
  const users = await User.find({}).select('-passwordHash').sort({ name: 1 }).lean();
  return res.json({ users });
}));

app.get('/api/admin/packages', requireAuth, requireRole('admin'), route(async (_req, res) => {
  const packages = await ProjectPackage.find({}).sort({ packageId: 1 }).lean();
  return res.json({ packages });
}));

app.post('/api/admin/packages', requireAuth, requireRole('admin'), route(async (req, res) => {
  const { packageId, name, contractorCompanyId } = req.body as Record<string, unknown>;
  if (typeof packageId !== 'string' || packageId.trim().length < 2
      || typeof name !== 'string' || name.trim().length < 2
      || typeof contractorCompanyId !== 'string' || contractorCompanyId.trim().length < 2) {
    return res.status(400).json({ error: 'Package id, name, and contractor company id are required.' });
  }
  const projectPackage = await ProjectPackage.findOneAndUpdate(
    { packageId: packageId.trim() },
    { $set: { packageId: packageId.trim(), name: name.trim(), contractorCompanyId: contractorCompanyId.trim(), active: true } },
    { upsert: true, new: true, runValidators: true }
  );
  return res.status(201).json({ package: projectPackage });
}));

app.post('/api/admin/users', requireAuth, requireRole('admin'), route(async (req, res) => {
  const { name, email, password, role, companyId, packageIds } = req.body as Record<string, unknown>;
  if (typeof name !== 'string' || name.trim().length < 2 || typeof email !== 'string'
      || typeof password !== 'string' || password.length < 10 || typeof role !== 'string'
      || !['contractor', 'officer_l1', 'officer_l2', 'officer_l3', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Provide a name, valid email, password with at least 10 characters, and valid role.' });
  }
  if (role === 'contractor' && (typeof companyId !== 'string' || !Array.isArray(packageIds) || packageIds.some((id) => typeof id !== 'string'))) {
    return res.status(400).json({ error: 'Contractors require a company id and package assignments.' });
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash,
    role,
    companyId: typeof companyId === 'string' ? companyId : undefined,
    packageIds: Array.isArray(packageIds) ? packageIds : []
  });
  return res.status(201).json({ user: serializeUser(user) });
}));

app.get('/api/admin/test-clock', requireAuth, requireRole('admin'), route(async (_req, res) => {
  if (process.env.ENABLE_TEST_CLOCK !== 'true' || process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Test clock is disabled.' });
  }
  const value = await Setting.findOne({ key: 'testClock' }).lean();
  return res.json({ now: value?.value instanceof Date ? value.value : new Date() });
}));

app.put('/api/admin/test-clock', requireAuth, requireRole('admin'), route(async (req, res) => {
  if (process.env.ENABLE_TEST_CLOCK !== 'true' || process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Test clock is disabled.' });
  }
  const { now } = req.body as { now?: unknown };
  if (typeof now !== 'string' || Number.isNaN(Date.parse(now))) return res.status(400).json({ error: 'Provide a valid ISO-8601 timestamp.' });
  const updated = await Setting.findOneAndUpdate(
    { key: 'testClock' },
    { $set: { key: 'testClock', value: new Date(now) } },
    { upsert: true, new: true }
  ).lean();
  return res.json({ now: updated?.value });
}));

app.delete('/api/admin/test-clock', requireAuth, requireRole('admin'), route(async (_req, res) => {
  if (process.env.ENABLE_TEST_CLOCK !== 'true' || process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Test clock is disabled.' });
  }
  await Setting.deleteOne({ key: 'testClock' });
  return res.status(204).send();
}));

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof mongoose.Error.MongooseServerSelectionError
      || error instanceof mongoose.mongo.MongoNetworkError
      || error instanceof mongoose.mongo.MongoServerSelectionError) {
    return res.status(503).json({ error: databaseUnavailableMessage });
  }
  if (error instanceof multer.MulterError) {
    return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Attachments must be 10 MB or smaller.' : error.message });
  }
  if (error instanceof Error && error.message.startsWith('Only JPEG')) return res.status(400).json({ error: error.message });
  if (error instanceof mongoose.Error.ValidationError) return res.status(400).json({ error: 'The supplied data is invalid.', details: error.message });
  if (error instanceof mongoose.Error) return res.status(400).json({ error: 'Database validation failed.', details: error.message });
  console.error(error);
  return res.status(500).json({ error: 'Unexpected server error.' });
});

export { app };
