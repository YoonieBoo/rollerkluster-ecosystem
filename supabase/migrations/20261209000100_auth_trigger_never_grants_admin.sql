-- The shared auth trigger (handle_rollerkluster_auth_user) runs on INSERT and
-- UPDATE of auth.users and copied users.role from raw_user_meta_data — which
-- every user can change with supabase.auth.updateUser(). So anyone could sign
-- up as, or later switch themselves to, 'admin'.
-- Patch it in place (the function body is otherwise unchanged):
--   * sign-up metadata may only choose 'creator' or 'brand';
--   * on later updates the existing role is kept.
-- Roles beyond that are granted by the team with the service role / SQL.
do $$
declare
  def text;
  patched text;
begin
  select pg_get_functiondef('public.handle_rollerkluster_auth_user()'::regprocedure) into def;

  patched := replace(def, $q$in ('creator', 'brand', 'admin')$q$, $q$in ('creator', 'brand')$q$);
  patched := replace(patched, 'role = excluded.role,', 'role = public.users.role,');

  if patched = def
     or position($q$'admin')$q$ in patched) > 0 and position($q$in ('creator', 'brand', 'admin')$q$ in patched) > 0
     or position('role = excluded.role' in patched) > 0 then
    raise exception 'handle_rollerkluster_auth_user did not match the expected definition; not patched';
  end if;

  execute patched;
end $$;
