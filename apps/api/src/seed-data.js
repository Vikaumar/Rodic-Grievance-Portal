import bcrypt from "bcryptjs";
import { DateTime } from "luxon";
import { deadlineFromSubmission, TIME_ZONE } from "./calendar.js";
import { serverNow } from "./clock.js";
import { AuditEvent, Grievance, Holiday, ProjectPackage, Routing, User, categories } from "./models.js";
const demoPassword = process.env.DEMO_PASSWORD ?? "RoadDemo2026!";
const demoCases = [
  {
    suffix: "DEMO01",
    companyId: "company-alpha",
    contractorEmail: "contractor@rodic.demo",
    packageId: "PKG-01",
    category: "payment_delay",
    subject: "Running bill 104 payment delayed",
    description: "Our certified running bill 104 has been pending. Please confirm the release schedule.",
    relatedReference: "RB-104",
    amountInvolved: 185e4,
    status: "submitted",
    currentLevel: 1,
    submittedDaysAgo: 0
  },
  {
    suffix: "DEMO02",
    companyId: "company-alpha",
    contractorEmail: "contractor@rodic.demo",
    packageId: "PKG-01",
    category: "rfi_inspection_delay",
    subject: "Inspection request awaiting response",
    description: "The site inspection request for the north retaining wall is awaiting confirmation.",
    relatedReference: "RFI-218",
    amountInvolved: 0,
    status: "acknowledged",
    currentLevel: 1,
    submittedDaysAgo: 1,
    internalNote: "Asked the site team to confirm the proposed inspection slot."
  },
  {
    suffix: "DEMO03",
    companyId: "company-alpha",
    contractorEmail: "contractor@rodic.demo",
    packageId: "PKG-01",
    category: "drawing_approval_delay",
    subject: "Revised culvert drawing approval",
    description: "The revised culvert drawing is required before reinforcement work can proceed.",
    relatedReference: "DRG-CV-033",
    amountInvolved: 42e4,
    status: "under_review",
    currentLevel: 1,
    submittedDaysAgo: 3,
    internalNote: "Engineering review is in progress; checking the updated load calculations."
  },
  {
    suffix: "DEMO04",
    companyId: "company-alpha",
    contractorEmail: "contractor@rodic.demo",
    packageId: "PKG-01",
    category: "land_site_hindrance",
    subject: "Access to chainage 4+200 blocked",
    description: "A pending site handover is preventing the contractor from reaching the work area.",
    relatedReference: "SITE-4200",
    amountInvolved: 76e4,
    status: "awaiting_contractor",
    currentLevel: 1,
    submittedDaysAgo: 4,
    paused: true,
    publicReply: "Please share the latest joint site survey and obstruction photographs."
  },
  {
    suffix: "DEMO05",
    companyId: "company-beta",
    contractorEmail: "other-contractor@rodic.demo",
    packageId: "PKG-02",
    category: "utility_shifting",
    subject: "Utility relocation approval pending",
    description: "The utility relocation approval is holding up drainage work on the east bypass.",
    relatedReference: "UTL-089",
    amountInvolved: 23e5,
    status: "submitted",
    currentLevel: 2,
    submittedDaysAgo: 8
  },
  {
    suffix: "DEMO06",
    companyId: "company-beta",
    contractorEmail: "other-contractor@rodic.demo",
    packageId: "PKG-02",
    category: "extension_of_time",
    subject: "Extension of time assessment",
    description: "Requesting review of the extension claim following delayed access to the site.",
    relatedReference: "EOT-014",
    amountInvolved: 51e5,
    status: "under_review",
    currentLevel: 3,
    submittedDaysAgo: 14,
    internalNote: "Level 3 review requested; compare the site diary against the approved programme."
  },
  {
    suffix: "DEMO07",
    companyId: "company-alpha",
    contractorEmail: "contractor@rodic.demo",
    packageId: "PKG-01",
    category: "other",
    subject: "Safety barrier replacement request",
    description: "Damaged temporary safety barriers need replacement before the next work shift.",
    relatedReference: "SAFE-052",
    amountInvolved: 68e3,
    status: "resolved",
    currentLevel: 1,
    submittedDaysAgo: 9,
    resolutionDaysAgo: 1,
    publicReply: "Replacement barriers have been arranged and the site team has confirmed delivery."
  },
  {
    suffix: "DEMO08",
    companyId: "company-beta",
    contractorEmail: "other-contractor@rodic.demo",
    packageId: "PKG-02",
    category: "payment_delay",
    subject: "Mobilisation invoice closed",
    description: "The mobilisation invoice was reviewed and the agreed amount was released.",
    relatedReference: "INV-007",
    amountInvolved: 92e4,
    status: "closed",
    currentLevel: 2,
    submittedDaysAgo: 28,
    resolutionDaysAgo: 16,
    publicReply: "The payment has been received. Thank you for resolving this."
  },
  {
    suffix: "DEMO09",
    companyId: "company-beta",
    contractorEmail: "other-contractor@rodic.demo",
    packageId: "PKG-02",
    category: "rfi_inspection_delay",
    subject: "Concrete inspection SLA breached",
    description: "The inspection request remained unresolved through all escalation levels.",
    relatedReference: "INS-301",
    amountInvolved: 31e4,
    status: "breached",
    currentLevel: 3,
    submittedDaysAgo: 24
  },
  {
    suffix: "DEMO10",
    companyId: "company-beta",
    contractorEmail: "other-contractor@rodic.demo",
    packageId: "PKG-02",
    category: "drawing_approval_delay",
    subject: "East bypass drainage drawing submitted",
    description: "The updated drainage drawing has been submitted for initial review.",
    relatedReference: "DRG-EB-118",
    amountInvolved: 275e3,
    status: "submitted",
    currentLevel: 1,
    submittedDaysAgo: 0
  }
];
async function ensureDemoHandoffEvents(grievanceId, sample, routing, originalDeadlineAt, holidayDates, localNow) {
  let previousTransferAt;
  for (let fromLevel = 1; fromLevel < sample.currentLevel; fromLevel += 1) {
    const levelFilter = {
      grievanceId,
      action: "escalated",
      field: "currentLevel",
      oldValue: fromLevel,
      newValue: fromLevel + 1
    };
    const existingLevelEvent = await AuditEvent.findOne(levelFilter).sort({ at: 1 }).lean();
    const missedDeadlineAt = fromLevel === 1
      ? originalDeadlineAt
      : deadlineFromSubmission(previousTransferAt, 5, holidayDates);
    const transferAt = existingLevelEvent?.at
      ?? new Date(Math.max(
        missedDeadlineAt.getTime() + 60 * 60 * 1000,
        localNow.toJSDate().getTime() - (sample.currentLevel - fromLevel) * 3 * 60 * 60 * 1000
      ));
    const fromOfficerId = routing[`level${fromLevel}OfficerId`];
    const toOfficerId = routing[`level${fromLevel + 1}OfficerId`];
    const newDeadlineAt = deadlineFromSubmission(transferAt, 5, holidayDates);
    if (!existingLevelEvent) {
      await AuditEvent.create({
        grievanceId,
        actorId: toOfficerId,
        actorName: "System",
        action: "escalated",
        field: "currentLevel",
        oldValue: fromLevel,
        newValue: fromLevel + 1,
        at: transferAt
      });
    }
    const transferFilter = {
      grievanceId,
      action: "escalated",
      field: "currentOfficerId",
      oldValue: String(fromOfficerId),
      at: transferAt
    };
    if (!await AuditEvent.exists(transferFilter)) {
      await AuditEvent.create({
        ...transferFilter,
        actorId: toOfficerId,
        actorName: "System",
        newValue: String(toOfficerId),
        reason: fromLevel === 1 && sample.status === "submitted"
          ? "Level 1 acknowledgement deadline passed."
          : `Level ${fromLevel} SLA deadline passed.`,
        at: transferAt
      });
    }
    const deadlineFilter = {
      grievanceId,
      action: "escalated",
      field: "currentDeadlineAt",
      at: transferAt
    };
    if (!await AuditEvent.exists(deadlineFilter)) {
      await AuditEvent.create({
        ...deadlineFilter,
        actorId: toOfficerId,
        actorName: "System",
        oldValue: missedDeadlineAt,
        newValue: newDeadlineAt,
        at: transferAt
      });
    }
    previousTransferAt = transferAt;
  }
}
async function seedDemoData() {
  const passwordHash = await bcrypt.hash(demoPassword, 12);
  const accountSpecs = [
    { email: "admin@rodic.demo", name: "Project Administrator", role: "admin", companyId: void 0, packageIds: [] },
    { email: "contractor@rodic.demo", name: "Aarav Sharma", role: "contractor", companyId: "company-alpha", packageIds: ["PKG-01"] },
    { email: "other-contractor@rodic.demo", name: "Neha Verma", role: "contractor", companyId: "company-beta", packageIds: ["PKG-02"] },
    { email: "l1@rodic.demo", name: "Rohan Mehta", role: "officer_l1", companyId: void 0, packageIds: ["PKG-01", "PKG-02"] },
    { email: "l2@rodic.demo", name: "Ananya Rao", role: "officer_l2", companyId: void 0, packageIds: ["PKG-01", "PKG-02"] },
    { email: "l3@rodic.demo", name: "Vikram Singh", role: "officer_l3", companyId: void 0, packageIds: ["PKG-01", "PKG-02"] }
  ];
  const users = /* @__PURE__ */ new Map();
  for (const spec of accountSpecs) {
    const user = await User.findOneAndUpdate(
      { email: spec.email },
      { $set: { ...spec, passwordHash, active: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    users.set(spec.email, user._id);
  }
  await ProjectPackage.findOneAndUpdate(
    { packageId: "PKG-01" },
    { $set: { packageId: "PKG-01", name: "North Link Road", contractorCompanyId: "company-alpha", active: true } },
    { upsert: true, new: true }
  );
  await ProjectPackage.findOneAndUpdate(
    { packageId: "PKG-02" },
    { $set: { packageId: "PKG-02", name: "East Bypass", contractorCompanyId: "company-beta", active: true } },
    { upsert: true, new: true }
  );
  const officers = [
    { role: "officer_l1", email: "l1@rodic.demo" },
    { role: "officer_l2", email: "l2@rodic.demo" },
    { role: "officer_l3", email: "l3@rodic.demo" }
  ];
  for (const packageId of ["PKG-01", "PKG-02"]) {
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
    { date: "2026-12-07" },
    { $set: { date: "2026-12-07", name: "Demo Monday holiday" } },
    { upsert: true, new: true }
  );
  const now = await serverNow();
  const localNow = DateTime.fromJSDate(now, { zone: TIME_ZONE });
  const year = localNow.toFormat("yyyy");
  const holidayDates = new Set((await Holiday.find({}, { date: 1, _id: 0 }).lean()).map((item) => item.date));
  const officerIds = {
    level1: users.get("l1@rodic.demo"),
    level2: users.get("l2@rodic.demo"),
    level3: users.get("l3@rodic.demo")
  };
  if (!officerIds.level1 || !officerIds.level2 || !officerIds.level3) {
    throw new Error("Demo officer accounts could not be loaded.");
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
    const resolvedAt = sample.resolutionDaysAgo === void 0 ? void 0 : localNow.minus({ days: sample.resolutionDaysAgo }).toJSDate();
    const reopenDeadlineAt = resolvedAt ? deadlineFromSubmission(resolvedAt, 10, holidayDates) : void 0;
    const currentOfficerId = sample.currentLevel === 1 ? officerIds.level1 : sample.currentLevel === 2 ? officerIds.level2 : officerIds.level3;
    const currentDeadlineAt = sample.status === "submitted" && sample.currentLevel === 1 ? originalDeadlineAt : sample.status === "resolved" || sample.status === "closed" ? reopenDeadlineAt : sample.status === "breached" ? localNow.minus({ days: 1 }).toJSDate() : sample.currentLevel === 1 ? resolutionDeadlineAt : deadlineFromSubmission(now, 5, holidayDates);
    const actorName = sample.contractorEmail === "contractor@rodic.demo" ? "Aarav Sharma" : "Neha Verma";
    const internalNotes = sample.internalNote ? [{
      text: sample.internalNote,
      authorId: officerIds.level1,
      authorName: "Rohan Mehta",
      createdAt: localNow.minus({ days: 1 }).toJSDate(),
      attachments: []
    }] : [];
    const publicMessages = sample.publicReply ? [{
      text: sample.publicReply,
      authorId: sample.status === "awaiting_contractor" ? officerIds.level1 : currentOfficerId,
      authorName: sample.status === "awaiting_contractor" ? "Rohan Mehta" : "Rohan Mehta",
      authorRole: "officer_l1",
      createdAt: localNow.minus({ hours: 2 }).toJSDate()
    }] : [];
    if (sample.status === "awaiting_contractor" && sample.paused) {
      publicMessages.push({
        text: "We are checking the site details and will send the requested information shortly.",
        authorId: raisedBy,
        authorName: actorName,
        authorRole: "contractor",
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
          acknowledgementDeadlineAt: sample.status === "submitted" && sample.currentLevel === 1 ? originalDeadlineAt : void 0,
          resolutionDeadlineAt,
          pausedAt: sample.paused ? localNow.minus({ days: 1 }).toJSDate() : void 0,
          resolvedAt,
          closedAt: sample.status === "closed" ? localNow.minus({ days: 10 }).toJSDate() : void 0,
          reopenDeadlineAt,
          escalationCount: sample.currentLevel - 1
        }
      },
      { upsert: true }
    );
    const grievance = await Grievance.findOne({ grievanceNumber }).select("_id").lean();
    if (!grievance) throw new Error(`Seeded grievance ${grievanceNumber} could not be loaded.`);
    if (upsert.upsertedCount > 0) {
      await AuditEvent.create({
        grievanceId: grievance._id,
        actorId: raisedBy,
        actorName,
        action: "submitted",
        field: "status",
        oldValue: null,
        newValue: "submitted",
        at: submittedAt
      });
      if (sample.status !== "submitted") {
        await AuditEvent.create({
          grievanceId: grievance._id,
          actorId: currentOfficerId,
          actorName: "Rohan Mehta",
          action: sample.status,
          field: "status",
          oldValue: "submitted",
          newValue: sample.status,
          at: localNow.minus({ hours: 2 }).toJSDate()
        });
      }
    }
    await ensureDemoHandoffEvents(grievance._id, sample, routing, originalDeadlineAt, holidayDates, localNow);
  }
  console.log("Demo data is ready.");
}
export {
  seedDemoData
};
