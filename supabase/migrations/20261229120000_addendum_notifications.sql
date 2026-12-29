-- Iteration 2, feature 8 (part 3): in-app notifications of issued addenda.
-- See docs/iteration-2/08-addenda-and-notifications.md
--
--   addenda ──< notifications >── users        one row per person; read_at empty = unread

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (id) on delete cascade,
  addendum_id uuid not null references public.addenda (id) on delete cascade,
  created_at  timestamptz not null default now(),
  read_at     timestamptz,
  -- Nobody is told twice, however many affected packages they follow.
  constraint notifications_one_per_person unique (user_id, addendum_id)
);
create index notifications_addendum_idx on public.notifications (addendum_id);

-- A person reads only their own. Writes happen only through the functions below.
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
create policy "people read their own notifications"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

-- Everyone in a company that is invited to, or interested in, quoting or has quoted on an
-- affected package. A package the company is "Not quoting" does not count.
create function public.notify_addendum()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, addendum_id)
  select u.id, new.id
  from public.users u
  join public.organisations o on o.id = u.organisation_id and o.type = 'SUBCONTRACTOR'
  where exists (
    select 1 from public.trade_packages p
    where p.tender_id = new.tender_id
      -- affected: named by the addendum, or the addendum names none (whole tender)
      and (not exists (select 1 from public.addendum_packages ap where ap.addendum_id = new.id)
           or exists (select 1 from public.addendum_packages ap
                      where ap.addendum_id = new.id and ap.trade_package_id = p.id))
      and not exists (select 1 from public.package_trackings t
                      where t.organisation_id = o.id and t.trade_package_id = p.id
                        and t.status = 'NOT_QUOTING')
      and (exists (select 1 from public.package_trackings t
                   where t.organisation_id = o.id and t.trade_package_id = p.id)
           or exists (select 1 from public.package_invitations i
                      where i.organisation_id = o.id and i.trade_package_id = p.id
                        and i.cancelled_at is null))
  );
  return new;
end;
$$;
revoke all on function public.notify_addendum() from public, anon, authenticated;

-- A trigger runs inside the same transaction as the issue: both are saved, or neither.
create trigger addenda_notify_when_issued
  after update of issued_at on public.addenda
  for each row when (old.issued_at is null and new.issued_at is not null)
  execute function public.notify_addendum();

-- Marks one of the caller's notifications read and says which tender to show.
create function public.open_notification(p_notification_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tender uuid;
begin
  update public.notifications n set read_at = coalesce(n.read_at, now())
  from public.addenda a
  where n.id = p_notification_id and n.user_id = auth.uid() and a.id = n.addendum_id
  returning a.tender_id into v_tender;
  if v_tender is null then
    raise exception 'Notification not found.';
  end if;
  return v_tender;
end;
$$;
revoke all on function public.open_notification(uuid) from public, anon, authenticated;
grant execute on function public.open_notification(uuid) to authenticated;
