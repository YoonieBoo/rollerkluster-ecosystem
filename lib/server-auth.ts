import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

// Server-only. Resolves who is calling an API route from their bearer token.
// The role comes from public.users (read with the service role), falling back
// to the sign-up metadata only when no users row exists yet.

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export type RequestUser = {
  user: User;
  role: string;
  /** Set for RollerKluster campaign managers (e.g. 'DDI', 'General'). */
  campaignManagerType: string | null;
  adminClient: SupabaseClient;
};

export type RequestUserResult =
  | { ok: true; value: RequestUser }
  | { ok: false; status: number; error: string };

export async function getRequestUser(request: Request): Promise<RequestUserResult> {
  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return { ok: false, status: 500, error: 'Supabase server configuration is missing.' };
  }
  const accessToken = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!accessToken) return { ok: false, status: 401, error: 'Missing authentication token.' };

  const authClient = createClient(supabaseUrl, supabaseAnonKey);
  const { data: userData, error: userError } = await authClient.auth.getUser(accessToken);
  if (userError || !userData.user) return { ok: false, status: 401, error: 'Invalid authentication token.' };

  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey);
  const { data: platformUser } = await adminClient
    .from('users')
    .select('role, campaign_manager_type')
    .eq('id', userData.user.id)
    .maybeSingle();

  const storedRole = typeof platformUser?.role === 'string' ? platformUser.role : '';
  const metadataRole = typeof userData.user.user_metadata?.role === 'string' ? userData.user.user_metadata.role : '';
  const campaignManagerType = typeof platformUser?.campaign_manager_type === 'string' && platformUser.campaign_manager_type.trim()
    ? platformUser.campaign_manager_type
    : null;

  return {
    ok: true,
    value: { user: userData.user, role: storedRole || metadataRole, campaignManagerType, adminClient },
  };
}

export const isBrandOrAdmin = (role: string) => role === 'brand' || role === 'admin';

/**
 * Who may manage a campaign (answer join requests, set fees, invite):
 * its brand owner, an admin, or — for campaigns created in RollerKluster,
 * which have no brand owner — a campaign manager.
 */
export function canManageCampaign(caller: RequestUser, brandOwnerId: string | null | undefined) {
  if (caller.role === 'admin') return true;
  if (!isBrandOrAdmin(caller.role)) return false;
  if (brandOwnerId) return brandOwnerId === caller.user.id;
  return caller.campaignManagerType !== null;
}
