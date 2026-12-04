import './env.js';
import mongoose from 'mongoose';
import { seedDemoData } from './seed-data.js';

const uri = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/grievances';

async function seed(): Promise<void> {
  await mongoose.connect(uri);
  await seedDemoData();
  await mongoose.disconnect();
}

seed().catch(async (error: unknown) => {
  console.error(error);
  await mongoose.disconnect();
  process.exitCode = 1;
});
