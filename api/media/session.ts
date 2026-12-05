import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildMediaCookieHeader,
  createSignedMediaCookieValue,
  sendError,
  sendJson,
} from '../_lib/http.js';
import { verifyActiveMemberRequest } from '../_lib/supabase.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', buildMediaCookieHeader(req, '', 0));
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== 'POST') {
    sendError(res, 405, 'Method not allowed.');
    return;
  }

  try {
    const member = await verifyActiveMemberRequest(req);
    if (!member) {
      sendError(res, 401, 'Authentication required.');
      return;
    }

    const cookieValue = createSignedMediaCookieValue(member.id);
    res.setHeader('Set-Cookie', buildMediaCookieHeader(req, cookieValue, 60 * 60 * 12));
    sendJson(res, 200, { ok: true });
  } catch (err) {
    sendError(res, 500, (err as Error).message || 'Failed to establish media session.');
  }
}
