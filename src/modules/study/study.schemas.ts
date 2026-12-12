import { z } from "zod";

export const DEFAULT_GOAL = 180;
export const DAY_MS = 86_400_000;
export const MILESTONES = [
  { days: 7, xp: 100 },
  { days: 30, xp: 300 },
  { days: 100, xp: 1000 },
] as const;

export const POMODORO_SETTINGS = {
  focusMinutes: { default: 25, min: 1, max: 120 },
  shortBreakMinutes: { default: 5, min: 1, max: 30 },
  longBreakMinutes: { default: 15, min: 1, max: 60 },
  roundsBeforeLongBreak: { default: 4, min: 2, max: 8 },
} as const;

function setting(key: keyof typeof POMODORO_SETTINGS) {
  const { min, max } = POMODORO_SETTINGS[key];
  return z.number().int().min(min).max(max);
}

const pomodoroSettingsSchema = z.strictObject({
  focusMinutes: setting("focusMinutes"),
  shortBreakMinutes: setting("shortBreakMinutes"),
  longBreakMinutes: setting("longBreakMinutes"),
  roundsBeforeLongBreak: setting("roundsBeforeLongBreak"),
});

export const pomodoroSettingsBody = pomodoroSettingsSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: "Provide at least one Pomodoro setting to update" }
);

export const POMODORO_DEFAULTS = {
  focusMinutes: POMODORO_SETTINGS.focusMinutes.default,
  shortBreakMinutes: POMODORO_SETTINGS.shortBreakMinutes.default,
  longBreakMinutes: POMODORO_SETTINGS.longBreakMinutes.default,
  roundsBeforeLongBreak: POMODORO_SETTINGS.roundsBeforeLongBreak.default,
} satisfies z.infer<typeof pomodoroSettingsSchema>;

const timezone = z.string().max(128).refine((value) => {
  if (/^[+-]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "Provide a valid IANA timezone").default("Asia/Dhaka");

export const timezoneQuery = z.strictObject({ timezone });
export const emptyBody = z.strictObject({}).optional();

const timestamp = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const sessionInterval = z.strictObject({
  startedAt: timestamp,
  endedAt: timestamp,
}).refine(({ startedAt, endedAt }) => endedAt > startedAt, {
  path: ["endedAt"],
  message: "Interval end must follow its start",
});
export const sessionBody = z.strictObject({
  source: z.enum(["pomodoro", "full"]),
  subject: z.string().trim().min(1).max(40).optional(),
  startedAt: timestamp,
  endedAt: timestamp,
  durationSeconds: z.number().int().min(1).max(16 * 3600),
  intervals: z.array(sessionInterval).min(1).max(512).optional(),
}).refine(({ startedAt, endedAt }) => endedAt > startedAt && endedAt.getTime() <= Date.now(), {
  path: ["endedAt"],
  message: "End must follow start and cannot be in the future",
}).refine(({ startedAt, endedAt, durationSeconds }) =>
  durationSeconds <= (endedAt.getTime() - startedAt.getTime()) / 1000, {
  path: ["durationSeconds"],
  message: "Duration cannot exceed elapsed time",
}).refine(({ startedAt, endedAt, durationSeconds, intervals }) => {
  if (!intervals) return true;
  let previousEnd = startedAt.getTime();
  let totalSeconds = 0;
  for (const interval of intervals) {
    const start = interval.startedAt.getTime();
    const end = interval.endedAt.getTime();
    if (start < previousEnd || end > endedAt.getTime()) return false;
    totalSeconds += Math.floor((end - start) / 1000);
    previousEnd = end;
  }
  return totalSeconds === durationSeconds;
}, {
  path: ["intervals"],
  message: "Intervals must be ordered within the session and match its duration",
});

export const sessionQuery = timezoneQuery.extend({
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().min(1).max(100)).default(20),
  cursor: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
});

export const goalBody = z.strictObject({
  dailyGoalMinutes: z.number().int().min(15).max(960),
});

export const calendarQuery = timezoneQuery.extend({
  from: z.iso.date(),
  to: z.iso.date(),
}).refine(({ from, to }) => {
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
  return days >= 0 && days < 400;
}, { path: ["to"], message: "Provide an ordered date range of at most 400 days" });

export type SessionInput = z.infer<typeof sessionBody>;
export type SessionQuery = z.infer<typeof sessionQuery>;
export type GoalInput = z.infer<typeof goalBody>;
export type CalendarQuery = z.infer<typeof calendarQuery>;
export type TimezoneQuery = z.infer<typeof timezoneQuery>;
export type PomodoroSettings = z.infer<typeof pomodoroSettingsSchema>;
export type PomodoroSettingsInput = z.infer<typeof pomodoroSettingsBody>;
