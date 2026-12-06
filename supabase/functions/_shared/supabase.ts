import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export interface VerifiedMember {
  id: string;
  email: string | null;
  username: string;
  display_name: string;
  role: 'admin' | 'member';
  status: 'active' | 'pending' | 'suspended';
}

let cachedAdmin: SupabaseClient | null = null;

export function getSupabaseUrl(): string {
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) throw new Error('Missing SUPABASE_URL environment variable.');
  return url;
}

export function getSupabaseAdminClient(): SupabaseClient {
  if (cachedAdmin) return cachedAdmin;
  const url = getSupabaseUrl();
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceKey) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY environment variable.');
  }
  cachedAdmin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAdmin;
}

/**
 * Verifies the Bearer JWT via Supabase Auth and ensures the member profile is active.
 */
export async function verifyActiveMemberRequest(req: Request): Promise<VerifiedMember | null> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
  const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
  if (!match) return null;

  const token = match[1].trim();
  if (!token) return null;

  const admin = getSupabaseAdminClient();
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) {
    return null;
  }

  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, username, display_name, role, status')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr || !profile || profile.status !== 'active') {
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
