import { DateTime } from 'luxon';

export const TIME_ZONE = 'Asia/Kolkata';
const DAY_START_HOUR = 9;
const DAY_END_HOUR = 18;

function isAfterWorkdayCutoff(date: DateTime): boolean {
  return date.hour > DAY_END_HOUR
    || date.hour === DAY_END_HOUR && (date.minute > 0 || date.second > 0 || date.millisecond > 0);
}

export function isWorkingDay(date: DateTime, holidayDates: ReadonlySet<string>): boolean {
  const local = date.setZone(TIME_ZONE);
  if (local.weekday === 7 || holidayDates.has(local.toISODate() ?? '')) return false;
  if (local.weekday === 6) {
    const saturdayNumber = Math.ceil(local.day / 7);
    if (saturdayNumber === 2 || saturdayNumber === 4) return false;
  }
  return true;
}

export function nextWorkingDay(date: DateTime, holidayDates: ReadonlySet<string>): DateTime {
  let candidate: DateTime<boolean> = date.setZone(TIME_ZONE).startOf('day');
  while (!isWorkingDay(candidate, holidayDates)) candidate = candidate.plus({ days: 1 });
  return candidate;
}

export function normalizeSlaStart(date: Date, holidayDates: ReadonlySet<string>): DateTime {
  const start = DateTime.fromJSDate(date, { zone: TIME_ZONE });
  if (isAfterWorkdayCutoff(start)) {
    return nextWorkingDay(start.plus({ days: 1 }), holidayDates).set({
      hour: DAY_START_HOUR,
      minute: 0,
      second: 0,
      millisecond: 0
    });
  }
  return start;
}

export function addWorkingDays(
  date: Date,
  days: number,
  holidayDates: ReadonlySet<string>
): Date {
  if (!Number.isInteger(days) || days < 0) throw new RangeError('Working days must be a non-negative integer.');
  let result = DateTime.fromJSDate(date, { zone: TIME_ZONE });
  let added = 0;
  while (added < days) {
    result = result.plus({ days: 1 });
    if (isWorkingDay(result, holidayDates)) added += 1;
  }
  return result.toJSDate();
}

export function deadlineFromSubmission(
  submittedAt: Date,
  workingDays: number,
  holidayDates: ReadonlySet<string>
): Date {
  const submitted = DateTime.fromJSDate(submittedAt, { zone: TIME_ZONE });
  const submittedAfterCutoff = isAfterWorkdayCutoff(submitted);
  const start = normalizeSlaStart(submittedAt, holidayDates);
  const deadline = addWorkingDays(start.toJSDate(), submittedAfterCutoff ? Math.max(0, workingDays - 1) : workingDays, holidayDates);
  if (!submittedAfterCutoff || workingDays === 0) return deadline;
  return DateTime.fromJSDate(deadline, { zone: TIME_ZONE }).set({
    hour: DAY_END_HOUR,
    minute: 0,
    second: 0,
    millisecond: 0
  }).toJSDate();
}

export function countPausedWorkingDays(
  pausedAt: Date,
  resumedAt: Date,
  holidayDates: ReadonlySet<string>
): number {
  if (resumedAt < pausedAt) throw new RangeError('Resume time cannot be before pause time.');
  let cursor = DateTime.fromJSDate(pausedAt, { zone: TIME_ZONE }).startOf('day').plus({ days: 1 });
  const end = DateTime.fromJSDate(resumedAt, { zone: TIME_ZONE }).startOf('day');
  let count = 0;
  while (cursor <= end) {
    if (isWorkingDay(cursor, holidayDates)) count += 1;
    cursor = cursor.plus({ days: 1 });
  }
  return count;
}

export function workingDaysBetween(
  from: Date,
  to: Date,
  holidayDates: ReadonlySet<string>
): number {
  if (to < from) return 0;
  let cursor = DateTime.fromJSDate(from, { zone: TIME_ZONE }).startOf('day');
  const end = DateTime.fromJSDate(to, { zone: TIME_ZONE }).startOf('day');
  let count = 0;
  while (cursor <= end) {
    if (isWorkingDay(cursor, holidayDates)) count += 1;
    cursor = cursor.plus({ days: 1 });
  }
  return count;
}

export function getCurrentTime(): Date {
  return new Date();
}
