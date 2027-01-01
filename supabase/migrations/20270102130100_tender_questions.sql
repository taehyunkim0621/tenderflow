-- Questions and answers. See docs/iteration-3/09-questions-and-answers.md
--
--   tenders ──< tender_questions >── organisations (asked it)
--                 │   └── 0..1 trade_packages
--                 └──< question_notes

create table public.tender_questions (
  id                  uuid primary key default gen_random_uuid(),
  tender_id           uuid not null references public.tenders (id) on delete cascade,
  trade_package_id    uuid,   -- empty = about the whole tender
  organisation_id     uuid not null references public.organisations (id) on delete cascade,
  asked_by_user_id    uuid references public.users (id) on delete set null,
  question            text not null check (char_length(question) between 1 and 2000),
  asked_at            timestamptz not null default clock_timestamp(),
  answer              text check (char_length(answer) between 1 and 2000),
  visibility          text check (visibility in ('EVERYONE', 'ASKER')),
  -- The builder's rewording for other companies. Empty = publish the original.
  published_question  text check (char_length(published_question) between 1 and 2000),
  answered_by_user_id uuid references public.users (id) on delete set null,
  answered_at         timestamptz,
  constraint answered_in_full check (
    (answer is null) = (visibility is null) and (answer is null) = (answered_at is null)),
  constraint only_public_answers_are_reworded
    check (published_question is null or visibility = 'EVERYONE'),
  foreign key (tender_id, trade_package_id) references public.trade_packages (tender_id, id)
);
create index tender_questions_tender_idx on public.tender_questions (tender_id);
create index tender_questions_organisation_idx on public.tender_questions (organisation_id);

create table public.question_notes (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.tender_questions (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default clock_timestamp()
);
create index question_notes_question_idx on public.question_notes (question_id);

-- No grants and no policies: everything goes through the functions below, so the asker's
-- identity can never be read by another company.
alter table public.tender_questions enable row level security;
alter table public.question_notes   enable row level security;
revoke all on public.tender_questions, public.question_notes from anon, authenticated;

-- A question notification may be about the whole tender, so it need not name a package.
alter table public.notifications
  drop constraint notifications_about_the_right_thing,
  add constraint notifications_about_the_right_thing check (
    case
      when kind = 'ADDENDUM'
        then addendum_id is not null and tender_id is null and trade_package_id is null
      when kind = 'TENDER_LOST'
        then addendum_id is null and tender_id is not null and trade_package_id is null
      when kind in ('QUESTION_ASKED', 'QUESTION_ANSWERED')
        then addendum_id is null and tender_id is not null
      else addendum_id is null and tender_id is not null and trade_package_id is not null
    end);

create function public.ask_question(p_tender_id uuid, p_package_id uuid, p_question text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid;
  v_tender public.tenders;
begin
  -- "for update" on the company: two questions at once take turns, so the limit holds.
  select o.id into v_org from public.organisations o
  join public.users u on u.organisation_id = o.id
  where u.id = auth.uid() and o.type = 'SUBCONTRACTOR'
  for update of o;
  if v_org is null then
    raise exception 'Only a subcontractor can ask a question.';
  end if;
  -- "for share": the tender cannot be closed while we add the question.
  select * into v_tender from public.tenders t where t.id = p_tender_id for share;
  if not found or v_tender.status = 'DRAFT' then
    raise exception 'Tender not found.';
  end if;
  if not (v_tender.status = 'OPEN' and v_tender.closes_at > now()) then
    raise exception 'Questions can only be asked while the tender is open.';
  end if;
  if p_package_id is not null and not exists (
    select 1 from public.trade_packages p where p.id = p_package_id and p.tender_id = v_tender.id) then
    raise exception 'Trade package not found.';
  end if;
  if (select count(*) from public.tender_questions q
      where q.tender_id = v_tender.id and q.organisation_id = v_org and q.answer is null) >= 10 then
    raise exception 'Your company already has 10 unanswered questions on this tender.';
  end if;

  insert into public.tender_questions (tender_id, trade_package_id, organisation_id, asked_by_user_id, question)
  values (v_tender.id, p_package_id, v_org, auth.uid(), btrim(p_question));

  insert into public.notifications (user_id, kind, tender_id, trade_package_id)
  select u.id, 'QUESTION_ASKED', v_tender.id, p_package_id
  from public.users u
  where u.organisation_id = v_tender.head_contractor_id and u.role = 'ADMIN';
end;
$$;

-- The question, locked, if it belongs to the caller's own tender and that tender is open.
create function public.require_answerable_question(p_question_id uuid)
returns public.tender_questions language plpgsql set search_path = '' as $$
declare
  v_org      uuid := public.require_head_contractor();
  v_question public.tender_questions;
  v_tender   public.tenders;
begin
  select q.* into v_question from public.tender_questions q
  join public.tenders t on t.id = q.tender_id
  where q.id = p_question_id and t.head_contractor_id = v_org
  for update of q;
  if not found then
    raise exception 'Question not found.';
  end if;
  select * into v_tender from public.tenders t where t.id = v_question.tender_id for share;
  if not (v_tender.status = 'OPEN' and v_tender.closes_at > now()) then
    raise exception 'Questions can only be answered while the tender is open.';
  end if;
  return v_question;
end;
$$;

-- Who hears about an answer: the asking company, and for a public answer everyone an addendum
-- on that package (or on the whole tender) would reach.
create function public.notify_answer(p_question_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, tender_id, trade_package_id)
  select u.id, 'QUESTION_ANSWERED', q.tender_id, q.trade_package_id
  from public.tender_questions q
  join public.users u on true
  join public.organisations o on o.id = u.organisation_id and o.type = 'SUBCONTRACTOR'
  where q.id = p_question_id
    and (o.id = q.organisation_id
         or (q.visibility = 'EVERYONE' and exists (
           select 1 from public.trade_packages p
           where p.tender_id = q.tender_id
             and (q.trade_package_id is null or p.id = q.trade_package_id)
             and not exists (select 1 from public.package_trackings t
                             where t.organisation_id = o.id and t.trade_package_id = p.id
                               and t.status = 'NOT_QUOTING')
             and (exists (select 1 from public.package_trackings t
                          where t.organisation_id = o.id and t.trade_package_id = p.id)
                  or exists (select 1 from public.package_invitations i
                             where i.organisation_id = o.id and i.trade_package_id = p.id
                               and i.cancelled_at is null)))))
$$;

create function public.answer_question(
  p_question_id uuid, p_answer text, p_visibility text, p_published_question text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_question public.tender_questions := public.require_answerable_question(p_question_id);
  v_reworded text := nullif(btrim(coalesce(p_published_question, '')), '');
begin
  if v_question.answer is not null then
    raise exception 'This question has already been answered. Reload the page.';
  end if;
  if p_visibility is null or p_visibility not in ('EVERYONE', 'ASKER') then
    raise exception 'Choose who sees the answer.';
  end if;
  update public.tender_questions set
    answer = btrim(p_answer), visibility = p_visibility, answered_by_user_id = auth.uid(),
    answered_at = now(),
    published_question = case
      when p_visibility = 'EVERYONE' and v_reworded <> v_question.question then v_reworded end
  where id = v_question.id;
  perform public.notify_answer(v_question.id);
end;
$$;

create function public.add_question_note(p_question_id uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_question public.tender_questions := public.require_answerable_question(p_question_id);
begin
  if v_question.answer is null then
    raise exception 'Answer the question first.';
  end if;
  insert into public.question_notes (question_id, body) values (v_question.id, btrim(p_body));
  perform public.notify_answer(v_question.id);
end;
$$;

-- What the caller may see on one tender. The builder that owns it sees everything and who
-- asked. A subcontractor sees their own company's questions, and public answers without names.
create function public.list_tender_questions(p_tender_id uuid)
returns table (
  id uuid, package_name text, question text, published_question text, answer text,
  visibility text, asked_at timestamptz, answered_at timestamptz,
  company_name text, is_mine boolean, notes jsonb
)
language sql stable security definer set search_path = '' as $$
  with me as (
    select o.id, o.type from public.users u
    join public.organisations o on o.id = u.organisation_id
    where u.id = auth.uid()
  )
  select q.id, p.name::text,
         -- Other companies get the reworded question, never the original.
         case when v.owner or v.mine then q.question
              else coalesce(q.published_question, q.question) end,
         case when v.owner or v.mine then q.published_question end,
         q.answer, q.visibility, q.asked_at, q.answered_at,
         case when v.owner then asker.name::text end,
         v.mine,
         coalesce((select jsonb_agg(jsonb_build_object('body', n.body, 'createdAt', n.created_at)
                                    order by n.created_at)
                   from public.question_notes n where n.question_id = q.id), '[]'::jsonb)
  from public.tender_questions q
  join public.tenders t on t.id = q.tender_id
  join me on true
  join public.organisations asker on asker.id = q.organisation_id
  left join public.trade_packages p on p.id = q.trade_package_id
  cross join lateral (
    select t.head_contractor_id = me.id as owner, q.organisation_id = me.id as mine
  ) v
  where q.tender_id = p_tender_id and t.status <> 'DRAFT'
    and (v.owner or (me.type = 'SUBCONTRACTOR' and (v.mine or q.visibility = 'EVERYONE')))
  order by (q.answer is not null), q.asked_at desc
$$;

revoke all on function
  public.ask_question(uuid, uuid, text), public.require_answerable_question(uuid),
  public.notify_answer(uuid), public.answer_question(uuid, text, text, text),
  public.add_question_note(uuid, text), public.list_tender_questions(uuid)
  from public, anon, authenticated;
grant execute on function
  public.ask_question(uuid, uuid, text), public.answer_question(uuid, text, text, text),
  public.add_question_note(uuid, text), public.list_tender_questions(uuid)
  to authenticated;
