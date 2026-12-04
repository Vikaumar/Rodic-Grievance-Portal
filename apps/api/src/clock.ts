import { Setting } from './models.js';

export async function serverNow(): Promise<Date> {
  if (process.env.ENABLE_TEST_CLOCK !== 'true' || process.env.NODE_ENV === 'production') {
    return new Date();
  }
  const clock = await Setting.findOne({ key: 'testClock' }).lean();
  return clock?.value instanceof Date ? clock.value : new Date();
}
