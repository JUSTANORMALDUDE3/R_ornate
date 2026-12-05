import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { uploadBufferToDrive, validateMediaDescriptor } from '../_lib/googleDrive.js';
import { readJsonBody, sendError, sendJson } from '../_lib/http.js';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../_lib/supabase.js';

interface DirectUploadBody {
  dataUrl?: string;
  fileName?: string;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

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

    const body = await readJsonBody<DirectUploadBody>(req, 6 * 1024 * 1024);
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);

    if (!match) {
      sendError(res, 400, 'Only PNG, JPEG, WEBP, and GIF images are supported.');
      return;
    }

    const mimeType = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    const { mediaKind } = validateMediaDescriptor(mimeType, buffer.length);

    const ext = MIME_TO_EXT[mimeType] || 'png';
    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim().slice(0, 180)
        : `image-${crypto.randomUUID().slice(0, 8)}.${ext}`;

    const driveFile = await uploadBufferToDrive({
      fileName,
      mimeType,
      mediaKind,
      buffer,
      uploadedBy: member.id,
    });

    const admin = getSupabaseAdminClient();
    const { data: inserted, error: insErr } = await admin
      .from('media_attachments')
      .insert({
        post_id: null,
        uploader_id: member.id,
        storage_provider: 'google_drive',
        drive_file_id: driveFile.id,
        file_name: fileName,
        mime_type: mimeType,
        media_kind: mediaKind,
        file_size: driveFile.size,
        public_url: `/api/media/${driveFile.id}`,
      })
      .select('id, file_name, mime_type, media_kind, file_size')
      .single();

    if (insErr || !inserted) {
      throw new Error(insErr?.message || 'Failed to record uploaded image.');
    }

    const url = `/api/media/${inserted.id}`;
    await admin.from('media_attachments').update({ public_url: url }).eq('id', inserted.id);

    sendJson(res, 201, {
      url,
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
    sendError(res, 400, (err as Error).message || 'Could not upload image.');
  }
}
