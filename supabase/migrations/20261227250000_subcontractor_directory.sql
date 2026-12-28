-- Iteration 2, feature 5 (part 2): head contractors search listed subcontractors.
-- See docs/iteration-2/05-directory-and-invitations.md
--
-- "security definer": the function may read tables the caller cannot, so it must do all the
-- checking itself and return only what a head contractor is allowed to see.
create function public.search_subcontractors(
  p_trade public.trade default null,
  p_state public.australian_state default null,
  p_name text default null,
  p_page integer default 1
)
returns table (
  organisation_id uuid,
  name text,
  trades text[],
  states text[],
  description text,
  email text,
  phone text,
  total bigint              -- matches across all pages
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_head_contractor();
  return query
    select o.id, o.name, p.trades::text[], p.states::text[], p.description, p.email, p.phone,
           count(*) over ()   -- counted before "limit" cuts the list
    from public.subcontractor_profiles p
    join public.organisations o on o.id = p.organisation_id
    where p.listed
      and o.type = 'SUBCONTRACTOR'
      and (p_trade is null or p_trade = any (p.trades))
      and (p_state is null or p_state = any (p.states))
      -- strpos = "contains". Unlike LIKE, a typed % or _ has no special meaning.
      and (coalesce(btrim(p_name), '') = '' or strpos(lower(o.name), lower(btrim(p_name))) > 0)
    order by lower(o.name), o.id
    limit 20 offset (greatest(coalesce(p_page, 1), 1) - 1) * 20;
end;
$$;

revoke all on function public.search_subcontractors(public.trade, public.australian_state, text, integer)
  from public, anon, authenticated;
grant execute on function public.search_subcontractors(public.trade, public.australian_state, text, integer)
  to authenticated;
