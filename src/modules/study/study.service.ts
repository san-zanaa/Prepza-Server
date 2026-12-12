import { MongoServerError, ObjectId, type ClientSession } from "mongodb";
import { getDb, getMongoClient } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";
import { dayFormatter, shiftDay, splitSession } from "./study.dates.js";
import {
  DEFAULT_GOAL, MILESTONES, POMODORO_DEFAULTS, type CalendarQuery,
  type PomodoroSettings, type PomodoroSettingsInput, type SessionInput, type SessionQuery,
} from "./study.schemas.js";

interface StudySession extends Omit<SessionInput, "source"> {
  source?: SessionInput["source"];
  userId: string;
  dateKey: string;
}

interface StudyDay {
  userId: string;
  dateKey: string;
  totalSeconds: number;
  goalSecondsSnapshot: number;
  goalMet: boolean;
  goalBonusAwarded: boolean;
}

interface StudyProfile {
  _id: string;
  userId: string;
  dailyGoalMinutes: number;
  xp: number;
  longestStreak: number;
  awardedMilestones: number[];
  pomodoroSettings?: Partial<PomodoroSettings>;
  goalHistory: { dateKey: string; minutes: number }[];
  totalSeconds: number;
  revision: number;
}

const sessions = () => getDb().collection<StudySession>("study_sessions");
const days = () => getDb().collection<StudyDay>("study_days");
const profiles = () => getDb().collection<StudyProfile>("study_profiles");
const defaults: Omit<StudyProfile, "_id" | "userId"> = {
  dailyGoalMinutes: DEFAULT_GOAL, xp: 0, longestStreak: 0,
  awardedMilestones: [], goalHistory: [], totalSeconds: 0, revision: 0,
  pomodoroSettings: POMODORO_DEFAULTS,
};

let studyIndexes: Promise<void> | undefined;

export function createStudyIndexes(): Promise<void> {
  studyIndexes ??= Promise.all([
    sessions().createIndex({ userId: 1, endedAt: -1, _id: -1 }),
    sessions().createIndex(
      { userId: 1, source: 1, startedAt: 1, endedAt: 1 },
      { unique: true, name: "user_source_session_times_unique" }
    ),
    days().createIndex({ userId: 1, dateKey: 1 }, { unique: true }),
    profiles().createIndex({ userId: 1 }, { unique: true }),
  ]).then(async () => {
    const existing = await sessions().indexes();
    if (existing.some(({ name }) => name === "userId_1_startedAt_1_endedAt_1")) {
      await sessions().dropIndex("userId_1_startedAt_1_endedAt_1");
    }
  }).then(
    () => undefined,
    (error: unknown) => {
      studyIndexes = undefined;
      throw error;
    }
  );
  return studyIndexes;
}

type MillisecondInterval = { startedAt: number; endedAt: number };

function mergeIntervals(intervals: MillisecondInterval[]) {
  const sorted = intervals
    .filter(({ startedAt, endedAt }) => endedAt > startedAt)
    .sort((left, right) => left.startedAt - right.startedAt);
  const merged: MillisecondInterval[] = [];
  for (const interval of sorted) {
    const previous = merged.at(-1);
    if (!previous || interval.startedAt > previous.endedAt) {
      merged.push({ ...interval });
    } else {
      previous.endedAt = Math.max(previous.endedAt, interval.endedAt);
    }
  }
  return merged;
}

function subtractIntervals(
  source: MillisecondInterval[],
  excluded: MillisecondInterval[]
) {
  const exclusions = mergeIntervals(excluded);
  const remaining: MillisecondInterval[] = [];
  for (const interval of source) {
    let cursor = interval.startedAt;
    for (const exclusion of exclusions) {
      if (exclusion.endedAt <= cursor) continue;
      if (exclusion.startedAt >= interval.endedAt) break;
      if (exclusion.startedAt > cursor) {
        remaining.push({
          startedAt: cursor,
          endedAt: Math.min(exclusion.startedAt, interval.endedAt),
        });
      }
      cursor = Math.max(cursor, exclusion.endedAt);
      if (cursor >= interval.endedAt) break;
    }
    if (cursor < interval.endedAt) {
      remaining.push({ startedAt: cursor, endedAt: interval.endedAt });
    }
  }
  return remaining;
}

function coveredIntervals(record: StudySession): MillisecondInterval[] {
  return record.intervals?.length
    ? record.intervals.map(({ startedAt, endedAt }) => ({
        startedAt: startedAt.getTime(),
        endedAt: endedAt.getTime(),
      }))
    : [{
        startedAt: record.startedAt.getTime(),
        endedAt: record.endedAt.getTime(),
      }];
}

async function writeStudy<T>(
  userId: string,
  write: (profile: StudyProfile, session: ClientSession) => Promise<T>
): Promise<T> {
  await createStudyIndexes();
  try {
    await profiles().updateOne(
      { _id: userId }, { $setOnInsert: { ...defaults, userId } }, { upsert: true }
    );
  } catch (error) {
    // A concurrent first request can create the profile before this upsert inserts.
    if (!(error instanceof MongoServerError) || error.code !== 11000
      || !await profiles().findOne({ _id: userId }, { projection: { _id: 1 } })) throw error;
  }
  return getMongoClient().withSession((session) =>
    session.withTransaction(async () => {
      // Write the profile first so concurrent study updates for this user retry together.
      const profile = await profiles().findOneAndUpdate(
        { _id: userId }, { $inc: { revision: 1 } }, { session, returnDocument: "after" }
      );
      if (!profile) throw ApiError.internal("Study profile could not be loaded");
      return write(profile, session);
    })
  );
}

function goalAt(profile: Pick<StudyProfile, "goalHistory">, dateKey: string): number {
  let minutes = DEFAULT_GOAL;
  for (const goal of profile.goalHistory) {
    if (goal.dateKey > dateKey) break;
    minutes = goal.minutes;
  }
  return minutes;
}

function streaks(history: StudyDay[], today: string) {
  let previous: string | undefined;
  let consecutive = 0;
  let longest = 0;
  for (const day of history) {
    if (day.dateKey > today) break;
    if (day.totalSeconds < day.goalSecondsSnapshot) continue;
    consecutive = previous === shiftDay(day.dateKey, -1) ? consecutive + 1 : 1;
    previous = day.dateKey;
    longest = Math.max(longest, consecutive);
  }
  return {
    longest,
    current: previous === today || previous === shiftDay(today, -1) ? consecutive : 0,
  };
}

async function updateProgress(
  profile: StudyProfile, today: string, addedSeconds: number, bonuses: number, session: ClientSession
) {
  const history = await days().find({ userId: profile.userId, dateKey: { $lte: today } }, { session })
    .sort({ dateKey: 1 }).toArray();
  const longestStreak = streaks(history, today).longest;
  const awarded = MILESTONES.filter(({ days }) =>
    days <= longestStreak && !profile.awardedMilestones.includes(days)
  );
  const totalSeconds = profile.totalSeconds + addedSeconds;
  const addedXp = Math.floor(totalSeconds / 60) - Math.floor(profile.totalSeconds / 60)
    + 50 * bonuses + awarded.reduce((sum, milestone) => sum + milestone.xp, 0);
  await profiles().updateOne({ _id: profile._id }, {
    $set: {
      dailyGoalMinutes: profile.dailyGoalMinutes,
      goalHistory: profile.goalHistory,
      longestStreak,
      totalSeconds,
      awardedMilestones: [...profile.awardedMilestones, ...awarded.map(({ days }) => days)],
    },
    $inc: { xp: addedXp },
  }, { session });
}

export function recordSession(userId: string, input: SessionInput, timezone: string) {
  const dateAt = dayFormatter(timezone);
  const start = input.startedAt.getTime();
  const today = dateAt(Date.now());
  return writeStudy(userId, async (profile, session) => {
    const previous = await sessions().findOne({
      userId, startedAt: input.startedAt, endedAt: input.endedAt,
      $or: [
        { source: input.source },
        ...(input.source === "full" ? [{ source: { $exists: false } }] : []),
      ],
    }, { session });
    if (previous) {
      const source = previous.source ?? "full";
      if (source !== input.source || previous.durationSeconds !== input.durationSeconds
        || previous.subject !== input.subject
        || JSON.stringify(coveredIntervals(previous)) !== JSON.stringify(
          (input.intervals?.length
            ? input.intervals.map(({ startedAt, endedAt }) => ({
                startedAt: startedAt.getTime(), endedAt: endedAt.getTime(),
              }))
            : [{ startedAt: start, endedAt: input.endedAt.getTime() }])
        )) {
        throw ApiError.conflict("A session already exists for these timestamps");
      }
      return { ...previous, source };
    }

    const record = { ...input, userId, dateKey: dateAt(start) };
    const overlaps = await sessions().find({
      userId,
      startedAt: { $lt: input.endedAt },
      endedAt: { $gt: input.startedAt },
    }, { session }).toArray();
    const requestedIntervals = input.intervals?.length
      ? input.intervals.map(({ startedAt, endedAt }) => ({
          startedAt: startedAt.getTime(), endedAt: endedAt.getTime(),
        }))
      : [{ startedAt: start, endedAt: input.endedAt.getTime() }];
    const creditedIntervals = subtractIntervals(
      requestedIntervals,
      overlaps.flatMap(coveredIntervals)
    );
    const allocations = creditedIntervals.flatMap(({ startedAt, endedAt }) => {
      const seconds = Math.floor((endedAt - startedAt) / 1000);
      return seconds > 0
        ? splitSession(startedAt, endedAt, seconds, timezone)
        : [];
    });
    const addedSeconds = allocations.reduce((total, allocation) => total + allocation.seconds, 0);
    const { insertedId } = await sessions().insertOne(record, { session });
    let bonuses = 0;
    for (const { dateKey, seconds } of allocations) {
      const day = await days().findOneAndUpdate({ userId, dateKey }, {
        $inc: { totalSeconds: seconds },
        $setOnInsert: {
          goalSecondsSnapshot: goalAt(profile, dateKey) * 60,
          goalMet: false,
          goalBonusAwarded: false,
        },
      }, { session, upsert: true, returnDocument: "after" });
      if (!day) throw ApiError.internal("Study day could not be updated");
      bonuses += await setDayGoal(day, day.goalSecondsSnapshot, session);
    }
    await updateProgress(profile, today, addedSeconds, bonuses, session);
    return { ...record, _id: insertedId };
  });
}

async function setDayGoal(day: StudyDay, goalSecondsSnapshot: number, session: ClientSession) {
  const goalMet = day.totalSeconds >= goalSecondsSnapshot;
  const award = goalMet && !day.goalBonusAwarded;
  await days().updateOne({ userId: day.userId, dateKey: day.dateKey }, {
    $set: { goalSecondsSnapshot, goalMet, goalBonusAwarded: day.goalBonusAwarded || award },
  }, { session });
  return Number(award);
}

export async function listSessions(userId: string, { limit, cursor }: SessionQuery) {
  const anchor = cursor ? await sessions().findOne({ userId, _id: new ObjectId(cursor) }) : null;
  if (cursor && !anchor) throw ApiError.badRequest("Invalid session cursor");
  const filter = anchor ? { userId, $or: [
    { endedAt: { $lt: anchor.endedAt } },
    { endedAt: anchor.endedAt, _id: { $lt: anchor._id } },
  ] } : { userId };
  const results = await sessions().find(filter).sort({ endedAt: -1, _id: -1 }).limit(limit + 1).toArray();
  const items = results.slice(0, limit).map((record) => ({ ...record, source: record.source ?? "full" }));
  return { items, nextCursor: results.length > limit ? items.at(-1)?._id.toHexString() : null };
}

export async function getPomodoroSettings(userId: string): Promise<PomodoroSettings> {
  const profile = await profiles().findOne({ _id: userId }, { projection: { pomodoroSettings: 1 } });
  return { ...POMODORO_DEFAULTS, ...profile?.pomodoroSettings };
}

export function updatePomodoroSettings(userId: string, input: PomodoroSettingsInput): Promise<PomodoroSettings> {
  return writeStudy(userId, async (profile, session) => {
    const pomodoroSettings = { ...POMODORO_DEFAULTS, ...profile.pomodoroSettings, ...input };
    await profiles().updateOne({ _id: userId }, { $set: { pomodoroSettings } }, { session });
    return pomodoroSettings;
  });
}

export async function getGoal(userId: string) {
  const profile = await profiles().findOne({ _id: userId });
  return { dailyGoalMinutes: profile?.dailyGoalMinutes ?? DEFAULT_GOAL };
}

export function updateGoal(userId: string, dailyGoalMinutes: number, timezone: string) {
  const today = dayFormatter(timezone)(Date.now());
  return writeStudy(userId, async (profile, session) => {
    profile.dailyGoalMinutes = dailyGoalMinutes;
    profile.goalHistory = [
      ...profile.goalHistory.filter(({ dateKey }) => dateKey < today),
      { dateKey: today, minutes: dailyGoalMinutes },
    ];
    const affected = await days().find({ userId, dateKey: { $gte: today } }, { session }).toArray();
    let bonuses = 0;
    for (const day of affected) {
      bonuses += await setDayGoal(day, dailyGoalMinutes * 60, session);
    }
    await updateProgress(profile, today, 0, bonuses, session);
    return { dailyGoalMinutes };
  });
}

export async function getSummary(userId: string, timezone: string) {
  const today = dayFormatter(timezone)(Date.now());
  const weekday = new Date(today).getUTCDay();
  const weekStart = shiftDay(today, -((weekday + 6) % 7));
  const monthStart = today.slice(0, 7) + "-01";
  const [storedProfile, history] = await getMongoClient().withSession({ snapshot: true }, async (session) => {
    const profile = await profiles().findOne({ _id: userId }, { session });
    const history = await days().find({ userId, dateKey: { $lte: today } }, { session })
      .sort({ dateKey: 1 }).toArray();
    return [profile, history] as const;
  });
  const profile = storedProfile ?? defaults;
  const todayRow = history.at(-1)?.dateKey === today ? history.at(-1) : undefined;
  const streak = streaks(history, today);
  const sumSince = (start: string) => history.reduce(
    (sum, day) => day.dateKey >= start ? sum + day.totalSeconds : sum, 0
  );
  return {
    todaySeconds: todayRow?.totalSeconds ?? 0,
    weekSeconds: sumSince(weekStart),
    monthSeconds: sumSince(monthStart),
    currentStreak: streak.current,
    longestStreak: streak.longest,
    dailyGoalMinutes: profile.dailyGoalMinutes,
    goalMetToday: todayRow ? todayRow.totalSeconds >= todayRow.goalSecondsSnapshot : false,
    xp: profile.xp,
    level: Math.floor(profile.xp / 500) + 1,
    nextMilestone: MILESTONES.find(({ days }) => !profile.awardedMilestones.includes(days)) ?? null,
  };
}

export async function getCalendar(userId: string, { from, to }: CalendarQuery) {
  const [storedProfile, history] = await getMongoClient().withSession({ snapshot: true }, async (session) => {
    const profile = await profiles().findOne({ _id: userId }, { session });
    const history = await days().find({ userId, dateKey: { $gte: from, $lte: to } }, { session }).toArray();
    return [profile, history] as const;
  });
  const byDate = new Map(history.map((day) => [day.dateKey, day]));
  const calendar = [];
  for (let dateKey = from; dateKey <= to; dateKey = shiftDay(dateKey, 1)) {
    const day = byDate.get(dateKey);
    calendar.push({
      dateKey,
      totalSeconds: day?.totalSeconds ?? 0,
      goalSecondsSnapshot: day?.goalSecondsSnapshot ?? goalAt(storedProfile ?? defaults, dateKey) * 60,
      goalMet: day?.goalMet ?? false,
    });
    if (dateKey === to) break;
  }
  return calendar;
}
