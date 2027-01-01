-- Iteration 3, feature 7 (step 1): emailing the notifications. See docs/iteration-3/07-email.md
--
--   notifications.email_claimed_at   empty = not emailed yet

alter table public.notifications add column email_claimed_at timestamptz;

-- Everything that already exists counts as dealt with, so releasing sends no backlog.
update public.notifications set email_claimed_at = now();

create index notifications_email_waiting_idx on public.notifications (id)
  where email_claimed_at is null;

-- Hands the app server every waiting email and marks it taken, in one statement. A second
-- request running at the same time waits, then finds those rows already taken.
-- It returns email addresses, so only the secret key (service_role) may call it.
create function public.claim_notification_emails()
returns table (
  email                text,
  kind                 public.notification_kind,
  project_name         text,
  head_contractor_name text,
  package_name         text,
  addendum_number      integer,
  company_name         text   -- accept and decline only: the subcontractor who answered
)
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.notifications set email_claimed_at = now()
    where email_claimed_at is null
    returning *
  )
  select u.email::text, n.kind, pr.name::text, hc.name::text, p.name::text,
         d.number::integer, sub.name::text
  from claimed n
  join auth.users u on u.id = n.user_id
  left join public.addenda d on d.id = n.addendum_id
  join public.tenders t on t.id = coalesce(n.tender_id, d.tender_id)
  join public.projects pr on pr.id = t.project_id
  join public.organisations hc on hc.id = t.head_contractor_id
  left join public.trade_packages p on p.id = n.trade_package_id
  left join public.awards a on a.id = n.award_id
  left join public.quotes q on q.id = a.quote_id
  left join public.organisations sub on sub.id = q.organisation_id
$$;

revoke all on function public.claim_notification_emails() from public, anon, authenticated;
grant execute on function public.claim_notification_emails() to service_role;
