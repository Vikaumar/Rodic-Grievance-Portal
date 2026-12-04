import "./env.js";
import mongoose from "mongoose";
const serviceRole = process.env.SERVICE_ROLE ?? process.argv[2] ?? "monolith";
process.env.SERVICE_ROLE = serviceRole;
const defaultPorts = { monolith: 3e3, auth: 3001, grievance: 3002, notifications: 3003, sla: 3004 };
const port = Number(process.env.PORT ?? defaultPorts[serviceRole] ?? 3e3);
const mongoUri = process.env.MONGODB_URI ?? "mongodb://localhost:27017/grievances";
const maxRetryDelayMs = 3e4;
const [{ app }, { startScheduler }, { seedDemoData }] = await Promise.all([
  import("./app.js"),
  import("./scheduler.js"),
  import("./seed-data.js")
]);
function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
function isTemporaryDatabaseError(error) {
  return error instanceof mongoose.Error.MongooseServerSelectionError || error instanceof mongoose.mongo.MongoNetworkError || error instanceof mongoose.mongo.MongoServerSelectionError;
}
async function connectAndInitialize() {
  let retryDelayMs = 5e3;
  while (true) {
    try {
      if (mongoose.connection.readyState !== 1) {
        await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 1e4 });
      }
      if (serviceRole === "monolith" || serviceRole === "auth") {
        await seedDemoData();
      }
      console.log(`${serviceRole} service connected to MongoDB.`);
      if (serviceRole === "monolith" || serviceRole === "sla") {
        startScheduler();
      }
      app.locals.ready = true;
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown database initialization error.";
      if (!isTemporaryDatabaseError(error)) {
        console.error(`API initialization failed. Check the MongoDB URI and database credentials: ${message}`);
        return;
      }
      console.error(`MongoDB is temporarily unreachable: ${message}`);
      console.error(`Retrying in ${Math.round(retryDelayMs / 1e3)} seconds.`);
      await wait(retryDelayMs);
      retryDelayMs = Math.min(retryDelayMs * 2, maxRetryDelayMs);
    }
  }
}
app.listen(port, () => {
  console.log(`${serviceRole} service listening on http://localhost:${port}`);
  void connectAndInitialize();
});
