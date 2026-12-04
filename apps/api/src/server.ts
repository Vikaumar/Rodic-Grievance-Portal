import './env.js';
import mongoose from 'mongoose';
import { app } from './app.js';
import { startScheduler } from './scheduler.js';
import { seedDemoData } from './seed-data.js';

const port = Number(process.env.PORT ?? 3000);
const mongoUri = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/grievances';
const maxRetryDelayMs = 30_000;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function isTemporaryDatabaseError(error: unknown): boolean {
  return error instanceof mongoose.Error.MongooseServerSelectionError
    || error instanceof mongoose.mongo.MongoNetworkError
    || error instanceof mongoose.mongo.MongoServerSelectionError;
}

async function connectAndInitialize(): Promise<void> {
  let retryDelayMs = 5_000;

  while (true) {
    try {
      if (mongoose.connection.readyState !== 1) {
        await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10_000 });
      }
      await seedDemoData();
      console.log('MongoDB connected and demo data initialized.');
      startScheduler();
      return;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown database initialization error.';
      if (!isTemporaryDatabaseError(error)) {
        console.error(`API initialization failed. Check the MongoDB URI and database credentials: ${message}`);
        return;
      }
      console.error(`MongoDB is temporarily unreachable: ${message}`);
      console.error(`Retrying in ${Math.round(retryDelayMs / 1000)} seconds.`);
      await wait(retryDelayMs);
      retryDelayMs = Math.min(retryDelayMs * 2, maxRetryDelayMs);
    }
  }
}

app.listen(port, () => {
  console.log(`Grievance API listening on http://localhost:${port}`);
  void connectAndInitialize();
});
