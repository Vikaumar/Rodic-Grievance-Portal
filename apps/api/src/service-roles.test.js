import { describe, expect, test } from "@jest/globals";
import { serviceOwnsPath } from "./service-roles.js";

describe("service route ownership", () => {
  test("identity owns authentication and admin user routes only", () => {
    expect(serviceOwnsPath("auth", "/api/auth/login", "POST")).toBe(true);
    expect(serviceOwnsPath("auth", "/api/admin/users", "GET")).toBe(true);
    expect(serviceOwnsPath("auth", "/api/grievances", "GET")).toBe(false);
    expect(serviceOwnsPath("auth", "/api/auth/login", "GET")).toBe(false);
  });

  test("grievance service owns workflow and configuration routes", () => {
    expect(serviceOwnsPath("grievance", "/api/grievances/123/actions", "POST")).toBe(true);
    expect(serviceOwnsPath("grievance", "/api/admin/routing", "PUT")).toBe(true);
    expect(serviceOwnsPath("grievance", "/api/admin/users", "GET")).toBe(false);
    expect(serviceOwnsPath("grievance", "/api/notifications", "GET")).toBe(false);
  });

  test("notification service and SLA worker keep separate HTTP boundaries", () => {
    expect(serviceOwnsPath("notifications", "/api/notifications/123/read", "PATCH")).toBe(true);
    expect(serviceOwnsPath("notifications", "/api/grievances", "GET")).toBe(false);
    expect(serviceOwnsPath("sla", "/api/health", "GET")).toBe(true);
    expect(serviceOwnsPath("sla", "/api/grievances", "GET")).toBe(false);
  });
});
