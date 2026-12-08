import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

// Server-only. Resolves who is calling an API route from their bearer token.
// The role comes only from public.users (read with the service role). It is
// never taken from user_metadata, which any user can change for themselves;
// a database trigger stops users changing their own users.role as well.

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
  const campaignManagerType = typeof platformUser?.campaign_manager_type === 'string' && platformUser.campaign_manager_type.trim()
    ? platformUser.campaign_manager_type
    : null;

  return {
    ok: true,
    value: { user: userData.user, role: storedRole, campaignManagerType, adminClient },
  };
}

export const isBrandOrAdmin = (role: string) => role === 'brand' || role === 'admin' || role === 'campaign_manager';

/**
 * Who may manage a campaign (answer join requests, set fees, invite, review):
 * its brand owner, an admin, or — for campaigns created in RollerKluster,
 * which have no brand owner — any RollerKluster operator account (role
 * brand). Mirrors current_user_can_manage_campaign() in the database.
 */
export function canManageCampaign(caller: RequestUser, brandOwnerId: string | null | undefined) {
  if (caller.role === 'admin' || caller.role === 'campaign_manager') return true;
  if (!isBrandOrAdmin(caller.role)) return false;
  if (brandOwnerId) return brandOwnerId === caller.user.id;
  return true;
}
