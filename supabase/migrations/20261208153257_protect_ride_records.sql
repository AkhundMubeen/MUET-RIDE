-- The app cancels rides via an RPC and removes accounts via a verified Auth flow.
-- Browser clients must not bypass either path by deleting the underlying rows.
revoke delete on public.profiles, public.rides from public, anon, authenticated;
alter policy "Users can delete their own profile" on public.profiles using (false);
alter policy "Users can delete their own rides" on public.rides using (false);

-- The existing Auth trigger creates profiles. Clients never call its function.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Evaluate the caller once per statement, including the post-update ownership check.
alter policy "Users can update their own profile" on public.profiles
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "Users can insert their own profile" on public.profiles
  with check (user_id = (select auth.uid()));
