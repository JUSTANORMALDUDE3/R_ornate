import type { IncomingMessage, ServerResponse } from 'node:http';
import { deleteDriveFile, fetchDriveMediaContent } from '../_lib/googleDrive.js';
import { sendError, sendJson, verifyMediaCookieMember } from '../_lib/http.js';
import { getSupabaseAdminClient, verifyActiveMemberRequest } from '../_lib/supabase.js';

const MAX_STREAM_CHUNK_BYTES = 2 * 1024 * 1024; // Keep every response <= 2 MB (safe on Vercel free tier)

function extractIdFromRequest(req: IncomingMessage & { query?: { id?: string | string[] } }): string | null {
  const queryId = req.query?.id;
  if (typeof queryId === 'string' && queryId.trim()) {
    return queryId.trim();
  }
  const pathOnly = (req.url || '').split('?')[0];
  const segment = pathOnly.split('/').filter(Boolean).pop();
  return segment || null;
}

function buildClampedRange(rangeHeader: string | undefined, fileSize: number): string | undefined {
  if (!rangeHeader) return undefined;
  const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
  if (!match) return undefined;

  const start = Number(match[1]);
  if (!Number.isFinite(start) || start >= fileSize) return undefined;

  const requestedEnd = match[2] ? Number(match[2]) : start + MAX_STREAM_CHUNK_BYTES - 1;
  const maxAllowedEnd = start + MAX_STREAM_CHUNK_BYTES - 1;
  const clampedEnd = Math.min(requestedEnd, maxAllowedEnd, fileSize - 1);
  return `bytes=${start}-${clampedEnd}`;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const mediaId = extractIdFromRequest(req);
  if (!mediaId) {
    sendError(res, 400, 'Missing media id.');
    return;
  }

  try {
    const bearerMember = await verifyActiveMemberRequest(req);
    const cookieMember = bearerMember ? null : await verifyMediaCookieMember(req);
    const member = bearerMember || cookieMember;

    if (!member) {
      sendError(res, 401, 'Authentication required.');
      return;
    }

    const admin = getSupabaseAdminClient();
    const { data: media, error: mediaErr } = await admin
      .from('media_attachments')
      .select('id, post_id, uploader_id, drive_file_id, file_name, mime_type, media_kind, file_size')
      .eq('id', mediaId)
      .maybeSingle();

    if (mediaErr) throw new Error(mediaErr.message);
    if (!media) {
      sendError(res, 404, 'Media attachment not found.');
      return;
    }

    if (req.method === 'DELETE') {
      if (media.uploader_id !== member.id && member.role !== 'admin') {
        sendError(res, 403, 'You do not have permission to delete this media attachment.');
        return;
      }

      await deleteDriveFile(media.drive_file_id);
      const { error: delErr } = await admin.from('media_attachments').delete().eq('id', media.id);
      if (delErr) throw new Error(delErr.message);

      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method !== 'GET') {
      sendError(res, 405, 'Method not allowed.');
      return;
    }

    // Enforce visibility matching post status and soft-delete state
    if (!media.post_id) {
      if (media.uploader_id !== member.id && member.role !== 'admin') {
        sendError(res, 403, 'Access denied.');
        return;
      }
    } else {
      const { data: postRow } = await admin
        .from('posts')
        .select('author_id, status, deleted_at')
        .eq('id', media.post_id)
        .maybeSingle();

      if (!postRow && member.role !== 'admin') {
        sendError(res, 404, 'Media attachment not found.');
        return;
      }
      if (postRow?.deleted_at && member.role !== 'admin') {
        sendError(res, 404, 'Media attachment not found.');
        return;
      }
      if (postRow?.status === 'draft' && postRow.author_id !== member.id && member.role !== 'admin') {
        sendError(res, 403, 'Access denied.');
        return;
      }
    }

    const reqRange = Array.isArray(req.headers.range) ? req.headers.range[0] : req.headers.range;
    const clampedRange =
      reqRange
        ? buildClampedRange(reqRange, Number(media.file_size))
        : media.media_kind === 'video' && Number(media.file_size) > MAX_STREAM_CHUNK_BYTES
          ? `bytes=0-${Math.min(MAX_STREAM_CHUNK_BYTES - 1, Number(media.file_size) - 1)}`
          : undefined;

    const driveRes = await fetchDriveMediaContent(media.drive_file_id, clampedRange);
    if (!driveRes.ok && driveRes.status !== 206) {
      sendError(res, driveRes.status === 404 ? 404 : 502, 'Could not stream media from Google Drive.');
      return;
    }

    const buffer = Buffer.from(await driveRes.arrayBuffer());
    res.statusCode = driveRes.status;
    res.setHeader('Content-Type', media.mime_type);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Disposition', `inline; filename="${media.file_name.replace(/"/g, '')}"`);

    const contentRange = driveRes.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }

    res.end(buffer);
  } catch (err) {
    sendError(res, 500, (err as Error).message || 'Media proxy failed.');
  }
}
