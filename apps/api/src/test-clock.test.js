import { afterEach, describe, expect, jest, test } from "@jest/globals";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { app } from "./app.js";
import { Grievance, Holiday, Setting } from "./models.js";

const jwtSecret = process.env.JWT_SECRET ?? "local-demo-secret-change-before-deployment";
const adminToken = jwt.sign({ id: "507f1f77bcf86cd799439011", name: "Administrator", role: "admin" }, jwtSecret);

describe("development test clock", () => {
  const originalReadyState = mongoose.connection.readyState;

  afterEach(() => {
    jest.restoreAllMocks();
    mongoose.connection.readyState = originalReadyState;
    delete process.env.ENABLE_TEST_CLOCK;
  });

  test("runs an SLA check immediately after setting or clearing the clock", async () => {
    process.env.ENABLE_TEST_CLOCK = "true";
    mongoose.connection.readyState = 1;
    const emptyQuery = {
      select: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    const deadlineQuery = { lean: jest.fn().mockResolvedValue([]) };
    const settingQuery = { lean: jest.fn().mockResolvedValue({ value: new Date("2026-12-05T00:00:00.000Z") }) };
    const grievanceFind = jest.spyOn(Grievance, "find").mockReturnValue(emptyQuery);
    jest.spyOn(Holiday, "find").mockReturnValue(deadlineQuery);
    jest.spyOn(Setting, "findOneAndUpdate").mockReturnValue(settingQuery);
    jest.spyOn(Setting, "findOne").mockReturnValue(settingQuery);
    const deleteSetting = jest.spyOn(Setting, "deleteOne").mockResolvedValue({ deletedCount: 1 });

    await request(app)
      .put("/api/admin/test-clock")
      .set("authorization", `Bearer ${adminToken}`)
      .send({ now: "2026-12-05T00:00:00.000Z" })
      .expect(200);
    expect(grievanceFind).toHaveBeenCalledTimes(2);

    await request(app)
      .delete("/api/admin/test-clock")
      .set("authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(grievanceFind).toHaveBeenCalledTimes(4);
    expect(deleteSetting).toHaveBeenCalledWith({ key: "testClock" });
  });
});
