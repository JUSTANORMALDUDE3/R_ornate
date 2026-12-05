import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  getSessionProfile,
  SESSION_COOKIE_NAME,
  type AuthenticatedProfile,
} from '../auth/session.js';

declare global {
  namespace Express {
    interface Request {
      user: AuthenticatedProfile | null;
      db: DatabaseSync;
    }
  }
}

export function attachContext(db: DatabaseSync) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.db = db;
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    req.user = getSessionProfile(db, rawToken);
    next();
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges are required for this action.' });
    return;
  }
  next();
}
