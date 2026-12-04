import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import { deadlineFromSubmission, TIME_ZONE } from './calendar.js';
import { serverNow } from './clock.js';
import { AuditEvent, Grievance, Holiday, ProjectPackage, Routing, User, categories, type Category, type GrievanceStatus } from './models.js';

const demoPassword = process.env.DEMO_PASSWORD ?? 'RoadDemo2026!';

type DemoCase = {
  suffix: string;
  companyId: string;
  contractorEmail: string;
  packageId: string;
  category: Category;
  subject: string;
  description: string;
  relatedReference: string;
  amountInvolved: number;
  status: GrievanceStatus;
  currentLevel: 1 | 2 | 3;
  submittedDaysAgo: number;
  resolutionDaysAgo?: number;
  paused?: boolean;
  internalNote?: string;
  publicReply?: string;
};

const demoCases: DemoCase[] = [
  {
    suffix: 'DEMO01',
    companyId: 'company-alpha',
    contractorEmail: 'contractor@rodic.demo',
    packageId: 'PKG-01',
    category: 'payment_delay',
    subject: 'Running bill 104 payment delayed',
    description: 'Our certified running bill 104 has been pending. Please confirm the release schedule.',
    relatedReference: 'RB-104',
    amountInvolved: 1850000,
    status: 'submitted',
    currentLevel: 1,
    submittedDaysAgo: 0
  },
  {
    suffix: 'DEMO02',
    companyId: 'company-alpha',
    contractorEmail: 'contractor@rodic.demo',
    packageId: 'PKG-01',
    category: 'rfi_inspection_delay',
    subject: 'Inspection request awaiting response',
    description: 'The site inspection request for the north retaining wall is awaiting confirmation.',
    relatedReference: 'RFI-218',
    amountInvolved: 0,
    status: 'acknowledged',
    currentLevel: 1,
    submittedDaysAgo: 1,
    internalNote: 'Asked the site team to confirm the proposed inspection slot.'
  },
  {
    suffix: 'DEMO03',
    companyId: 'company-alpha',
    contractorEmail: 'contractor@rodic.demo',
    packageId: 'PKG-01',
    category: 'drawing_approval_delay',
    subject: 'Revised culvert drawing approval',
    description: 'The revised culvert drawing is required before reinforcement work can proceed.',
    relatedReference: 'DRG-CV-033',
    amountInvolved: 420000,
    status: 'under_review',
    currentLevel: 1,
    submittedDaysAgo: 3,
    internalNote: 'Engineering review is in progress; checking the updated load calculations.'
  },
  {
    suffix: 'DEMO04',
    companyId: 'company-alpha',
    contractorEmail: 'contractor@rodic.demo',
    packageId: 'PKG-01',
    category: 'land_site_hindrance',
    subject: 'Access to chainage 4+200 blocked',
    description: 'A pending site handover is preventing the contractor from reaching the work area.',
    relatedReference: 'SITE-4200',
    amountInvolved: 760000,
    status: 'awaiting_contractor',
    currentLevel: 1,
    submittedDaysAgo: 4,
    paused: true,
    publicReply: 'Please share the latest joint site survey and obstruction photographs.'
  },
  {
    suffix: 'DEMO05',
    companyId: 'company-beta',
    contractorEmail: 'other-contractor@rodic.demo',
    packageId: 'PKG-02',
    category: 'utility_shifting',
    subject: 'Utility relocation approval pending',
    description: 'The utility relocation approval is holding up drainage work on the east bypass.',
    relatedReference: 'UTL-089',
    amountInvolved: 2300000,
    status: 'submitted',
    currentLevel: 2,
    submittedDaysAgo: 8
  },
  {
    suffix: 'DEMO06',
    companyId: 'company-beta',
    contractorEmail: 'other-contractor@rodic.demo',
    packageId: 'PKG-02',
    category: 'extension_of_time',
    subject: 'Extension of time assessment',
    description: 'Requesting review of the extension claim following delayed access to the site.',
    relatedReference: 'EOT-014',
    amountInvolved: 5100000,
    status: 'under_review',
    currentLevel: 3,
    submittedDaysAgo: 14,
    internalNote: 'Level 3 review requested; compare the site diary against the approved programme.'
  },
  {
    suffix: 'DEMO07',
    companyId: 'company-alpha',
    contractorEmail: 'contractor@rodic.demo',
    packageId: 'PKG-01',
    category: 'other',
    subject: 'Safety barrier replacement request',
    description: 'Damaged temporary safety barriers need replacement before the next work shift.',
    relatedReference: 'SAFE-052',
    amountInvolved: 68000,
    status: 'resolved',
    currentLevel: 1,
    submittedDaysAgo: 9,
    resolutionDaysAgo: 1,
    publicReply: 'Replacement barriers have been arranged and the site team has confirmed delivery.'
  },
  {
    suffix: 'DEMO08',
    companyId: 'company-beta',
    contractorEmail: 'other-contractor@rodic.demo',
    packageId: 'PKG-02',
    category: 'payment_delay',
    subject: 'Mobilisation invoice closed',
    description: 'The mobilisation invoice was reviewed and the agreed amount was released.',
    relatedReference: 'INV-007',
    amountInvolved: 920000,
    status: 'closed',
    currentLevel: 2,
    submittedDaysAgo: 28,
    resolutionDaysAgo: 16,
    publicReply: 'The payment has been received. Thank you for resolving this.'
  },
  {
    suffix: 'DEMO09',
    companyId: 'company-beta',
    contractorEmail: 'other-contractor@rodic.demo',
    packageId: 'PKG-02',
    category: 'rfi_inspection_delay',
    subject: 'Concrete inspection SLA breached',
    description: 'The inspection request remained unresolved through all escalation levels.',
    relatedReference: 'INS-301',
    amountInvolved: 310000,
    status: 'breached',
    currentLevel: 3,
    submittedDaysAgo: 24
  },
  {
    suffix: 'DEMO10',
    companyId: 'company-beta',
    contractorEmail: 'other-contractor@rodic.demo',
    packageId: 'PKG-02',
    category: 'drawing_approval_delay',
    subject: 'East bypass drainage drawing submitted',
    description: 'The updated drainage drawing has been submitted for initial review.',
    relatedReference: 'DRG-EB-118',
    amountInvolved: 275000,
    status: 'submitted',
    currentLevel: 1,
    submittedDaysAgo: 0
  }
];

export async function seedDemoData(): Promise<void> {
  const passwordHash = await bcrypt.hash(demoPassword, 12);
  const accountSpecs = [
    { email: 'admin@rodic.demo', name: 'Project Administrator', role: 'admin', companyId: undefined, packageIds: [] },
    { email: 'contractor@rodic.demo', name: 'Aarav Sharma', role: 'contractor', companyId: 'company-alpha', packageIds: ['PKG-01'] },
    { email: 'other-contractor@rodic.demo', name: 'Neha Verma', role: 'contractor', companyId: 'company-beta', packageIds: ['PKG-02'] },
    { email: 'l1@rodic.demo', name: 'Rohan Mehta', role: 'officer_l1', companyId: undefined, packageIds: ['PKG-01', 'PKG-02'] },
    { email: 'l2@rodic.demo', name: 'Ananya Rao', role: 'officer_l2', companyId: undefined, packageIds: ['PKG-01', 'PKG-02'] },
    { email: 'l3@rodic.demo', name: 'Vikram Singh', role: 'officer_l3', companyId: undefined, packageIds: ['PKG-01', 'PKG-02'] }
  ] as const;
  const users = new Map<string, mongoose.Types.ObjectId>();
  for (const spec of accountSpecs) {
    const user = await User.findOneAndUpdate(
      { email: spec.email },
      { $set: { ...spec, passwordHash, active: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    users.set(spec.email, user._id);
  }

  await ProjectPackage.findOneAndUpdate(
    { packageId: 'PKG-01' },
    { $set: { packageId: 'PKG-01', name: 'North Link Road', contractorCompanyId: 'company-alpha', active: true } },
    { upsert: true, new: true }
  );
  await ProjectPackage.findOneAndUpdate(
    { packageId: 'PKG-02' },
    { $set: { packageId: 'PKG-02', name: 'East Bypass', contractorCompanyId: 'company-beta', active: true } },
    { upsert: true, new: true }
  );

  const officers = [
    { role: 'officer_l1', email: 'l1@rodic.demo' },
    { role: 'officer_l2', email: 'l2@rodic.demo' },
    { role: 'officer_l3', email: 'l3@rodic.demo' }
  ] as const;
  for (const packageId of ['PKG-01', 'PKG-02']) {
    for (const category of categories) {
      await Routing.findOneAndUpdate(
        { packageId, category },
        {
          $set: {
            packageId,
            category,
            level1OfficerId: users.get(officers[0].email),
            level2OfficerId: users.get(officers[1].email),
            level3OfficerId: users.get(officers[2].email)
          }
        },
        { upsert: true, new: true }
      );
    }
  }

  await Holiday.findOneAndUpdate(
    { date: '2026-12-07' },
    { $set: { date: '2026-12-07', name: 'Demo Monday holiday' } },
    { upsert: true, new: true }
  );

  const now = await serverNow();
  const localNow = DateTime.fromJSDate(now, { zone: TIME_ZONE });
  const year = localNow.toFormat('yyyy');
  const holidayDates = new Set((await Holiday.find({}, { date: 1, _id: 0 }).lean()).map((item) => item.date));
  const officerIds = {
    level1: users.get('l1@rodic.demo'),
    level2: users.get('l2@rodic.demo'),
    level3: users.get('l3@rodic.demo')
  };
  if (!officerIds.level1 || !officerIds.level2 || !officerIds.level3) {
    throw new Error('Demo officer accounts could not be loaded.');
  }

  for (const sample of demoCases) {
    const routing = await Routing.findOne({ packageId: sample.packageId, category: sample.category }).lean();
    const raisedBy = users.get(sample.contractorEmail);
    if (!routing || !raisedBy) {
      throw new Error(`Demo routing or contractor is missing for ${sample.suffix}.`);
    }

    const submittedAt = localNow.minus({ days: sample.submittedDaysAgo }).toJSDate();
    const originalDeadlineAt = deadlineFromSubmission(submittedAt, 2, holidayDates);
    const resolutionDeadlineAt = deadlineFromSubmission(submittedAt, 7, holidayDates);
    const resolvedAt = sample.resolutionDaysAgo === undefined
      ? undefined
      : localNow.minus({ days: sample.resolutionDaysAgo }).toJSDate();
    const reopenDeadlineAt = resolvedAt ? deadlineFromSubmission(resolvedAt, 10, holidayDates) : undefined;
    const currentOfficerId = sample.currentLevel === 1
      ? officerIds.level1
      : sample.currentLevel === 2 ? officerIds.level2 : officerIds.level3;
    const currentDeadlineAt = sample.status === 'submitted' && sample.currentLevel === 1
      ? originalDeadlineAt
      : sample.status === 'resolved' || sample.status === 'closed'
        ? reopenDeadlineAt
        : sample.status === 'breached'
          ? localNow.minus({ days: 1 }).toJSDate()
          : sample.currentLevel === 1
            ? resolutionDeadlineAt
            : deadlineFromSubmission(now, 5, holidayDates);
    const actorName = sample.contractorEmail === 'contractor@rodic.demo' ? 'Aarav Sharma' : 'Neha Verma';
    const internalNotes = sample.internalNote
      ? [{
          text: sample.internalNote,
          authorId: officerIds.level1,
          authorName: 'Rohan Mehta',
          createdAt: localNow.minus({ days: 1 }).toJSDate(),
          attachments: []
        }]
      : [];
    const publicMessages = sample.publicReply
      ? [{
          text: sample.publicReply,
          authorId: sample.status === 'awaiting_contractor' ? officerIds.level1 : currentOfficerId,
          authorName: sample.status === 'awaiting_contractor' ? 'Rohan Mehta' : 'Rohan Mehta',
          authorRole: 'officer_l1',
          createdAt: localNow.minus({ hours: 2 }).toJSDate()
        }]
      : [];
    if (sample.status === 'awaiting_contractor' && sample.paused) {
      publicMessages.push({
        text: 'We are checking the site details and will send the requested information shortly.',
        authorId: raisedBy,
        authorName: actorName,
        authorRole: 'contractor',
        createdAt: localNow.minus({ hours: 1 }).toJSDate()
      });
    }

    const grievanceNumber = `GRV-${year}-${sample.suffix}`;
    const upsert = await Grievance.updateOne(
      { grievanceNumber },
      {
        $setOnInsert: {
          grievanceNumber,
          companyId: sample.companyId,
          raisedBy,
          packageId: sample.packageId,
          category: sample.category,
          subject: sample.subject,
          description: sample.description,
          amountInvolved: sample.amountInvolved,
          relatedReference: sample.relatedReference,
          internalNotes,
          publicMessages,
          status: sample.status,
          currentLevel: sample.currentLevel,
          currentOfficerId,
          routingSnapshot: {
            level1OfficerId: routing.level1OfficerId,
            level2OfficerId: routing.level2OfficerId,
            level3OfficerId: routing.level3OfficerId
          },
          submittedAt,
          originalDeadlineAt,
          currentDeadlineAt,
          acknowledgementDeadlineAt: sample.status === 'submitted' && sample.currentLevel === 1 ? originalDeadlineAt : undefined,
          resolutionDeadlineAt,
          pausedAt: sample.paused ? localNow.minus({ days: 1 }).toJSDate() : undefined,
          resolvedAt,
          closedAt: sample.status === 'closed' ? localNow.minus({ days: 10 }).toJSDate() : undefined,
          reopenDeadlineAt,
          escalationCount: sample.currentLevel - 1
        }
      },
      { upsert: true }
    );

    if (upsert.upsertedCount > 0) {
      const grievance = await Grievance.findOne({ grievanceNumber }).select('_id').lean();
      if (!grievance) throw new Error(`Seeded grievance ${grievanceNumber} could not be loaded.`);
      await AuditEvent.create({
        grievanceId: grievance._id,
        actorId: raisedBy,
        actorName,
        action: 'submitted',
        field: 'status',
        oldValue: null,
        newValue: 'submitted',
        at: submittedAt
      });
      if (sample.currentLevel > 1) {
        await AuditEvent.create({
          grievanceId: grievance._id,
          actorId: currentOfficerId,
          actorName: 'System',
          action: 'escalated',
          field: 'currentLevel',
          oldValue: sample.currentLevel - 1,
          newValue: sample.currentLevel,
          at: localNow.minus({ hours: 3 }).toJSDate()
        });
      }
      if (sample.status !== 'submitted') {
        await AuditEvent.create({
          grievanceId: grievance._id,
          actorId: currentOfficerId,
          actorName: 'Rohan Mehta',
          action: sample.status,
          field: 'status',
          oldValue: 'submitted',
          newValue: sample.status,
          at: localNow.minus({ hours: 2 }).toJSDate()
        });
      }
    }
  }
  console.log('Demo data is ready.');
}
