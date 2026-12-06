export type MediaKind = 'image' | 'video';

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

const ALLOWED_VIDEO_MIME = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
]);

export interface DriveFolders {
  rootId: string;
  imagesId: string;
  videosId: string;
  textId: string;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  parents?: string[];
}

let cachedToken: { accessToken: string; expiresAtMs: number } | null = null;
let cachedFolders: DriveFolders | null = null;

function requireGoogleConfig() {
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  const refreshToken = Deno.env.get('GOOGLE_REFRESH_TOKEN');
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or GOOGLE_REFRESH_TOKEN.');
  }
  return { clientId, clientSecret, refreshToken };
}

export function validateMediaDescriptor(mimeType: string, fileSize: number): { mediaKind: MediaKind } {
  const normalized = mimeType.toLowerCase().trim();
  if (!Number.isFinite(fileSize) || fileSize <= 0) {
    throw new Error('File appears to be empty.');
  }

  if (ALLOWED_IMAGE_MIME.has(normalized)) {
    if (fileSize > MAX_IMAGE_BYTES) {
      throw new Error('Image size must be 4 MB or smaller.');
    }
    return { mediaKind: 'image' };
  }

  if (ALLOWED_VIDEO_MIME.has(normalized)) {
    if (fileSize > MAX_VIDEO_BYTES) {
      throw new Error('Video size must be 25 MB or smaller.');
    }
    return { mediaKind: 'video' };
  }

  throw new Error('Unsupported file type. Upload PNG, JPEG, WEBP, GIF images or MP4, WEBM, MOV, OGG videos.');
}

export async function getDriveAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAtMs - 60_000) {
    return cachedToken.accessToken;
  }

  const { clientId, clientSecret, refreshToken } = requireGoogleConfig();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Failed to authenticate with Google Drive.');
  }

  cachedToken = {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + (data.expires_in ?? 3500) * 1000,
  };
  return cachedToken.accessToken;
}

async function findOrCreateFolder(accessToken: string, name: string, parentId?: string): Promise<string> {
  const queryParts = [
    `name='${name}'`,
    "mimeType='application/vnd.google-apps.folder'",
    'trashed=false',
    parentId ? `'${parentId}' in parents` : "'root' in parents",
  ];

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(queryParts.join(' and '))}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchRes.ok && searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
      appProperties: { app: 'r-ornate' },
    }),
  });
  const created = (await createRes.json()) as { id?: string; error?: { message?: string } };
  if (!createRes.ok || !created.id) {
    throw new Error(created.error?.message || `Failed to create Drive folder "${name}".`);
  }
  return created.id;
}

export async function ensureDriveFolders(): Promise<DriveFolders> {
  if (cachedFolders) return cachedFolders;

  const accessToken = await getDriveAccessToken();
  const configuredRoot = Deno.env.get('GOOGLE_DRIVE_FOLDER_ID')?.trim();
  const rootId = configuredRoot || (await findOrCreateFolder(accessToken, 'R-ornate-Media'));

  const [imagesId, videosId, textId] = await Promise.all([
    findOrCreateFolder(accessToken, 'images', rootId),
    findOrCreateFolder(accessToken, 'videos', rootId),
    findOrCreateFolder(accessToken, 'text', rootId),
  ]);

  cachedFolders = { rootId, imagesId, videosId, textId };
  return cachedFolders;
}

export async function createResumableUploadSession(params: {
  fileName: string;
  mimeType: string;
  fileSize: number;
  mediaKind: MediaKind;
  uploadedBy: string;
  origin?: string;
}): Promise<{ uploadUrl: string; targetFolderId: string }> {
  const accessToken = await getDriveAccessToken();
  const folders = await ensureDriveFolders();
  const targetFolderId = params.mediaKind === 'video' ? folders.videosId : folders.imagesId;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': params.mimeType,
    'X-Upload-Content-Length': String(params.fileSize),
  };
  if (params.origin) {
    headers.Origin = params.origin;
  }

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,parents',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: params.fileName,
        parents: [targetFolderId],
        appProperties: {
          app: 'r-ornate',
          mediaKind: params.mediaKind,
          uploadedBy: params.uploadedBy,
        },
      }),
    }
  );

  const uploadUrl = res.headers.get('location');
  if (!res.ok || !uploadUrl) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to initiate Google Drive upload (${res.status}): ${errText}`);
  }

  return { uploadUrl, targetFolderId };
}

export async function uploadBytesToDrive(params: {
  fileName: string;
  mimeType: string;
  mediaKind: MediaKind;
  bytes: Uint8Array;
  uploadedBy: string;
}): Promise<DriveFileMeta> {
  const accessToken = await getDriveAccessToken();
  const folders = await ensureDriveFolders();
  const targetFolderId = params.mediaKind === 'video' ? folders.videosId : folders.imagesId;

  const boundary = `r_ornate_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadata = JSON.stringify({
    name: params.fileName,
    parents: [targetFolderId],
    appProperties: {
      app: 'r-ornate',
      mediaKind: params.mediaKind,
      uploadedBy: params.uploadedBy,
    },
  });

  const enc = new TextEncoder();
  const prefix = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`
  );
  const suffix = enc.encode(`\r\n--${boundary}--`);
  const body = new Blob([prefix, params.bytes as Uint8Array<ArrayBuffer>, suffix]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,parents',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(body.size),
      },
      body,
    }
  );

  const data = (await res.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    size?: string;
    parents?: string[];
    error?: { message?: string };
  };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || 'Google Drive upload failed.');
  }

  return {
    id: data.id,
    name: data.name || params.fileName,
    mimeType: data.mimeType || params.mimeType,
    size: Number(data.size || params.bytes.length),
    parents: data.parents,
  };
}

export async function getDriveFileMetadata(driveFileId: string): Promise<DriveFileMeta> {
  const accessToken = await getDriveAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?fields=id,name,mimeType,size,parents,trashed`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = (await res.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    size?: string;
    parents?: string[];
    trashed?: boolean;
    error?: { message?: string };
  };

  if (!res.ok || !data.id || data.trashed) {
    throw new Error(data.error?.message || 'Drive media file not found.');
  }

  return {
    id: data.id,
    name: data.name || 'media',
    mimeType: data.mimeType || 'application/octet-stream',
    size: Number(data.size || 0),
    parents: data.parents,
  };
}

export async function deleteDriveFile(driveFileId: string): Promise<void> {
  const accessToken = await getDriveAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to delete Drive file (${res.status}): ${text}`);
  }
}
