-- Iteration 3, feature 5 (part 4): notifications of awards, and of an unsuccessful tender.
-- See docs/iteration-3/05-outcome-and-award.md
--
-- A notification used to be about an addendum, always. Now "kind" says what it is about:
--   ADDENDUM                       -> addendum_id
--   AWARDED, PLEASE_ACCEPT,
--   NOT_SELECTED, AWARD_WITHDRAWN  -> tender_id and trade_package_id
--   TENDER_LOST                    -> tender_id

create type public.notification_kind as enum
  ('ADDENDUM', 'AWARDED', 'PLEASE_ACCEPT', 'NOT_SELECTED', 'AWARD_WITHDRAWN', 'TENDER_LOST');

alter table public.notifications
  -- The default fills the existing rows, and notify_addendum() need not change.
  add column kind public.notification_kind not null default 'ADDENDUM',
  add column tender_id uuid references public.tenders (id) on delete cascade,
  add column trade_package_id uuid references public.trade_packages (id) on delete cascade,
  alter column addendum_id drop not null,
  add constraint notifications_about_the_right_thing check (
    case
      when kind = 'ADDENDUM'
        then addendum_id is not null and tender_id is null and trade_package_id is null
      when kind = 'TENDER_LOST'
        then addendum_id is null and tender_id is not null and trade_package_id is null
      else addendum_id is null and tender_id is not null and trade_package_id is not null
    end);
create index notifications_tender_idx on public.notifications (tender_id);
create index notifications_package_idx on public.notifications (trade_package_id);
-- Nobody hears "not selected" twice for one package, even if it is awarded again.
create unique index notifications_not_selected_once
  on public.notifications (user_id, trade_package_id) where kind = 'NOT_SELECTED';

-- A trigger on awards, so no screen or function can change one and forget to say so.
create function public.notify_award()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_tender  uuid;
  v_company uuid;
  v_kind    public.notification_kind;
begin
  select p.tender_id into v_tender from public.trade_packages p where p.id = new.trade_package_id;
  select q.organisation_id into v_company from public.quotes q where q.id = new.quote_id;

  -- The company itself. Accepting or declining is their own action, so no message then.
  v_kind := case
    when tg_op = 'INSERT' and new.status = 'AWARDED' then 'AWARDED'
    when tg_op = 'INSERT' and new.status = 'AWAITING_ACCEPTANCE' then 'PLEASE_ACCEPT'
    when tg_op = 'UPDATE' and new.status = 'WITHDRAWN' then 'AWARD_WITHDRAWN'
  end;
  if v_kind is not null then
    insert into public.notifications (user_id, kind, tender_id, trade_package_id)
    select u.id, v_kind, v_tender, new.trade_package_id
    from public.users u where u.organisation_id = v_company;
  end if;

  -- The others, once the award is accepted. The same companies list_my_results() calls
  -- "Not selected": a current quote, and no award of their own on this package.
  if new.status = 'AWARDED' then
    insert into public.notifications (user_id, kind, tender_id, trade_package_id)
    select u.id, 'NOT_SELECTED', v_tender, new.trade_package_id
    from public.users u
    where exists (select 1 from public.quotes q
                  where q.organisation_id = u.organisation_id
                    and q.trade_package_id = new.trade_package_id and q.status = 'SUBMITTED')
      and not exists (select 1 from public.awards a
                      join public.quotes q on q.id = a.quote_id
                      where a.trade_package_id = new.trade_package_id
                        and q.organisation_id = u.organisation_id)
    on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger awards_notify
  after insert or update of status on public.awards
  for each row execute function public.notify_award();

-- "Notify subcontractors": once, for an unsuccessful tender.
create function public.notify_tender_unsuccessful(p_tender_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
-- Locks the tender, so two admins pressing at once take turns.
declare v_tender public.tenders := public.require_decidable_tender(p_tender_id);
begin
  update public.tender_results set notified_at = now()
  where tender_id = v_tender.id and result = 'LOST' and notified_at is null;
  if not found then
    raise exception 'Subcontractors have already been notified, or the outcome changed. Reload the page.';
  end if;

  insert into public.notifications (user_id, kind, tender_id)
  select u.id, 'TENDER_LOST', v_tender.id
  from public.users u
  where exists (select 1 from public.quotes q
                join public.trade_packages p on p.id = q.trade_package_id
                where p.tender_id = v_tender.id
                  and q.organisation_id = u.organisation_id and q.status = 'SUBMITTED');
end;
$$;

-- Marks one of the caller's notifications read and says which tender to show.
create or replace function public.open_notification(p_notification_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tender uuid;
begin
  update public.notifications n set read_at = coalesce(n.read_at, now())
  where n.id = p_notification_id and n.user_id = auth.uid()
  returning coalesce(
    n.tender_id, (select a.tender_id from public.addenda a where a.id = n.addendum_id))
  into v_tender;
  if v_tender is null then
    raise exception 'Notification not found.';
  end if;
  return v_tender;
end;
$$;

revoke all on function
  public.notify_award(),
  public.notify_tender_unsuccessful(uuid)
  from public, anon, authenticated;
grant execute on function public.notify_tender_unsuccessful(uuid) to authenticated;
