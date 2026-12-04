import { describe, expect, test } from "@jest/globals";
import { buildOfficerHandoffs, buildUserActivityHistory } from "./activity.js";

describe("grievance activity summaries", () => {
  test("groups submission fields into one entry and keeps meaningful SLA milestones", () => {
    const at = new Date("2026-12-04T10:00:00.000Z");
    const userEvents = ["status", "currentLevel", "currentOfficerId"].map((field, index) => ({
      _id: `event-${index}`,
      grievanceId: "case-1",
      actorId: "contractor-1",
      actorName: "Contractor",
      action: "submitted",
      field,
      at
    }));
    const systemEvent = {
      _id: "system-event",
      grievanceId: "case-1",
      actorId: "system",
      actorName: "System",
      action: "escalated",
      field: "currentLevel",
      at: new Date("2026-12-05T10:00:00.000Z")
    };

    const history = buildUserActivityHistory([...userEvents, systemEvent]);
    expect(history[1]).toEqual({
      _id: "event-0",
      action: "submitted",
      title: "Grievance submitted",
      actorName: "Contractor",
      at,
      detail: "",
      attachments: [],
      oldDeadlineAt: void 0,
      newDeadlineAt: void 0,
      extensionWorkingDays: void 0,
      reason: void 0
    });
    expect(history[0]).toMatchObject({
      action: "escalated",
      title: "SLA deadline passed · Escalated to Level 2",
      actorName: "System",
      fromLevel: 1,
      toLevel: 2,
      reason: "Level 1 SLA deadline passed."
    });
  });

  test("includes status actions stored under their resulting status names", () => {
    const at = new Date("2026-12-04T10:00:00.000Z");
    const actions = ["under_review", "awaiting_contractor", "closed"];
    const history = buildUserActivityHistory(actions.map((action, index) => ({
      _id: `event-${index}`,
      grievanceId: "case-1",
      actorId: `actor-${index}`,
      actorName: "Officer",
      action,
      field: "status",
      at: new Date(at.getTime() + index * 1000)
    })));

    expect(history.map((event) => event.action)).toEqual([
      "accepted_and_closed",
      "requested_information",
      "start_review"
    ]);
    expect(history.map((event) => event.title)).toEqual([
      "Resolution accepted",
      "Information requested",
      "Review started"
    ]);
  });

  test("retains reason and old/new deadlines for an admin extension", () => {
    const oldDeadlineAt = new Date("2026-12-10T12:00:00.000Z");
    const newDeadlineAt = new Date("2026-12-15T12:00:00.000Z");
    const history = buildUserActivityHistory([{
      _id: "extension",
      grievanceId: "case-1",
      actorId: "admin-1",
      actorName: "Admin",
      action: "deadline_extended",
      field: "currentDeadlineAt",
      oldValue: oldDeadlineAt,
      newValue: newDeadlineAt,
      extensionWorkingDays: 3,
      reason: "Awaiting a third-party inspection report.",
      at: new Date("2026-12-09T12:00:00.000Z")
    }]);

    expect(history[0]).toMatchObject({
      title: "Deadline extended",
      oldDeadlineAt,
      newDeadlineAt,
      extensionWorkingDays: 3,
      reason: "Awaiting a third-party inspection report."
    });
  });

  test("summarizes the former officer's missed deadline and transfer time", () => {
    const transferredAt = new Date("2026-12-12T12:00:00.000Z");
    const missedDeadlineAt = new Date("2026-12-11T12:00:00.000Z");
    const transfers = [{
      _id: "handoff",
      grievanceId: "case-1",
      at: transferredAt,
      reason: "Level 1 acknowledgement deadline passed."
    }];
    const relatedEvents = [
      { grievanceId: "case-1", at: transferredAt, action: "escalated", field: "currentLevel", oldValue: 1, newValue: 2 },
      { grievanceId: "case-1", at: transferredAt, action: "escalated", field: "currentDeadlineAt", oldValue: missedDeadlineAt, newValue: new Date("2026-12-19T12:00:00.000Z") }
    ];
    const grievances = [{ _id: "case-1", grievanceNumber: "GRV-1", subject: "Payment delay", packageId: "PKG-01" }];

    const extensions = [{
      grievanceId: "case-1",
      action: "deadline_extended",
      newValue: missedDeadlineAt.toISOString(),
      extensionWorkingDays: 3,
      reason: "Awaiting inspection records.",
      at: new Date("2026-12-10T12:00:00.000Z")
    }];

    expect(buildOfficerHandoffs(transfers, relatedEvents, grievances, extensions)).toEqual([{
      _id: "handoff",
      grievanceNumber: "GRV-1",
      subject: "Payment delay",
      packageId: "PKG-01",
      fromLevel: 1,
      toLevel: 2,
      missedDeadlineAt,
      transferredAt,
      reason: "Level 1 acknowledgement deadline passed.",
      deadlineExtension: {
        workingDays: 3,
        reason: "Awaiting inspection records.",
        extendedAt: extensions[0].at
      }
    }]);
  });
});
