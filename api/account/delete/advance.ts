import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AccountDeletionHttpError,
  advanceDeletionJob,
  verifyDeletionJobToken,
} from '../../_lib/accountDeletion.js';
import { buildMediaCookieHeader, readJsonBody, sendError, sendJson } from '../../_lib/http.js';
import { verifyActiveMemberRequest } from '../../_lib/supabase.js';

interface AdvanceBody {
  jobId?: string;
  jobToken?: string;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendError(res, 405, 'Method not allowed.');
    return;
  }

  try {
    const caller = await verifyActiveMemberRequest(req);
    if (!caller) {
      sendError(res, 401, 'Authentication required.');
      return;
    }

    const body = await readJsonBody<AdvanceBody>(req, 16 * 1024);
    const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
    const jobToken = typeof body.jobToken === 'string' ? body.jobToken.trim() : '';

    const verified = verifyDeletionJobToken(jobToken);
    if (!verified || !jobId || verified.jobId !== jobId || verified.userId !== caller.id) {
      sendError(res, 403, 'Invalid or unauthorized deletion job session.');
      return;
    }

    const job = await advanceDeletionJob(jobId, caller.id);
    if (job.status === 'completed') {
      res.setHeader('Set-Cookie', buildMediaCookieHeader(req, '', 0));
    }

    sendJson(res, 200, { job });
  } catch (err) {
    if (err instanceof AccountDeletionHttpError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    sendError(res, 500, 'Could not advance account deletion.');
  }
}
