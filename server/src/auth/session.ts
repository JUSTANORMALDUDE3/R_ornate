import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { env } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'r_ornate_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function hashToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', env.sessionSecret)
    .update(rawToken)
    .digest('hex');
}

export function createSession(db: DatabaseSync, profileId: string): { token: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO sessions (id, profile_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(tokenHash, profileId, expiresAt, now.toISOString());

  return { token: rawToken, expiresAt };
}

export interface AuthenticatedProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
  bio: string;
  role: 'admin' | 'member';
  status: 'active' | 'suspended';
  created_at: string;
}

export function getSessionProfile(db: DatabaseSync, rawToken: string | undefined): AuthenticatedProfile | null {
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT
         p.id,
         p.username,
         p.display_name,
         p.avatar_url,
         p.avatar_color,
         p.bio,
         p.role,
         p.status,
         p.created_at,
         s.expires_at
       FROM sessions s
       JOIN profiles p ON p.id = s.profile_id
       WHERE s.id = ?`
    )
    .get(tokenHash) as (AuthenticatedProfile & { expires_at: string }) | undefined;

  if (!row) {
    return null;
  }

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(tokenHash);
    return null;
  }

  if (row.status !== 'active') {
    return null;
  }

  const { expires_at: _ignored, ...profile } = row;
  return profile;
}

export function deleteSession(db: DatabaseSync, rawToken: string | undefined): void {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE id = ?').run(tokenHash);
}
