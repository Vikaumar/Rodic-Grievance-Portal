import { afterEach, describe, expect, jest, test } from "@jest/globals";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { app } from "./app.js";
import { AuditEvent, Grievance, Holiday } from "./models.js";
import { addWorkingDays } from "./calendar.js";

const jwtSecret = process.env.JWT_SECRET ?? "local-demo-secret-change-before-deployment";
const adminToken = jwt.sign({ id: "507f1f77bcf86cd799439011", name: "Administrator", role: "admin" }, jwtSecret);

describe("admin grievance deadline extensions", () => {
  const originalReadyState = mongoose.connection.readyState;
  afterEach(() => {
    jest.restoreAllMocks();
    mongoose.connection.readyState = originalReadyState;
    delete process.env.ENABLE_TEST_CLOCK;
  });

  test("extends a running Level 1 acknowledgement deadline and records the reason", async () => {
    process.env.ENABLE_TEST_CLOCK = "false";
    mongoose.connection.readyState = 1;
    const id = new mongoose.Types.ObjectId();
    const officerId = new mongoose.Types.ObjectId();
    const currentDeadlineAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const grievance = {
      _id: id,
      currentLevel: 1,
      currentOfficerId: officerId,
      currentDeadlineAt,
      acknowledgementDeadlineAt: currentDeadlineAt,
      status: "submitted",
      pausedAt: undefined
    };
    const updates = jest.spyOn(Grievance, "findOneAndUpdate").mockImplementation(async (_filter, update) => ({
      ...grievance,
      ...update.$set,
      toObject() {
        return { ...this };
      }
    }));
    jest.spyOn(Grievance, "findById").mockResolvedValue(grievance);
    jest.spyOn(Holiday, "find").mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
    const auditCreate = jest.spyOn(AuditEvent, "create").mockResolvedValue({});
    const reason = "Awaiting a third-party inspection report.";
    const response = await request(app)
      .post(`/api/grievances/${id}/deadline-extensions`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ workingDays: 3, reason })
      .expect(200);
    const expectedDeadlineAt = addWorkingDays(currentDeadlineAt, 3, new Set());

    expect(updates).toHaveBeenCalledWith(
      expect.objectContaining({ currentDeadlineAt, currentLevel: 1, status: "submitted" }),
      { $set: { currentDeadlineAt: expectedDeadlineAt, acknowledgementDeadlineAt: expectedDeadlineAt } },
      { new: true }
    );
    expect(response.body.grievance.currentDeadlineAt).toBe(expectedDeadlineAt.toISOString());
    expect(auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      actorName: "Administrator",
      action: "deadline_extended",
      oldValue: currentDeadlineAt.toISOString(),
      newValue: expectedDeadlineAt.toISOString(),
      extensionWorkingDays: 3,
      reason
    }));
  });

  test("requires a bounded extension and a reason", async () => {
    mongoose.connection.readyState = 1;
    await request(app)
      .post(`/api/grievances/${new mongoose.Types.ObjectId()}/deadline-extensions`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ workingDays: 31, reason: "Too many days" })
      .expect(400);
  });

  test("does not extend an SLA that is paused while awaiting the contractor", async () => {
    mongoose.connection.readyState = 1;
    jest.spyOn(Grievance, "findById").mockResolvedValue({
      _id: new mongoose.Types.ObjectId(),
      status: "awaiting_contractor",
      pausedAt: new Date(),
      currentDeadlineAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    });
    await request(app)
      .post(`/api/grievances/${new mongoose.Types.ObjectId()}/deadline-extensions`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ workingDays: 1, reason: "Waiting for further details." })
      .expect(409);
  });

  test("does not extend a deadline that has already passed", async () => {
    process.env.ENABLE_TEST_CLOCK = "false";
    mongoose.connection.readyState = 1;
    jest.spyOn(Grievance, "findById").mockResolvedValue({
      _id: new mongoose.Types.ObjectId(),
      currentLevel: 1,
      currentOfficerId: new mongoose.Types.ObjectId(),
      currentDeadlineAt: new Date(Date.now() - 60 * 1000),
      status: "submitted",
      pausedAt: undefined
    });
    await request(app)
      .post(`/api/grievances/${new mongoose.Types.ObjectId()}/deadline-extensions`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ workingDays: 1, reason: "Awaiting inspection records." })
      .expect(409);
  });

  test("does not allow a former assignee to extend a deadline", async () => {
    mongoose.connection.readyState = 1;
    const officerToken = jwt.sign({ id: "507f1f77bcf86cd799439012", name: "Officer", role: "officer_l1" }, jwtSecret);
    await request(app)
      .post(`/api/grievances/${new mongoose.Types.ObjectId()}/deadline-extensions`)
      .set("authorization", `Bearer ${officerToken}`)
      .send({ workingDays: 1, reason: "Reason long enough" })
      .expect(403);
  });
});
