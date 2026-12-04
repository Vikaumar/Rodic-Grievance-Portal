const activityLabels = {
  submitted: "Grievance submitted",
  acknowledged: "Grievance acknowledged",
  start_review: "Review started",
  requested_information: "Information requested",
  contractor_replied: "Contractor replied",
  resolved: "Resolution recorded",
  accepted_and_closed: "Resolution accepted",
  reopened: "Resolution disputed",
  internal_note_added: "Internal note added",
  attachment_added: "Attachment added",
  deadline_extended: "Deadline extended",
  escalated: "SLA deadline passed",
  breached: "Final SLA deadline breached",
  auto_closed: "Closed after resolution window"
};
const activityActionAliases = {
  under_review: "start_review",
  awaiting_contractor: "requested_information",
  closed: "accepted_and_closed"
};
const systemActivityActions = new Set(["escalated", "breached", "auto_closed"]);
function eventGroupKey(event) {
  return [
    String(event.grievanceId),
    String(event.actorId),
    event.action,
    new Date(event.at).getTime()
  ].join(":");
}
function normalizedActivityAction(action) {
  return activityActionAliases[action] ?? action;
}
function buildUserActivityHistory(events) {
  const groups = new Map();
  for (const event of events) {
    if (!activityLabels[normalizedActivityAction(event.action)]) continue;
    const key = eventGroupKey(event);
    const group = groups.get(key) ?? [];
    group.push(event);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => {
    const first = group[0];
    const action = normalizedActivityAction(first.action);
    const levelChange = group.find((event) => event.field === "currentLevel");
    const deadlineChange = group.find((event) => event.field === "currentDeadlineAt");
    const transfer = group.find((event) => event.field === "currentOfficerId");
    const fromLevel = Number(levelChange?.oldValue) || 1;
    const toLevel = Number(levelChange?.newValue) || fromLevel + 1;
    const message = group.find((event) => event.field === "publicMessages")?.newValue;
    const attachmentEvent = group.find((event) => event.field === "attachments");
    return {
      _id: String(first._id),
      action,
      title: first.action === "escalated" && levelChange
        ? `SLA deadline passed · Escalated to Level ${toLevel}`
        : activityLabels[action],
      actorName: systemActivityActions.has(first.action) ? "System" : first.action === "closed" ? "Contractor" : first.actorName,
      at: first.at,
      detail: typeof message === "string" ? message : "",
      attachments: Array.isArray(attachmentEvent?.newValue) ? attachmentEvent.newValue : [],
      oldDeadlineAt: deadlineChange?.oldValue,
      newDeadlineAt: deadlineChange?.newValue,
      extensionWorkingDays: first.extensionWorkingDays,
      reason: transfer?.reason || first.reason || (
        first.action === "escalated" ? `Level ${fromLevel} SLA deadline passed.`
          : first.action === "breached" ? "Level 3 final SLA deadline passed."
            : first.action === "auto_closed" ? "No response within the resolution window."
              : void 0
      ),
      ...(first.action === "escalated" ? { fromLevel, toLevel } : {})
    };
  }).sort((left, right) => new Date(right.at) - new Date(left.at));
}
function handoffGroupKey(event) {
  return `${String(event.grievanceId)}:${new Date(event.at).getTime()}`;
}
function sameDate(left, right) {
  if (!left || !right) return false;
  return new Date(left).getTime() === new Date(right).getTime();
}
function buildOfficerHandoffs(transfers, relatedEvents, grievances, extensions = []) {
  const groups = new Map();
  for (const event of relatedEvents) {
    const key = handoffGroupKey(event);
    const group = groups.get(key) ?? [];
    group.push(event);
    groups.set(key, group);
  }
  const casesById = new Map(grievances.map((grievance) => [String(grievance._id), grievance]));
  return transfers.flatMap((transfer) => {
    const grievance = casesById.get(String(transfer.grievanceId));
    if (!grievance) return [];
    const group = groups.get(handoffGroupKey(transfer)) ?? [];
    const levelChange = group.find((event) => event.field === "currentLevel");
    const deadlineChange = group.find((event) => event.field === "currentDeadlineAt");
    const fromLevel = Number(levelChange?.oldValue) || 1;
    const missedDeadlineAt = deadlineChange?.oldValue;
    const extension = extensions.find((event) => String(event.grievanceId) === String(transfer.grievanceId)
      && new Date(event.at) <= new Date(transfer.at)
      && sameDate(event.newValue, missedDeadlineAt));
    return [{
      _id: String(transfer._id),
      grievanceNumber: grievance.grievanceNumber,
      subject: grievance.subject,
      packageId: grievance.packageId,
      fromLevel,
      toLevel: Number(levelChange?.newValue) || fromLevel + 1,
      missedDeadlineAt,
      transferredAt: transfer.at,
      reason: transfer.reason || `Level ${fromLevel} SLA deadline passed.`,
      deadlineExtension: extension ? {
        workingDays: extension.extensionWorkingDays,
        reason: extension.reason,
        extendedAt: extension.at
      } : null
    }];
  }).sort((left, right) => new Date(right.transferredAt) - new Date(left.transferredAt));
}
export {
  buildOfficerHandoffs,
  buildUserActivityHistory
};
