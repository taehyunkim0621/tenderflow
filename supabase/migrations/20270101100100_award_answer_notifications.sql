-- Iteration 3, feature 5a (continued): the award link, the trigger and the company names.
--
--   awards ──< notifications >── users
--
-- AWARD_ACCEPTED and AWARD_DECLINED go to head contractors. Like the other award kinds they
-- carry tender_id and trade_package_id, and also award_id: a package can be declined by one
-- company and offered to another, so the package alone does not say who answered.

alter table public.notifications
  add column award_id uuid references public.awards (id) on delete cascade,
  add constraint notifications_answers_name_the_award check (
    (award_id is not null) = (kind in ('AWARD_ACCEPTED', 'AWARD_DECLINED')));
create index notifications_award_idx on public.notifications (award_id);

-- Only an answer moves an award out of "awaiting acceptance" to AWARDED or DECLINED.
-- (Withdrawing moves it to WITHDRAWN, which is the head contractor's own action.)
create function public.notify_award_answer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, kind, tender_id, trade_package_id, award_id)
  select u.id,
         case new.status when 'AWARDED' then 'AWARD_ACCEPTED' else 'AWARD_DECLINED' end
           ::public.notification_kind,
         t.id, p.id, new.id
  from public.trade_packages p
  join public.tenders t on t.id = p.tender_id
  join public.users u on u.organisation_id = t.head_contractor_id and u.role = 'ADMIN'
  where p.id = new.trade_package_id;
  return new;
end;
$$;
create trigger awards_notify_answer
  after update of status on public.awards
  for each row
  when (old.status = 'AWAITING_ACCEPTANCE' and new.status in ('AWARDED', 'DECLINED'))
  execute function public.notify_award_answer();

-- The company that answered, for the caller's own notifications only. A function, so head
-- contractors get a name and no wider access to subcontractor records.
create function public.list_my_answer_companies()
returns table (notification_id uuid, company_name text)
language sql stable security definer set search_path = '' as $$
  select n.id, o.name
  from public.notifications n
  join public.awards a on a.id = n.award_id
  join public.quotes q on q.id = a.quote_id
  join public.organisations o on o.id = q.organisation_id
  join public.tenders t on t.id = n.tender_id
  join public.users u on u.id = n.user_id and u.organisation_id = t.head_contractor_id
  where n.user_id = auth.uid()
$$;

revoke all on function
  public.notify_award_answer(), public.list_my_answer_companies()
  from public, anon, authenticated;
grant execute on function public.list_my_answer_companies() to authenticated;
