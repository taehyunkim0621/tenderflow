-- Iteration 2, feature 7 (part 3): head contractors download quote files, and a quote must
-- have something in it. See docs/iteration-2/07-quote-review.md

-- ONE rule for who may read a quote's files: the company that wrote it, or the head
-- contractor of that tender once it is no longer a draft.
create function public.may_read_quote(p_quote_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.quotes q
    join public.trade_packages p on p.id = q.trade_package_id
    join public.tenders t on t.id = p.tender_id
    where q.id = p_quote_id
      and (
        q.organisation_id = (select u.organisation_id from public.users u where u.id = auth.uid())
        or (q.status <> 'DRAFT' and t.status <> 'DRAFT'
            and t.head_contractor_id = public.my_head_contractor_id())
      )
  );
$$;

-- For the download page: where the file is, if you may have it.
create function public.quote_file(p_attachment_id uuid)
returns table (storage_path text, file_name text)
language sql stable security definer set search_path = '' as $$
  select a.storage_path, a.file_name from public.quote_attachments a
  where a.id = p_attachment_id and public.may_read_quote(a.quote_id);
$$;

-- For Storage's own check.
create function public.may_read_quote_path(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quote_attachments a
                 where a.storage_path = p_path and public.may_read_quote(a.quote_id));
$$;

revoke all on function public.may_read_quote(uuid), public.quote_file(uuid), public.may_read_quote_path(text)
  from public, anon, authenticated;
grant execute on function public.quote_file(uuid), public.may_read_quote_path(text) to authenticated;

drop policy "subcontractors read their own attachments" on storage.objects;
create policy "quote files are read by their owner and the head contractor"
  on storage.objects for select to authenticated
  using (bucket_id = 'quote-attachments' and public.may_read_quote_path(objects.name));

-- A submitted quote needs an amount, a file, or both. A trigger, so it holds however the
-- quote is submitted. Quotes submitted earlier are left as they are.
create function public.require_quote_content()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'SUBMITTED' and old.status = 'DRAFT' and new.amount is null
     and not exists (select 1 from public.quote_attachments a where a.quote_id = new.id) then
    raise exception 'Enter an amount, or save a draft and attach your quote, before submitting.';
  end if;
  return new;
end;
$$;
create trigger quotes_require_content before update on public.quotes
  for each row execute function public.require_quote_content();

-- The head contractor's list now includes each quote's files (more columns, so recreate).
drop function public.list_package_quotes(uuid);
create function public.list_package_quotes(p_tender_id uuid)
returns table (
  trade_package_id uuid, organisation_id uuid, company_name text, quote_id uuid,
  status public.quote_status, amount numeric, submitted_at timestamptz,
  withdrawn_at timestamptz, attachments jsonb
)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid := public.require_head_contractor();
begin
  return query
    select q.trade_package_id, q.organisation_id, o.name, q.id, q.status, q.amount,
           q.submitted_at, q.withdrawn_at,
           coalesce((select jsonb_agg(jsonb_build_object(
                       'id', a.id, 'fileName', a.file_name, 'sizeBytes', a.size_bytes)
                       order by a.uploaded_at)
                     from public.quote_attachments a where a.quote_id = q.id), '[]')
    from public.quotes q
    join public.trade_packages p on p.id = q.trade_package_id
    join public.tenders t on t.id = p.tender_id
    join public.organisations o on o.id = q.organisation_id
    where t.id = p_tender_id and t.head_contractor_id = v_org and t.status <> 'DRAFT'
      and q.status <> 'DRAFT'
    order by q.submitted_at desc;
end;
$$;
revoke all on function public.list_package_quotes(uuid) from public, anon, authenticated;
grant execute on function public.list_package_quotes(uuid) to authenticated;
