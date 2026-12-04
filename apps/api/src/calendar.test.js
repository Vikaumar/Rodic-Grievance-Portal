import { describe, expect, test } from "@jest/globals";
import { DateTime } from "luxon";
import {
  addWorkingDays,
  countPausedWorkingDays,
  deadlineFromSubmission,
  isWorkingDay,
  normalizeSlaStart,
  TIME_ZONE
} from "./calendar.js";
const holidayDates = /* @__PURE__ */ new Set(["2026-12-07"]);
const ist = (value) => new Date(value);
describe("working-day calendar", () => {
  test("skips Sundays, the second and fourth Saturdays, and configured holidays", () => {
    expect(isWorkingDay(DateTime.fromISO("2026-12-05", { zone: TIME_ZONE }), holidayDates)).toBe(true);
    expect(isWorkingDay(DateTime.fromISO("2026-12-12", { zone: TIME_ZONE }), holidayDates)).toBe(false);
    expect(isWorkingDay(DateTime.fromISO("2026-12-20", { zone: TIME_ZONE }), holidayDates)).toBe(false);
    expect(isWorkingDay(DateTime.fromISO("2026-12-26", { zone: TIME_ZONE }), holidayDates)).toBe(false);
    expect(isWorkingDay(DateTime.fromISO("2026-12-07", { zone: TIME_ZONE }), holidayDates)).toBe(false);
  });
  test("counts the first and third Saturdays and skips a holiday when calculating the SLA", () => {
    const deadline = deadlineFromSubmission(ist("2026-12-04T17:00:00+05:30"), 2, holidayDates);
    expect(deadline.toISOString()).toBe(ist("2026-12-08T17:00:00+05:30").toISOString());
  });
  test("after-18:00 submissions start at 09:00 on the next working day", () => {
    const exactCutoff = normalizeSlaStart(ist("2026-12-04T18:00:00+05:30"), holidayDates);
    expect(exactCutoff.toISO()).toBe("2026-12-04T18:00:00.000+05:30");
    const start = normalizeSlaStart(ist("2026-12-04T18:01:00+05:30"), holidayDates);
    expect(start.toISO()).toBe("2026-12-05T09:00:00.000+05:30");
    const deadline = deadlineFromSubmission(ist("2026-12-04T18:01:00+05:30"), 2, holidayDates);
    expect(deadline.toISOString()).toBe(ist("2026-12-08T18:00:00+05:30").toISOString());
    const holidayFriday = normalizeSlaStart(ist("2026-12-11T19:00:00+05:30"), holidayDates);
    expect(holidayFriday.toISO()).toBe("2026-12-14T09:00:00.000+05:30");
  });
  test("moves deadlines forward by exactly the working days paused", () => {
    const pausedDays = countPausedWorkingDays(
      ist("2026-12-04T17:00:00+05:30"),
      ist("2026-12-08T11:00:00+05:30"),
      holidayDates
    );
    expect(pausedDays).toBe(2);
    const shifted = addWorkingDays(ist("2026-12-08T17:00:00+05:30"), pausedDays, holidayDates);
    expect(shifted.toISOString()).toBe(ist("2026-12-10T17:00:00+05:30").toISOString());
  });
});
