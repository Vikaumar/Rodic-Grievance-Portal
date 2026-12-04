import http from "node:http";
import https from "node:https";
import path from "node:path";
import { pathToFileURL } from "node:url";
import cors from "cors";
import express from "express";
import { serviceForPath } from "./routing.js";

const hopByHopHeaders = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade"
]);

function createGatewayApp(serviceUrlOverrides = {}) {
  const serviceUrls = {
    identity: process.env.IDENTITY_SERVICE_URL ?? "http://localhost:3001",
    grievance: process.env.GRIEVANCE_SERVICE_URL ?? "http://localhost:3002",
    notifications: process.env.NOTIFICATIONS_SERVICE_URL ?? "http://localhost:3003",
    sla: process.env.SLA_SERVICE_URL ?? "http://localhost:3004",
    ...serviceUrlOverrides
  };
  const app = express();
  app.use(cors({ origin: process.env.FRONTEND_ORIGIN?.split(",") ?? "*", credentials: false }));

  async function checkService(name, serviceUrl) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    try {
      const response = await fetch(new URL("/api/health", serviceUrl), { signal: controller.signal });
      return { name, status: response.ok ? "ok" : "unavailable" };
    } catch {
      return { name, status: "unavailable" };
    } finally {
      clearTimeout(timeout);
    }
  }

  app.get("/api/health", async (_req, res) => {
    const services = await Promise.all(Object.entries(serviceUrls).map(([name, url]) => checkService(name, url)));
    const healthy = services.every((service) => service.status === "ok");
    return res.status(healthy ? 200 : 503).json({
      status: healthy ? "ok" : "degraded",
      services
    });
  });

  app.use((req, res) => {
    const pathname = new URL(req.originalUrl, "http://gateway.local").pathname;
    const serviceName = serviceForPath(pathname);
    const serviceUrl = serviceName ? serviceUrls[serviceName] : null;
    if (!serviceUrl) return res.status(404).json({ error: "API route not found." });

    const target = new URL(req.originalUrl, serviceUrl);
    const headers = { ...req.headers, host: target.host };
    delete headers.connection;
    delete headers["keep-alive"];
    delete headers["proxy-authenticate"];
    delete headers["proxy-authorization"];
    delete headers.te;
    delete headers.trailer;
    delete headers["transfer-encoding"];
    delete headers.upgrade;
    headers["x-forwarded-host"] = req.headers.host ?? "";
    headers["x-forwarded-proto"] = req.protocol;
    const priorForwardedFor = req.headers["x-forwarded-for"];
    headers["x-forwarded-for"] = priorForwardedFor
      ? `${priorForwardedFor}, ${req.socket.remoteAddress ?? ""}`
      : req.socket.remoteAddress ?? "";

    const transport = target.protocol === "https:" ? https : http;
    const upstream = transport.request(target, { method: req.method, headers }, (response) => {
      res.status(response.statusCode ?? 502);
      for (const [name, value] of Object.entries(response.headers)) {
        if (value !== undefined && !hopByHopHeaders.has(name.toLowerCase())) {
          res.setHeader(name, value);
        }
      }
      response.pipe(res);
    });
    upstream.setTimeout(30000, () => upstream.destroy(new Error("Upstream request timed out.")));
    upstream.on("error", (error) => {
      console.error(`Gateway request to ${serviceName} failed:`, error.message);
      if (!res.headersSent) {
        res.status(502).json({ error: "The requested service is temporarily unavailable." });
      } else {
        res.destroy(error);
      }
    });
    req.on("aborted", () => upstream.destroy());
    req.pipe(upstream);
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? 3000);
  createGatewayApp().listen(port, () => {
    console.log(`API gateway listening on http://localhost:${port}`);
  });
}

export {
  createGatewayApp
};
