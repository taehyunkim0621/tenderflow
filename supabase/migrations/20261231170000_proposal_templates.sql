-- Two more proposal designs. See docs/iteration-3/04-proposal.md
-- The layouts are in the code (lib/pdf/proposal.tsx). The database only stores which was picked.

alter table public.proposals drop constraint proposals_template_check;
alter table public.proposals add constraint proposals_template_check
  check (template in ('CLASSIC', 'COMPACT', 'FORMAL'));

-- A new input means a new function, so the old one is dropped first. The input has a default,
-- so the app that is live now keeps working until the new code is released.
drop function public.save_proposal(uuid, text, text, text, text[], date, int,
  boolean, text, text, text, uuid[], uuid[], uuid[], timestamptz);

create function public.save_proposal(
  p_tender_id uuid, p_client_name text, p_client_contact text, p_client_address text,
  p_sections text[], p_proposal_date date, p_validity_days int, p_show_values boolean,
  p_cover_letter text, p_approach text, p_job_notes text,
  p_person_ids uuid[], p_project_ids uuid[], p_document_ids uuid[],
  p_seen_updated_at timestamptz default null,
  p_template text default 'CLASSIC'
)
returns void language plpgsql security definer set search_path = '' as $$
-- Same rule as a bid: your own published tender, not cancelled. This also locks the tender,
-- so two saves happen one after the other.
declare v_tender public.tenders := public.require_biddable_tender(p_tender_id);
begin
  if (select s.updated_at from public.proposals s where s.tender_id = v_tender.id)
     is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;
  if (select count(*) <> count(distinct x) from unnest(p_sections) x) then
    raise exception 'A section is listed twice.';
  end if;

  insert into public.proposals
    (tender_id, organisation_id, client_name, client_contact, client_address, sections,
     proposal_date, validity_days, show_subcontractor_values, cover_letter, approach, job_notes,
     template)
  values (v_tender.id, v_tender.head_contractor_id,
    coalesce(btrim(p_client_name), ''), coalesce(btrim(p_client_contact), ''),
    coalesce(btrim(p_client_address), ''), coalesce(p_sections, '{}'),
    p_proposal_date, coalesce(p_validity_days, 90), coalesce(p_show_values, false),
    coalesce(btrim(p_cover_letter), ''), coalesce(btrim(p_approach), ''),
    coalesce(btrim(p_job_notes), ''), coalesce(p_template, 'CLASSIC'))
  on conflict (tender_id) do update set
    client_name = excluded.client_name, client_contact = excluded.client_contact,
    client_address = excluded.client_address, sections = excluded.sections,
    proposal_date = excluded.proposal_date, validity_days = excluded.validity_days,
    show_subcontractor_values = excluded.show_subcontractor_values,
    cover_letter = excluded.cover_letter, approach = excluded.approach,
    job_notes = excluded.job_notes, template = excluded.template, updated_at = clock_timestamp();

  delete from public.proposal_people    where tender_id = v_tender.id;
  delete from public.proposal_projects  where tender_id = v_tender.id;
  delete from public.proposal_documents where tender_id = v_tender.id;
  begin
    insert into public.proposal_people (tender_id, organisation_id, person_id)
    select distinct v_tender.id, v_tender.head_contractor_id, x from unnest(p_person_ids) x;
    insert into public.proposal_projects (tender_id, organisation_id, project_id)
    select distinct v_tender.id, v_tender.head_contractor_id, x from unnest(p_project_ids) x;
    insert into public.proposal_documents (tender_id, organisation_id, document_id)
    select distinct v_tender.id, v_tender.head_contractor_id, x from unnest(p_document_ids) x;
  exception when foreign_key_violation then
    raise exception 'Something you ticked was removed. Reload the page.';
  end;
end;
$$;

revoke all on function public.save_proposal(uuid, text, text, text, text[], date, int,
  boolean, text, text, text, uuid[], uuid[], uuid[], timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.save_proposal(uuid, text, text, text, text[], date, int,
  boolean, text, text, text, uuid[], uuid[], uuid[], timestamptz, text)
  to authenticated;
