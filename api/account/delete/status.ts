import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AccountDeletionHttpError,
  getDeletionJobStatus,
  verifyDeletionJobToken,
} from '../../_lib/accountDeletion.js';
import { sendError, sendJson } from '../../_lib/http.js';
import { verifyActiveMemberRequest } from '../../_lib/supabase.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendError(res, 405, 'Method not allowed.');
    return;
  }

  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const jobId = (urlObj.searchParams.get('jobId') || '').trim();
    const tokenHeader = req.headers['x-deletion-job-token'];
    const jobToken = Array.isArray(tokenHeader) ? tokenHeader[0] : tokenHeader;

    const verifiedToken = verifyDeletionJobToken(jobToken);
    const caller = await verifyActiveMemberRequest(req);

    const expectedUserId = caller?.id || verifiedToken?.userId;
    if (!expectedUserId || !jobId) {
      sendError(res, 401, 'Authentication required.');
      return;
    }
    if (verifiedToken && (verifiedToken.jobId !== jobId || verifiedToken.userId !== expectedUserId)) {
      sendError(res, 403, 'Access denied.');
      return;
    }

    const job = await getDeletionJobStatus(jobId, expectedUserId);
    sendJson(res, 200, { job });
  } catch (err) {
    if (err instanceof AccountDeletionHttpError) {
      sendJson(res, err.statusCode, { error: err.message, code: err.code });
      return;
    }
    sendError(res, 500, 'Could not fetch deletion job status.');
  }
}
