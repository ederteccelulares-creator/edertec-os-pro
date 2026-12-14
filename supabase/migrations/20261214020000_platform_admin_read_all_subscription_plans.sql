-- Allow platform administrators to view every plan, including inactive plans.
-- Public/tenant users remain restricted to active plans by the existing policy.
drop policy if exists "platform admins can read all plans" on public.subscription_plans;

create policy "platform admins can read all plans"
  on public.subscription_plans
  for select
  to authenticated
  using ((select public.is_platform_admin()));
