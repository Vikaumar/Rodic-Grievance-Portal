import { afterEach, describe, expect, jest, test } from "@jest/globals";
import mongoose from "mongoose";
import request from "supertest";

const processDueGrievances = jest.fn();
jest.unstable_mockModule("./scheduler.js", () => ({
  processDueGrievances,
  startScheduler: jest.fn()
}));
const { app } = await import("./app.js");

describe("protected SLA endpoint", () => {
  const originalSecret = process.env.CRON_SECRET;
  const originalReadyState = mongoose.connection.readyState;

  afterEach(() => {
    jest.clearAllMocks();
    mongoose.connection.readyState = originalReadyState;
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  });

  test("rejects requests when the scheduler secret is missing", async () => {
    delete process.env.CRON_SECRET;
    mongoose.connection.readyState = 1;

    await request(app)
      .post("/api/cron/sla")
      .expect(503, { error: "SLA scheduler secret must be configured with at least 32 characters." });
    expect(processDueGrievances).not.toHaveBeenCalled();
  });

  test("rejects a weak scheduler secret configuration", async () => {
    process.env.CRON_SECRET = "too-short";
    mongoose.connection.readyState = 1;

    await request(app)
      .post("/api/cron/sla")
      .expect(503, { error: "SLA scheduler secret must be configured with at least 32 characters." });
    expect(processDueGrievances).not.toHaveBeenCalled();
  });

  test("rejects an incorrect secret without running the scheduler", async () => {
    process.env.CRON_SECRET = "a".repeat(40);
    mongoose.connection.readyState = 1;

    await request(app)
      .post("/api/cron/sla")
      .set("authorization", `Bearer ${"b".repeat(40)}`)
      .expect(401, { error: "SLA scheduler authorization failed." });
    expect(processDueGrievances).not.toHaveBeenCalled();
  });

  test("runs SLA processing for a valid bearer secret", async () => {
    process.env.CRON_SECRET = "scheduler-secret-with-more-than-32-characters";
    mongoose.connection.readyState = 1;
    processDueGrievances.mockResolvedValue({ escalated: 2, breached: 1, autoClosed: 0 });

    await request(app)
      .post("/api/cron/sla")
      .set("authorization", `Bearer ${process.env.CRON_SECRET}`)
      .expect(200, { scheduler: { escalated: 2, breached: 1, autoClosed: 0 } });
    expect(processDueGrievances).toHaveBeenCalledTimes(1);
  });
});
