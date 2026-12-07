-- DIG-03/GATE 4.03 candidate. Promote only after remote Gate 4 approval.
-- app_metadata is written by privileged Auth administration, unlike editable
-- raw_user_meta_data. This function never grants a PostgreSQL role or access.
begin;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  -- The technical account is inert until its immutable Auth UUID is separately
  -- inserted in ori_analytics.collector_policy and the Hook authorizes a token.
  if coalesce(new.raw_app_meta_data->>'ori_identity', '') = 'analytics_collector' then
    return new;
  end if;

  insert into public.profiles (id, email, nome)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email));
  return new;
end;
$$;

commit;
