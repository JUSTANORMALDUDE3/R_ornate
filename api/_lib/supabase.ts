import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface VerifiedMember {
  id: string;
  email: string | null;
  username: string;
  display_name: string;
  role: 'admin' | 'member';
  status: 'active' | 'pending' | 'suspended';
}

export interface BearerRequestLike {
  headers: Record<string, string | string[] | undefined>;
}

let cachedAdminClient: SupabaseClient | null = null;

/**
 * Returns a server-only Supabase client authenticated with the secret/service-role key.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (cachedAdminClient) {
    return cachedAdminClient;
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
  }

  cachedAdminClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedAdminClient;
}

/**
 * Verifies a Supabase Bearer token from an API request and returns the active member profile.
 */
export async function verifyActiveMemberRequest(req: BearerRequestLike): Promise<VerifiedMember | null> {
  const authHeader = req.headers.authorization || (req.headers as Record<string, string | string[] | undefined>).Authorization;
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  const bearerMatch = typeof raw === 'string' ? raw.match(/^Bearer\s+(.+)$/i) : null;
  if (!bearerMatch) {
    return null;
  }

  const token = bearerMatch[1].trim();
  if (!token) {
    return null;
  }

  const admin = getSupabaseAdminClient();
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) {
    console.warn('[auth] verifyActiveMemberRequest getUser failed:', userErr?.message || 'no user');
    return null;
  }

  const { data: profile, error: profileErr } = await admin
    .from('profiles')
    .select('id, username, display_name, role, status')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profileErr || !profile || profile.status !== 'active') {
    return null;
  }

  return {
    id: profile.id,
    email: userData.user.email ?? null,
    username: profile.username,
    display_name: profile.display_name,
    role: profile.role,
    status: profile.status,
  };
}
