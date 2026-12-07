import { Router } from "express";
import { attachSession, requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  getCalendarHandler, getGoalHandler, getPomodoroSettingsHandler, getSummaryHandler,
  listSessionsHandler, recordSessionHandler, updateGoalHandler, updatePomodoroSettingsHandler,
} from "./study.controller";
import {
  calendarQuery, emptyBody, goalBody, pomodoroSettingsBody, sessionBody, sessionQuery, timezoneQuery,
} from "./study.schemas";

export const studyRouter: Router = Router();

studyRouter.use(attachSession, requireAuth);

studyRouter.post("/sessions", validate("query", timezoneQuery), validate("body", sessionBody), recordSessionHandler);
studyRouter.get("/sessions", validate("query", sessionQuery), validate("body", emptyBody), listSessionsHandler);
studyRouter.get("/goal", validate("query", timezoneQuery), validate("body", emptyBody), getGoalHandler);
studyRouter.patch("/goal", validate("query", timezoneQuery), validate("body", goalBody), updateGoalHandler);
studyRouter.get(
  "/pomodoro-settings",
  validate("query", timezoneQuery),
  validate("body", emptyBody),
  getPomodoroSettingsHandler
);
studyRouter.patch(
  "/pomodoro-settings",
  validate("query", timezoneQuery),
  validate("body", pomodoroSettingsBody),
  updatePomodoroSettingsHandler
);
studyRouter.get("/summary", validate("query", timezoneQuery), validate("body", emptyBody), getSummaryHandler);
studyRouter.get("/calendar", validate("query", calendarQuery), validate("body", emptyBody), getCalendarHandler);
