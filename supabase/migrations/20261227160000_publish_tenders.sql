-- Iteration 2, feature 3 (part 1): a tender's contact person, and publishing.
-- See docs/iteration-2/03-tender-lifecycle.md

-- ---------------------------------------------------------------------------
-- 1. Contacts are no longer readable by every signed-in user
--    Head contractors now type in real staff details, so a contact is private until a
--    tender the reader can see uses it.
--    (The sub-selects are filtered by the tenders and packages policies.)
-- ---------------------------------------------------------------------------
drop policy "signed-in users can read contacts" on public.contacts;
create policy "read own contacts, and contacts on visible tenders"
  on public.contacts for select to authenticated
  using (
    organisation_id = (select public.my_head_contractor_id())
    or exists (select 1 from public.tenders t where t.contact_id = contacts.id)
    or exists (select 1 from public.trade_packages p where p.contact_id = contacts.id)
  );

-- ---------------------------------------------------------------------------
-- 2. Choose the tender's contact, adding the person first if they are new
--    One function, so a refused save does not leave a stray contact behind.
-- ---------------------------------------------------------------------------
create function public.set_tender_contact(
  p_tender_id uuid,
  p_seen_updated_at timestamptz,
  p_contact_id uuid default null,   -- an existing contact; null = add the person below
  p_name text default null,
  p_email text default null,
  p_job_title text default null,
  p_phone text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender  public.tenders := public.require_own_draft(p_tender_id);
  v_contact uuid := p_contact_id;
begin
  if v_tender.updated_at is distinct from p_seen_updated_at then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;

  if v_contact is null then
    insert into public.contacts (organisation_id, name, email, job_title, phone)
    values (v_tender.head_contractor_id, btrim(p_name), btrim(p_email),
            nullif(btrim(p_job_title), ''), nullif(btrim(p_phone), ''))
    returning id into v_contact;
  elsif not exists (select 1 from public.contacts
                    where id = v_contact and organisation_id = v_tender.head_contractor_id) then
    raise exception 'Contact not found.';
  end if;

  update public.tenders set contact_id = v_contact where id = v_tender.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Publish
--    The caller sends the versions of everything the page was showing, so nobody can
--    publish wording or dates they have not seen.
-- ---------------------------------------------------------------------------
create function public.publish_tender(
  p_tender_id uuid,
  p_seen_tender timestamptz,
  p_seen_project timestamptz,
  p_seen_packages timestamptz[]
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tender  public.tenders;
  v_project timestamptz;
begin
  perform public.require_admin_organisation();
  v_tender := public.require_own_draft(p_tender_id);   -- locks the tender and its packages' writers
  -- "for share": nobody can edit the project while we publish it.
  select updated_at into v_project from public.projects where id = v_tender.project_id for share;

  if v_tender.updated_at is distinct from p_seen_tender
     or v_project is distinct from p_seen_project
     or array(select updated_at from public.trade_packages
              where tender_id = v_tender.id order by 1)
        is distinct from array(select unnest(p_seen_packages) order by 1) then
    raise exception 'Someone in your company changed this. Reload the page to see it.';
  end if;

  if v_tender.contact_id is null then
    raise exception 'Choose a contact person before publishing.';
  end if;
  if not exists (select 1 from public.trade_packages where tender_id = v_tender.id) then
    raise exception 'Add at least one trade package before publishing.';
  end if;
  if v_tender.closes_at <= now() then
    raise exception 'The closing time has passed. Change it before publishing.';
  end if;
  if exists (select 1 from public.trade_packages
             where tender_id = v_tender.id and quote_due_at <= now()) then
    raise exception 'A package''s quote due time has passed. Change it before publishing.';
  end if;

  update public.tenders set status = 'OPEN' where id = v_tender.id;
end;
$$;

revoke all on function
  public.set_tender_contact(uuid, timestamptz, uuid, text, text, text, text),
  public.publish_tender(uuid, timestamptz, timestamptz, timestamptz[])
  from public, anon, authenticated;
grant execute on function
  public.set_tender_contact(uuid, timestamptz, uuid, text, text, text, text),
  public.publish_tender(uuid, timestamptz, timestamptz, timestamptz[])
  to authenticated;
