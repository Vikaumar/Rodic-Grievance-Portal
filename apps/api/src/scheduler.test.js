import { afterEach, describe, expect, jest, test } from "@jest/globals";
import mongoose from "mongoose";
import { AuditEvent, Grievance, Holiday, Notification } from "./models.js";
import { processDueGrievances } from "./scheduler.js";
describe("SLA scheduler", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.ENABLE_TEST_CLOCK;
  });
  test("competing scheduler runs can claim an escalation only once", async () => {
    process.env.ENABLE_TEST_CLOCK = "false";
    const id = new mongoose.Types.ObjectId();
    const officer1 = new mongoose.Types.ObjectId();
    const officer2 = new mongoose.Types.ObjectId();
    const officer3 = new mongoose.Types.ObjectId();
    const candidate = {
      _id: id,
      grievanceNumber: "GRV-TEST-1",
      status: "submitted",
      currentLevel: 1,
      currentOfficerId: officer1,
      currentDeadlineAt: /* @__PURE__ */ new Date(0),
      escalationCount: 0,
      routingSnapshot: { level1OfficerId: officer1, level2OfficerId: officer2, level3OfficerId: officer3 },
      raisedBy: new mongoose.Types.ObjectId()
    };
    const updated = {
      ...candidate,
      currentLevel: 2,
      currentOfficerId: officer2,
      grievanceNumber: "GRV-TEST-1"
    };
    let claimed = false;
    const query = (value) => ({
      select: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(value)
    });
    jest.spyOn(Holiday, "find").mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
    jest.spyOn(Grievance, "find").mockImplementation((filter) => {
      return query(filter.status === "resolved" ? [] : [candidate]);
    });
    const updateSpy = jest.spyOn(Grievance, "findOneAndUpdate").mockImplementation(async (filter) => {
      if (claimed) return null;
      claimed = true;
      expect(filter).toMatchObject({
        _id: id,
        currentLevel: 1,
        status: "submitted",
        pausedAt: { $exists: false }
      });
      expect(filter.currentDeadlineAt).toEqual(candidate.currentDeadlineAt);
      return updated;
    });
    const auditSpy = jest.spyOn(AuditEvent, "create").mockResolvedValue({});
    jest.spyOn(Notification, "insertMany").mockResolvedValue([]);
    const results = await Promise.all([processDueGrievances(), processDueGrievances()]);
    expect(results.reduce((sum, result) => sum + result.escalated, 0)).toBe(1);
    expect(updateSpy).toHaveBeenCalledTimes(2);
    expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({
      action: "escalated",
      field: "currentOfficerId",
      oldValue: String(officer1),
      newValue: String(officer2),
      reason: "Level 1 acknowledgement deadline passed."
    }));
    expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({
      action: "escalated",
      field: "currentDeadlineAt",
      oldValue: candidate.currentDeadlineAt
    }));
  });
});
