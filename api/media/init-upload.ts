import type { IncomingMessage, ServerResponse } from 'node:http';
import { createResumableUploadSession, validateMediaDescriptor } from '../_lib/googleDrive.js';
import { readJsonBody, sendError, sendJson } from '../_lib/http.js';
import { verifyActiveMemberRequest } from '../_lib/supabase.js';

interface InitUploadBody {
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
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

    const body = await readJsonBody<InitUploadBody>(req, 64 * 1024);
    const fileName = typeof body.fileName === 'string' && body.fileName.trim()
      ? body.fileName.trim().slice(0, 180)
      : 'upload';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
    const fileSize = typeof body.fileSize === 'number' ? body.fileSize : 0;

    const { mediaKind } = validateMediaDescriptor(mimeType, fileSize);
    const originHeader = Array.isArray(req.headers.origin)
      ? req.headers.origin[0]
      : req.headers.origin;

    const { uploadUrl } = await createResumableUploadSession({
      fileName,
      mimeType,
      fileSize,
      mediaKind,
      uploadedBy: member.id,
      origin: originHeader,
    });

    sendJson(res, 200, { uploadUrl, mediaKind });
  } catch (err) {
    sendError(res, 400, (err as Error).message || 'Could not initiate media upload.');
  }
}
