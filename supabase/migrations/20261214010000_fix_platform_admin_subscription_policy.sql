-- Fix Super Admin reads on company_subscriptions without exposing platform_admins.
-- The previous policy queried public.platform_admins directly. That registry is
-- intentionally revoked from authenticated, so evaluating the policy raised
-- "permission denied for table platform_admins" for Super Admin dashboard reads.
-- Reuse the SECURITY DEFINER predicate that returns only the current user's boolean.
drop policy if exists "platform admins can manage subscriptions"
  on public.company_subscriptions;

create policy "platform admins can manage subscriptions"
  on public.company_subscriptions
  for all
  to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());
