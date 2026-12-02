-- Sign-in switched off: every signed-in visitor (anonymous included) counts as admin.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select auth.uid() is not null $$;
