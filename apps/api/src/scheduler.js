import cron from "node-cron";
import mongoose from "mongoose";
import { deadlineFromSubmission } from "./calendar.js";
import { serverNow } from "./clock.js";
import { AuditEvent, Grievance, Holiday, Notification } from "./models.js";
const activeStatuses = ["submitted", "acknowledged", "under_review", "reopened"];
async function processDueGrievances() {
  const now = await serverNow();
  const holidays = new Set((await Holiday.find({}, { date: 1, _id: 0 }).lean()).map((holiday) => holiday.date));
  const candidates = await Grievance.find({
    status: { $in: activeStatuses },
    pausedAt: { $exists: false },
    currentDeadlineAt: { $lte: now }
  }).select("_id grievanceNumber status currentLevel currentOfficerId currentDeadlineAt routingSnapshot raisedBy escalationCount lastEscalatedDeadlineAt").limit(200).lean();
  let escalated = 0;
  let breached = 0;
  let autoClosed = 0;
  for (const candidate of candidates) {
    const oldLevel = candidate.currentLevel;
    if (oldLevel < 3) {
      const nextLevel = oldLevel + 1;
      const routingSnapshot = candidate.routingSnapshot;
      if (!routingSnapshot) throw new Error(`Grievance ${candidate.grievanceNumber} has no routing snapshot.`);
      const nextOfficer = routingSnapshot[`level${nextLevel}OfficerId`];
      const nextDeadline = deadlineFromSubmission(now, 5, holidays);
      const reason = oldLevel === 1 && candidate.status === "submitted"
        ? "Level 1 acknowledgement deadline passed."
        : `Level ${oldLevel} SLA deadline passed.`;
      const updated = await Grievance.findOneAndUpdate(
        {
          _id: candidate._id,
          currentLevel: oldLevel,
          currentDeadlineAt: candidate.currentDeadlineAt,
          status: candidate.status,
          pausedAt: { $exists: false }
        },
        {
          $set: {
            currentLevel: nextLevel,
            currentOfficerId: nextOfficer,
            currentDeadlineAt: nextDeadline,
            lastEscalatedDeadlineAt: now
          },
          $inc: { escalationCount: 1 }
        },
        { new: true }
      );
      if (!updated) continue;
      escalated += 1;
      await Promise.all([
        ...[
          ["currentLevel", oldLevel, nextLevel],
          ["currentOfficerId", String(candidate.currentOfficerId), String(nextOfficer)],
          ["currentDeadlineAt", candidate.currentDeadlineAt, nextDeadline],
          ["escalationCount", candidate.escalationCount ?? 0, (candidate.escalationCount ?? 0) + 1],
          ["lastEscalatedDeadlineAt", candidate.lastEscalatedDeadlineAt ?? null, now]
        ].map(([field, oldValue, newValue]) => AuditEvent.create({
          grievanceId: updated._id,
          actorId: new mongoose.Types.ObjectId(String(updated.currentOfficerId)),
          actorName: "System",
          action: "escalated",
          field: String(field),
          oldValue,
          newValue,
          ...(String(field) === "currentOfficerId" ? { reason } : {}),
          at: now
        })),
        Notification.insertMany(["in_app", "email"].flatMap((channel) => [
          {
            recipientId: nextOfficer,
            grievanceId: updated._id,
            channel,
            title: `Grievance escalated to Level ${nextLevel}`,
            message: `${updated.grievanceNumber} requires your attention.`
          },
          {
            recipientId: updated.raisedBy,
            grievanceId: updated._id,
            channel,
            title: "Grievance escalated",
            message: `${updated.grievanceNumber} has been escalated to Level ${nextLevel}.`
          }
        ]))
      ]);
    } else {
      const updated = await Grievance.findOneAndUpdate(
        {
          _id: candidate._id,
          currentLevel: 3,
          currentDeadlineAt: candidate.currentDeadlineAt,
          status: candidate.status,
          pausedAt: { $exists: false }
        },
        { $set: { status: "breached" }, $inc: { escalationCount: 1 } },
        { new: true }
      );
      if (!updated) continue;
      breached += 1;
      await Promise.all([
        ...[
          ["status", candidate.status, "breached"],
          ["escalationCount", candidate.escalationCount ?? 0, (candidate.escalationCount ?? 0) + 1]
        ].map(([field, oldValue, newValue]) => AuditEvent.create({
          grievanceId: updated._id,
          actorId: new mongoose.Types.ObjectId(String(updated.currentOfficerId)),
          actorName: "System",
          action: "breached",
          field: String(field),
          oldValue,
          newValue,
          at: now
        })),
        Notification.insertMany(["in_app", "email"].flatMap((channel) => [
          {
            recipientId: updated.currentOfficerId,
            grievanceId: updated._id,
            channel,
            title: "Level 3 SLA breached",
            message: `${updated.grievanceNumber} has exceeded its final escalation deadline.`
          },
          {
            recipientId: updated.raisedBy,
            grievanceId: updated._id,
            channel,
            title: "Grievance SLA breached",
            message: `${updated.grievanceNumber} has exceeded its Level 3 deadline.`
          }
        ]))
      ]);
    }
  }
  const resolved = await Grievance.find({
    status: "resolved",
    currentDeadlineAt: { $lte: now }
  }).select("_id grievanceNumber currentDeadlineAt raisedBy").limit(200).lean();
  for (const candidate of resolved) {
    const updated = await Grievance.findOneAndUpdate(
      { _id: candidate._id, status: "resolved", currentDeadlineAt: candidate.currentDeadlineAt },
      { $set: { status: "closed", closedAt: now } },
      { new: true }
    );
    if (!updated) continue;
    autoClosed += 1;
    await Promise.all([
      AuditEvent.create({
        grievanceId: updated._id,
        actorId: updated.raisedBy,
        actorName: "System",
        action: "auto_closed",
        field: "status",
        oldValue: "resolved",
        newValue: "closed",
        at: now
      }),
      AuditEvent.create({
        grievanceId: updated._id,
        actorId: updated.raisedBy,
        actorName: "System",
        action: "auto_closed",
        field: "closedAt",
        oldValue: null,
        newValue: now,
        at: now
      }),
      Notification.insertMany(["in_app", "email"].map((channel) => ({
        recipientId: updated.raisedBy,
        grievanceId: updated._id,
        channel,
        title: "Grievance closed automatically",
        message: `${updated.grievanceNumber} was closed after no response within 10 working days.`
      })))
    ]);
  }
  return { escalated, breached, autoClosed };
}
function startScheduler() {
  const run = () => {
    void processDueGrievances().catch((error) => console.error("SLA scheduler failed:", error));
  };
  run();
  cron.schedule("* * * * *", run, { timezone: "Asia/Kolkata" });
}
export {
  processDueGrievances,
  startScheduler
};
