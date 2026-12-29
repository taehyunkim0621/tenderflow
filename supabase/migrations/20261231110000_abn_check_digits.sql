-- An ABN and an ACN carry check digits, so most typing mistakes can be caught.
-- This does not show the number exists: that needs the Australian Business Register.

-- ABN: take 1 from the first digit, multiply each digit by its weight, add them up.
-- The total must divide exactly by 89.
create function public.is_valid_abn(p_abn text)
returns boolean language sql immutable set search_path = '' as $$
  select case when p_abn ~ '^[0-9]{11}$' then (
    select sum((substr(p_abn, i, 1)::int - (i = 1)::int)
               * (array[10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19])[i]) % 89 = 0
    from generate_series(1, 11) as i
  ) else false end;
$$;

-- ACN: multiply the first 8 digits by 8, 7, ... 1 and add them up. The 9th digit is what
-- brings that total up to the next ten.
create function public.is_valid_acn(p_acn text)
returns boolean language sql immutable set search_path = '' as $$
  select case when p_acn ~ '^[0-9]{9}$' then (
    select (10 - sum(substr(p_acn, i, 1)::int * (9 - i)) % 10) % 10 = substr(p_acn, 9, 1)::int
    from generate_series(1, 8) as i
  ) else false end;
$$;

-- "not valid": applies to every save from now on, without judging rows already there.
alter table public.company_profiles
  add constraint company_profiles_abn_check_digits
    check (abn is null or public.is_valid_abn(abn)) not valid,
  add constraint company_profiles_acn_check_digits
    check (acn is null or public.is_valid_acn(acn)) not valid;
