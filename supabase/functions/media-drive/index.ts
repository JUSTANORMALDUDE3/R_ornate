import { decodeBase64Bytes } from '../_shared/avatarStorage.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/cors.ts';
import {
  createResumableUploadSession,
  deleteDriveFile,
  ensureDriveFolders,
  getDriveFileMetadata,
  uploadBytesToDrive,
  validateMediaDescriptor,
} from '../_shared/googleDrive.ts';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../_shared/supabase.ts';

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

async function insertDriveMediaRecord(params: {
  uploaderId: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  mediaKind: 'image' | 'video';
  fileSize: number;
}) {
  const admin = getSupabaseAdminClient();
  const { data: inserted, error: insErr } = await admin
    .from('media_attachments')
    .insert({
      post_id: null,
      uploader_id: params.uploaderId,
      storage_provider: 'google_drive',
      drive_file_id: params.driveFileId,
      file_name: params.fileName.slice(0, 180),
      mime_type: params.mimeType,
      media_kind: params.mediaKind,
      file_size: params.fileSize,
      public_url: `/api/media/${params.driveFileId}`,
    })
    .select('id, file_name, mime_type, media_kind, file_size')
    .single();

  if (insErr || !inserted) {
    throw new Error(insErr?.message || 'Failed to record media attachment.');
  }

  const url = `/api/media/${inserted.id}`;
  await admin.from('media_attachments').update({ public_url: url }).eq('id', inserted.id);

  return {
    id: inserted.id as string,
    url,
    mediaKind: inserted.media_kind as 'image' | 'video',
    fileName: inserted.file_name as string,
    mimeType: inserted.mime_type as string,
    fileSize: Number(inserted.file_size),
  };
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    const member = await verifyActiveMemberRequest(req);
    if (!member) {
      return errorResponse(401, 'Authentication required.');
    }

    const reqUrl = new URL(req.url);
    const action = reqUrl.searchParams.get('action') || '';

    if (req.method === 'DELETE') {
      const mediaId = (reqUrl.searchParams.get('id') || '').trim();
      if (!mediaId) return errorResponse(400, 'Missing media id.');

      const admin = getSupabaseAdminClient();
      const { data: media, error: mediaErr } = await admin
        .from('media_attachments')
        .select('id, uploader_id, drive_file_id')
        .eq('id', mediaId)
        .maybeSingle();

      if (mediaErr) throw new Error(mediaErr.message);
      if (!media) return errorResponse(404, 'Media attachment not found.');

      if (media.uploader_id !== member.id && member.role !== 'admin') {
        return errorResponse(403, 'You do not have permission to delete this media attachment.');
      }

      await deleteDriveFile(media.drive_file_id);
      const { error: delErr } = await admin.from('media_attachments').delete().eq('id', media.id);
      if (delErr) throw new Error(delErr.message);

      return jsonResponse({ ok: true });
    }

    if (req.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }

    if (action === 'init-upload') {
      const body = (await req.json().catch(() => ({}))) as {
        fileName?: string;
        mimeType?: string;
        fileSize?: number;
      };
      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 180)
          : 'upload';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
      const fileSize = typeof body.fileSize === 'number' ? body.fileSize : 0;

      const { mediaKind } = validateMediaDescriptor(mimeType, fileSize);
      const originHeader = req.headers.get('origin') || undefined;

      const { uploadUrl } = await createResumableUploadSession({
        fileName,
        mimeType,
        fileSize,
        mediaKind,
        uploadedBy: member.id,
        origin: originHeader,
      });

      return jsonResponse({ uploadUrl, mediaKind });
    }

    if (action === 'complete') {
      const body = (await req.json().catch(() => ({}))) as {
        driveFileId?: string;
        fileName?: string;
        mimeType?: string;
      };
      const driveFileId = typeof body.driveFileId === 'string' ? body.driveFileId.trim() : '';
      if (!driveFileId) return errorResponse(400, 'Missing driveFileId.');

      const [folders, driveMeta] = await Promise.all([
        ensureDriveFolders(),
        getDriveFileMetadata(driveFileId),
      ]);

      const allowedParents = new Set([folders.imagesId, folders.videosId, folders.textId]);
      if (!driveMeta.parents?.some((p) => allowedParents.has(p))) {
        return errorResponse(403, 'Uploaded file is not inside the R/ornate media folder.');
      }

      const effectiveMime =
        driveMeta.mimeType && driveMeta.mimeType !== 'application/octet-stream'
          ? driveMeta.mimeType
          : typeof body.mimeType === 'string'
            ? body.mimeType.trim()
            : '';

      const { mediaKind } = validateMediaDescriptor(effectiveMime, driveMeta.size);
      const fileName =
        (typeof body.fileName === 'string' && body.fileName.trim()) || driveMeta.name || 'media';

      const media = await insertDriveMediaRecord({
        uploaderId: member.id,
        driveFileId: driveMeta.id,
        fileName,
        mimeType: effectiveMime,
        mediaKind,
        fileSize: driveMeta.size,
      });

      return jsonResponse({ media }, 201);
    }

    if (action === 'upload') {
      const body = (await req.json().catch(() => ({}))) as {
        dataUrl?: string;
        fileName?: string;
      };
      const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
      const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);

      if (!match) {
        return errorResponse(400, 'Only PNG, JPEG, WEBP, and GIF images are supported.');
      }

      const mimeType = match[1];
      const bytes = decodeBase64Bytes(match[2]);
      const { mediaKind } = validateMediaDescriptor(mimeType, bytes.length);

      const ext = MIME_TO_EXT[mimeType] || 'png';
      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 180)
          : `image-${crypto.randomUUID().slice(0, 8)}.${ext}`;

      const driveFile = await uploadBytesToDrive({
        fileName,
        mimeType,
        mediaKind,
        bytes,
        uploadedBy: member.id,
      });

      const media = await insertDriveMediaRecord({
        uploaderId: member.id,
        driveFileId: driveFile.id,
        fileName,
        mimeType,
        mediaKind,
        fileSize: driveFile.size,
      });

      return jsonResponse({ url: media.url, media }, 201);
    }

    return errorResponse(404, 'Unknown media action.');
  } catch (err) {
    return errorResponse(400, err instanceof Error ? err.message : 'Media operation failed.');
  }
});
