import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ensureDriveFolders,
  getDriveFileMetadata,
  validateMediaDescriptor,
} from '../_lib/googleDrive.js';
import { readJsonBody, sendError, sendJson } from '../_lib/http.js';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../_lib/supabase.js';

interface CompleteUploadBody {
  driveFileId?: string;
  fileName?: string;
  mimeType?: string;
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

    const body = await readJsonBody<CompleteUploadBody>(req, 64 * 1024);
    const driveFileId = typeof body.driveFileId === 'string' ? body.driveFileId.trim() : '';
    if (!driveFileId) {
      sendError(res, 400, 'Missing driveFileId.');
      return;
    }

    const [folders, driveMeta] = await Promise.all([
      ensureDriveFolders(),
      getDriveFileMetadata(driveFileId),
    ]);

    const allowedParents = new Set([folders.imagesId, folders.videosId, folders.textId]);
    if (!driveMeta.parents?.some((p) => allowedParents.has(p))) {
      sendError(res, 403, 'Uploaded file is not inside the R/ornate media folder.');
      return;
    }

    const effectiveMime =
      driveMeta.mimeType && driveMeta.mimeType !== 'application/octet-stream'
        ? driveMeta.mimeType
        : (typeof body.mimeType === 'string' ? body.mimeType.trim() : '');

    const { mediaKind } = validateMediaDescriptor(effectiveMime, driveMeta.size);
    const fileName =
      (typeof body.fileName === 'string' && body.fileName.trim()) || driveMeta.name || 'media';

    const admin = getSupabaseAdminClient();
    const { data: inserted, error: insErr } = await admin
      .from('media_attachments')
      .insert({
        post_id: null,
        uploader_id: member.id,
        storage_provider: 'google_drive',
        drive_file_id: driveMeta.id,
        file_name: fileName.slice(0, 180),
        mime_type: effectiveMime,
        media_kind: mediaKind,
        file_size: driveMeta.size,
        public_url: `/api/media/${driveMeta.id}`,
      })
      .select('id, file_name, mime_type, media_kind, file_size')
      .single();

    if (insErr || !inserted) {
      throw new Error(insErr?.message || 'Failed to record media attachment.');
    }

    const url = `/api/media/${inserted.id}`;
    await admin.from('media_attachments').update({ public_url: url }).eq('id', inserted.id);

    sendJson(res, 201, {
      media: {
        id: inserted.id,
        url,
        mediaKind: inserted.media_kind,
        fileName: inserted.file_name,
        mimeType: inserted.mime_type,
        fileSize: inserted.file_size,
      },
    });
  } catch (err) {
    sendError(res, 400, (err as Error).message || 'Could not finalize uploaded media.');
  }
}
