import http from "node:http";
import { describe, expect, test } from "@jest/globals";
import request from "supertest";
import { serviceForPath } from "../../gateway/src/routing.js";
import { createGatewayApp } from "../../gateway/src/server.js";

describe("API gateway routing", () => {
  test("routes each public API domain to its service", () => {
    expect(serviceForPath("/api/auth/login")).toBe("identity");
    expect(serviceForPath("/api/admin/users")).toBe("identity");
    expect(serviceForPath("/api/grievances/123")).toBe("grievance");
    expect(serviceForPath("/api/admin/routing")).toBe("grievance");
    expect(serviceForPath("/api/notifications")).toBe("notifications");
    expect(serviceForPath("/api/unknown")).toBeNull();
  });

  test("forwards the public path, query, authorization, and body to its owner", async () => {
    const upstream = http.createServer((req, res) => {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        res.statusCode = 202;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({
          path: req.url,
          authorization: req.headers.authorization,
          body: JSON.parse(body)
        }));
      });
    });
    await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    const address = upstream.address();
    const gateway = createGatewayApp({ identity: `http://127.0.0.1:${address.port}` });

    try {
      const response = await request(gateway)
        .post("/api/auth/login?source=portal")
        .set("authorization", "Bearer integration-token")
        .send({ email: "tester@example.com" })
        .expect(202);

      expect(response.body).toEqual({
        path: "/api/auth/login?source=portal",
        authorization: "Bearer integration-token",
        body: { email: "tester@example.com" }
      });
    } finally {
      await new Promise((resolve, reject) => {
        upstream.close((error) => error ? reject(error) : resolve());
      });
    }
  });
});
