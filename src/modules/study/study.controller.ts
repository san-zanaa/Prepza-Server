import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  getCalendar, getGoal, getPomodoroSettings, getSummary, listSessions, recordSession, updateGoal,
  updatePomodoroSettings,
} from "./study.service.js";
import type {
  CalendarQuery, GoalInput, PomodoroSettingsInput, SessionInput, SessionQuery, TimezoneQuery,
} from "./study.schemas.js";

function requireUserId(req: Request): string {
  if (!req.user) throw ApiError.unauthorized("You must be signed in to access this resource");
  return req.user.id;
}

export const recordSessionHandler = asyncHandler(async (req: Request, res: Response) => {
  const { timezone } = req.query as TimezoneQuery;
  const data = await recordSession(requireUserId(req), req.body as SessionInput, timezone);
  ApiResponse.created(res, data, "Study session recorded");
});

export const listSessionsHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await listSessions(requireUserId(req), req.query as unknown as SessionQuery);
  ApiResponse.success(res, data, "Study sessions fetched");
});

export const getGoalHandler = asyncHandler(async (req: Request, res: Response) => {
  ApiResponse.success(res, await getGoal(requireUserId(req)), "Study goal fetched");
});

export const updateGoalHandler = asyncHandler(async (req: Request, res: Response) => {
  const { timezone } = req.query as TimezoneQuery;
  const { dailyGoalMinutes } = req.body as GoalInput;
  const data = await updateGoal(requireUserId(req), dailyGoalMinutes, timezone);
  ApiResponse.success(res, data, "Study goal updated");
});

export const getPomodoroSettingsHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await getPomodoroSettings(requireUserId(req));
  ApiResponse.success(res, data, "Pomodoro settings fetched");
});

export const updatePomodoroSettingsHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await updatePomodoroSettings(requireUserId(req), req.body as PomodoroSettingsInput);
  ApiResponse.success(res, data, "Pomodoro settings updated");
});

export const getSummaryHandler = asyncHandler(async (req: Request, res: Response) => {
  const { timezone } = req.query as TimezoneQuery;
  ApiResponse.success(res, await getSummary(requireUserId(req), timezone), "Study summary fetched");
});

export const getCalendarHandler = asyncHandler(async (req: Request, res: Response) => {
  const data = await getCalendar(requireUserId(req), req.query as CalendarQuery);
  ApiResponse.success(res, data, "Study calendar fetched");
});
