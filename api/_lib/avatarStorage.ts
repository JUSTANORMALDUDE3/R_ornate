import { getSupabaseAdminClient } from './supabase.js';

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

export interface ParsedAvatarImage {
  buffer: Buffer;
  mime: 'image/webp' | 'image/png' | 'image/jpeg';
  ext: 'webp' | 'png' | 'jpg';
}

export class AvatarValidationError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

/**
 * Validates actual file magic bytes rather than trusting MIME header or file extension.
 */
function detectMagicImageFormat(buf: Buffer): Pick<ParsedAvatarImage, 'mime' | 'ext'> | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

export function parseAvatarDataUrl(dataUrl: string): ParsedAvatarImage {
  const match = dataUrl.match(/^data:(image\/(?:webp|png|jpeg|jpg));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new AvatarValidationError(400, 'Only JPEG, PNG, and WebP images are supported.');
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_AVATAR_BYTES) {
    throw new AvatarValidationError(400, 'Profile picture must be 2 MB or smaller.');
  }

  const detected = detectMagicImageFormat(buffer);
  if (!detected) {
    throw new AvatarValidationError(400, 'File content is not a valid JPEG, PNG, or WebP image.');
  }

  return { buffer, mime: detected.mime, ext: detected.ext };
}

/**
 * Uploads a validated avatar buffer to the 'avatars' bucket under {userId}/,
 * updates profiles.avatar_url and profiles.avatar_path, rolls back orphan objects on DB failure,
 * and cleans up any previously owned avatar only after the replacement succeeds.
 */
export async function uploadAvatarForUser(
  userId: string,
  parsed: ParsedAvatarImage
): Promise<{ avatarUrl: string; avatarPath: string }> {
  const admin = getSupabaseAdminClient();

  const { data: currentProfile } = await admin
    .from('profiles')
    .select('avatar_path')
    .eq('id', userId)
    .maybeSingle();

  const oldPath = typeof currentProfile?.avatar_path === 'string' ? currentProfile.avatar_path : null;
  const newPath = `${userId}/profile-${Date.now()}.${parsed.ext}`;

  const { error: uploadErr } = await admin.storage.from('avatars').upload(newPath, parsed.buffer, {
    contentType: parsed.mime,
    cacheControl: '31536000',
    upsert: false,
  });

  if (uploadErr) {
    throw new AvatarValidationError(
      500,
      'Could not store profile picture. Existing avatar was preserved.'
    );
  }

  const { data: urlData } = admin.storage.from('avatars').getPublicUrl(newPath);
  const publicUrl = urlData.publicUrl;

  const { error: profErr } = await admin
    .from('profiles')
    .update({ avatar_url: publicUrl, avatar_path: newPath })
    .eq('id', userId);

  if (profErr) {
    await admin.storage.from('avatars').remove([newPath]).catch(() => undefined);
    throw new AvatarValidationError(500, 'Could not update profile picture reference.');
  }

  if (oldPath && oldPath !== newPath && oldPath.startsWith(`${userId}/`)) {
    await admin.storage.from('avatars').remove([oldPath]).catch(() => undefined);
  }

  return { avatarUrl: publicUrl, avatarPath: newPath };
}

export async function removeAvatarForUser(userId: string): Promise<void> {
  const admin = getSupabaseAdminClient();

  const { data: currentProfile } = await admin
    .from('profiles')
    .select('avatar_path')
    .eq('id', userId)
    .maybeSingle();

  const oldPath = typeof currentProfile?.avatar_path === 'string' ? currentProfile.avatar_path : null;

  const { error: clearErr } = await admin
    .from('profiles')
    .update({ avatar_url: null, avatar_path: null })
    .eq('id', userId);

  if (clearErr) {
    throw new AvatarValidationError(500, 'Could not clear profile picture.');
  }

  if (oldPath && oldPath.startsWith(`${userId}/`)) {
    await admin.storage.from('avatars').remove([oldPath]).catch(() => undefined);
  }
}
