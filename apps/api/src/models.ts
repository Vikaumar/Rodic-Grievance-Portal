import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export const roles = ['contractor', 'officer_l1', 'officer_l2', 'officer_l3', 'admin'] as const;
export type Role = (typeof roles)[number];
export const categories = [
  'payment_delay',
  'rfi_inspection_delay',
  'drawing_approval_delay',
  'land_site_hindrance',
  'utility_shifting',
  'extension_of_time',
  'other'
] as const;
export type Category = (typeof categories)[number];
export const statuses = [
  'submitted',
  'acknowledged',
  'under_review',
  'awaiting_contractor',
  'resolved',
  'closed',
  'reopened',
  'breached'
] as const;
export type GrievanceStatus = (typeof statuses)[number];

const userSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: roles, required: true },
  companyId: { type: String },
  packageIds: { type: [String], default: [] },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const routingSchema = new Schema({
  packageId: { type: String, required: true },
  category: { type: String, enum: categories, required: true },
  level1OfficerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  level2OfficerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  level3OfficerId: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });
routingSchema.index({ packageId: 1, category: 1 }, { unique: true });

const packageSchema = new Schema({
  packageId: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  contractorCompanyId: { type: String, required: true },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const attachmentSchema = new Schema({
  filename: { type: String, required: true },
  originalName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, required: true, default: Date.now }
}, { _id: true });

const internalNoteSchema = new Schema({
  text: { type: String, required: true, trim: true },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  authorName: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  attachments: { type: [attachmentSchema], default: [] }
}, { _id: true });

const publicMessageSchema = new Schema({
  text: { type: String, required: true, trim: true },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  authorName: { type: String, required: true },
  authorRole: { type: String, enum: roles, required: true },
  createdAt: { type: Date, required: true, default: Date.now }
}, { _id: true });

const grievanceSchema = new Schema({
  grievanceNumber: { type: String, required: true, unique: true },
  companyId: { type: String, required: true, index: true },
  raisedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  packageId: { type: String, required: true, index: true },
  category: { type: String, enum: categories, required: true },
  subject: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  amountInvolved: { type: Number, min: 0 },
  relatedReference: { type: String, trim: true },
  attachments: { type: [attachmentSchema], default: [] },
  internalNotes: { type: [internalNoteSchema], default: [] },
  publicMessages: { type: [publicMessageSchema], default: [] },
  linkedTo: { type: Schema.Types.ObjectId, ref: 'Grievance' },
  status: { type: String, enum: statuses, required: true, default: 'submitted', index: true },
  currentLevel: { type: Number, min: 1, max: 3, required: true, default: 1 },
  currentOfficerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  routingSnapshot: {
    level1OfficerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    level2OfficerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    level3OfficerId: { type: Schema.Types.ObjectId, ref: 'User', required: true }
  },
  submittedAt: { type: Date, required: true },
  originalDeadlineAt: { type: Date, required: true },
  currentDeadlineAt: { type: Date, required: true, index: true },
  acknowledgementDeadlineAt: { type: Date },
  resolutionDeadlineAt: { type: Date },
  pausedAt: { type: Date },
  pausedWorkingDays: { type: Number, required: true, default: 0 },
  reopenedAt: { type: Date },
  resolvedAt: { type: Date },
  closedAt: { type: Date },
  reopenDeadlineAt: { type: Date },
  escalationCount: { type: Number, required: true, default: 0 },
  lastEscalatedDeadlineAt: { type: Date }
}, { timestamps: true });

grievanceSchema.index({ companyId: 1, packageId: 1, category: 1, createdAt: -1 });

const holidaySchema = new Schema({
  date: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true }
}, { timestamps: true });

const auditSchema = new Schema({
  grievanceId: { type: Schema.Types.ObjectId, ref: 'Grievance', required: true, index: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  actorName: { type: String, required: true },
  action: { type: String, required: true },
  field: { type: String, required: true },
  oldValue: { type: Schema.Types.Mixed },
  newValue: { type: Schema.Types.Mixed },
  at: { type: Date, required: true, default: Date.now }
}, { timestamps: false, versionKey: false });

const notificationSchema = new Schema({
  recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  grievanceId: { type: Schema.Types.ObjectId, ref: 'Grievance', required: true },
  channel: { type: String, enum: ['email', 'in_app'], default: 'in_app' },
  title: { type: String, required: true },
  message: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  readAt: { type: Date }
}, { timestamps: false });

const settingSchema = new Schema({
  key: { type: String, required: true, unique: true },
  value: { type: Schema.Types.Mixed, required: true }
}, { timestamps: true });

export type UserDocument = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };
export type GrievanceDocument = InferSchemaType<typeof grievanceSchema> & { _id: mongoose.Types.ObjectId };
export const User = (mongoose.models.User ?? mongoose.model('User', userSchema)) as mongoose.Model<InferSchemaType<typeof userSchema>>;
export const Routing = (mongoose.models.Routing ?? mongoose.model('Routing', routingSchema)) as mongoose.Model<InferSchemaType<typeof routingSchema>>;
export const ProjectPackage = (mongoose.models.ProjectPackage ?? mongoose.model('ProjectPackage', packageSchema)) as mongoose.Model<InferSchemaType<typeof packageSchema>>;
export const Grievance = (mongoose.models.Grievance ?? mongoose.model('Grievance', grievanceSchema)) as mongoose.Model<InferSchemaType<typeof grievanceSchema>>;
export const Holiday = (mongoose.models.Holiday ?? mongoose.model('Holiday', holidaySchema)) as mongoose.Model<InferSchemaType<typeof holidaySchema>>;
export const AuditEvent = (mongoose.models.AuditEvent ?? mongoose.model('AuditEvent', auditSchema)) as mongoose.Model<InferSchemaType<typeof auditSchema>>;
export const Notification = (mongoose.models.Notification ?? mongoose.model('Notification', notificationSchema)) as mongoose.Model<InferSchemaType<typeof notificationSchema>>;
export const Setting = (mongoose.models.Setting ?? mongoose.model('Setting', settingSchema)) as mongoose.Model<InferSchemaType<typeof settingSchema>>;
