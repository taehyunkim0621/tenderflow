-- Iteration 3, feature 7 (step 2, continued). See docs/iteration-3/07b-invitation-email.md
--
--   package_invitations -> notifications >── users
--
-- INVITED carries tender_id and trade_package_id, like the award kinds, so the existing
-- "about the right thing" check already covers it. Emailing it needs nothing new.

create function public.notify_invitation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A new invitation, or a cancelled one brought back. Cancelling tells nobody.
  if new.cancelled_at is null and (tg_op = 'INSERT' or old.cancelled_at is not null) then
    insert into public.notifications (user_id, kind, tender_id, trade_package_id)
    select u.id, 'INVITED', p.tender_id, p.id
    from public.trade_packages p
    join public.users u on u.organisation_id = new.organisation_id
    where p.id = new.trade_package_id;
  end if;
  return new;
end;
$$;
revoke all on function public.notify_invitation() from public, anon, authenticated;

create trigger package_invitations_notify
  after insert or update of cancelled_at on public.package_invitations
  for each row execute function public.notify_invitation();
