import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getSupabaseAdminClient } from './supabase.js';

export const MEDIA_COOKIE_NAME = 'r_ornate_media';
const MEDIA_COOKIE_TTL_SEC = 60 * 60 * 12; // 12 hours

function getSigningSecret(): string {
  const secret = process.env.MEDIA_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY or MEDIA_COOKIE_SECRET.');
  }
  return secret;
}

export function createSignedMediaCookieValue(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + MEDIA_COOKIE_TTL_SEC * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedMediaCookieValue(token: string | undefined): { uid: string } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function buildMediaCookieHeader(req: IncomingMessage, value: string, maxAgeSec: number): string {
  const isSecure =
    process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${MEDIA_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/api/media',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export async function verifyMediaCookieMember(
  req: IncomingMessage
): Promise<{ id: string; role: 'admin' | 'member' } | null> {
  const cookies = parseCookies(req);
  const verified = verifySignedMediaCookieValue(cookies[MEDIA_COOKIE_NAME]);
  if (!verified) return null;

  const admin = getSupabaseAdminClient();
  const { data: profile, error } = await admin
    .from('profiles')
    .select('id, role, status')
    .eq('id', verified.uid)
    .maybeSingle();

  if (error || !profile || profile.status !== 'active') {
    return null;
  }

  return { id: profile.id, role: profile.role };
}

export async function readJsonBody<T = Record<string, unknown>>(
  req: IncomingMessage & { body?: unknown },
  maxBytes = 5 * 1024 * 1024
): Promise<T> {
  if (req.body && typeof req.body === 'object') {
    return req.body as T;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body || '{}') as T;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('Request payload exceeds maximum allowed size.');
    }
    chunks.push(buf);
  }

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(json);
}

export function sendError(res: ServerResponse, status: number, error: string): void {
  sendJson(res, status, { error });
}
