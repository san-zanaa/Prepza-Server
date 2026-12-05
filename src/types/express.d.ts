import type { Session, User } from "better-auth";

/**
 * Global augmentation of Express' `Request`.
 *
 * `requireAuth` populates `req.user` / `req.session` only after a session has
 * been verified; every other handler must treat them as possibly undefined and
 * go through `requireAuth` first.
 */
declare global {
  namespace Express {
    interface Request {
      user?: User;
      session?: Session;
    }
  }
}

export {};
