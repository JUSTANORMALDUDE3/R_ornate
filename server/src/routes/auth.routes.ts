import { Router } from 'express';
import { verifyPassword } from '../auth/password.js';
import {
  createSession,
  deleteSession,
  SESSION_COOKIE_NAME,
} from '../auth/session.js';
import { env } from '../config/env.js';

export const authRouter = Router();

authRouter.post('/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const row = req.db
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
         c.password_hash
       FROM profiles p
       JOIN auth_credentials c ON c.profile_id = p.id
       WHERE p.username = ?`
    )
    .get(username) as
    | {
        id: string;
        username: string;
        display_name: string;
        avatar_url: string | null;
        avatar_color: string;
        bio: string;
        role: 'admin' | 'member';
        status: 'active' | 'suspended';
        created_at: string;
        password_hash: string;
      }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  if (row.status !== 'active') {
    res.status(403).json({ error: 'This account is currently suspended.' });
    return;
  }

  const { token, expiresAt } = createSession(req.db, row.id);

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    expires: new Date(expiresAt),
    path: '/',
  });

  const { password_hash: _hash, ...profile } = row;
  res.json({ user: profile });
});

authRouter.post('/logout', (req, res) => {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(req.db, rawToken);
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  res.json({ user: req.user });
});
