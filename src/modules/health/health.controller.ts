import type { Request, Response } from "express";
import { pingDatabase } from "../../config/database.js";
import { env } from "../../config/env.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

const startedAt = Date.now();

export interface HealthPayload {
  status: "ok" | "degraded";
  service: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  checks: {
    database: "up" | "down";
  };
}

/**
 * `GET /api/health` — liveness + readiness in one call.
 * Returns 200 when the database answers, 503 otherwise so a load balancer can
 * pull the instance out of rotation.
 */
export async function getHealth(_req: Request, res: Response): Promise<void> {
  const dbUp = await pingDatabase();
  const payload: HealthPayload = {
    status: dbUp ? "ok" : "degraded",
    service: "prepza-server",
    environment: env.NODE_ENV,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
    checks: { database: dbUp ? "up" : "down" },
  };

  res.set("Cache-Control", "no-store");
  ApiResponse.success(res, payload, dbUp ? "Service is healthy" : "Service degraded", dbUp ? 200 : 503);
}
