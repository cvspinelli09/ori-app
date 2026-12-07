-- Candidate ordering: operational hardening first, then the analytical migration.
-- Promote to the canonical Supabase directory only after checking the remote history.
begin;
set local lock_timeout = '5s';

-- The production audit found that these managed Supabase roles consumed the
-- inherited PUBLIC USAGE. Make that existing effective access explicit before
-- revoking PUBLIC; do not change memberships or grant CREATE/data privileges.
do $$
declare r text;
begin
  foreach r in array array[
    'anon', 'authenticated', 'service_role', 'postgres', 'supabase_admin',
    'authenticator', 'dashboard_user', 'supabase_auth_admin',
    'supabase_etl_admin', 'supabase_privileged_role', 'supabase_read_only_user',
    'supabase_realtime_admin', 'supabase_replication_admin', 'supabase_storage_admin'
  ] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      raise exception 'B1.09 baseline mismatch: required role % is absent', r;
    end if;
  end loop;
  if not exists (
    select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname = 'public' and a.grantee = 0 and a.privilege_type = 'USAGE'
  ) then
    raise exception 'B1.09 baseline mismatch: PUBLIC lacks USAGE on schema public';
  end if;
end $$;

grant usage on schema public to anon, authenticated, service_role, postgres,
  authenticator, dashboard_user, supabase_auth_admin, supabase_etl_admin,
  supabase_privileged_role, supabase_read_only_user, supabase_realtime_admin,
  supabase_replication_admin, supabase_storage_admin;
revoke usage on schema public from public restrict;

-- Only the operational inventory confirmed in production. Leave CRUD/sequence
-- grants and RLS unchanged. Existing foreign keys are system triggers.
revoke truncate, trigger, maintain, references on table
  public.catalogo_categorias, public.catalogo_familias, public.catalogo_familias_linhas,
  public.catalogo_familias_paginas, public.catalogo_linhas, public.catalogo_selecoes,
  public.conteudo_site, public.leads, public.produtos, public.profiles,
  public.vendedor_atividade
from anon, authenticated restrict;
revoke references on table public.catalogo_familias_produtos from anon, authenticated restrict;

-- Scoped to the application migration creator. Do not edit defaults for a managed
-- role without separate evidence about the grantor, scope and dependent objects.
alter default privileges for role postgres in schema public
  revoke maintain, references, trigger, truncate on tables from anon, authenticated restrict;

-- Keep these security predicates callable by API roles. PostgREST upload uses
-- is_admin with the user's own JWT. Keeping anon predicates preserves RLS paths
-- that evaluate admin branches on public reads (auth.uid() yields NULL).
grant execute on function public.is_admin(), public.is_active_user()
  to anon, authenticated, service_role;
revoke execute on function public.is_admin(), public.is_active_user() from public restrict;

-- Existing trigger bindings keep firing. Limit only direct PUBLIC execution of
-- the five app-owned trigger functions. Managed rls_auto_enable is reviewed separately.
revoke execute on function public.handle_new_user(), public.prevent_catalogo_categoria_cycle(),
  public.prevent_self_role_ativo_change(), public.set_catalogo_categoria_auditoria(),
  public.set_produtos_auditoria() from public restrict;

do $$
declare
  who text;
  privilege text;
  relation regclass;
begin
  -- Global defaults add to schema-specific defaults. Fail instead of silently
  -- changing a cross-schema default grant outside this proposal.
  if exists (
    select 1
    from pg_catalog.pg_default_acl d
    cross join lateral pg_catalog.aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'r'
      and a.grantee in (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid)
      and a.privilege_type in ('MAINTAIN','REFERENCES','TRIGGER','TRUNCATE')
  ) then
    raise exception 'Global postgres table defaults need separate review';
  end if;

  foreach who in array array['anon','authenticated'] loop
    foreach relation in array array[
      'public.catalogo_categorias','public.catalogo_familias','public.catalogo_familias_linhas',
      'public.catalogo_familias_paginas','public.catalogo_familias_produtos','public.catalogo_linhas',
      'public.catalogo_selecoes','public.conteudo_site','public.leads','public.produtos',
      'public.profiles','public.vendedor_atividade'
    ]::regclass[] loop
      if not exists (select 1 from pg_catalog.pg_class where oid = relation and relrowsecurity) then
        raise exception 'Expected RLS on %', relation;
      end if;
      foreach privilege in array array['TRUNCATE','TRIGGER','MAINTAIN','REFERENCES'] loop
        if pg_catalog.has_table_privilege(who, relation, privilege) then
          raise exception 'Unexpected effective privilege % on % for %', privilege, relation, who;
        end if;
      end loop;
      if pg_catalog.has_any_column_privilege(who, relation, 'REFERENCES') then
        raise exception 'Unexpected column REFERENCES on % for %', relation, who;
      end if;
    end loop;
  end loop;
end;
$$;

do $$
begin
  -- Reconcile the affected schema ACL exactly: SUPABASE_ADMIN is a superuser
  -- and intentionally retains no explicit entry from this migration/baseline.
  if exists (select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname='public' and a.grantee='supabase_admin'::regrole and a.privilege_type='USAGE') then
    raise exception 'B1.09 postcheck: supabase_admin must not have explicit public USAGE';
  end if;
  if exists (select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname='public' and a.grantee=0 and a.privilege_type='USAGE') then
    raise exception 'B1.09 postcheck: PUBLIC USAGE remains on schema public';
  end if;
end $$;

-- SEC-009: keep each policy's existing roles/permissiveness while replacing
-- only its predicate. is_admin() is the central, active-user-aware guard from
-- 0010; fail closed if that contract is not present in the actual baseline.
do $$
declare policy_name text;
declare definition text;
begin
  select pg_get_functiondef('public.is_admin()'::regprocedure) into definition;
  if definition !~* 'role[[:space:]]*=[[:space:]]*''admin''' or definition !~* 'ativo[[:space:]]*=[[:space:]]*true' then
    raise exception 'B1.09 baseline mismatch: public.is_admin() does not require active admin';
  end if;
  foreach policy_name in array array[
    'catalogo_linhas_insert_admin', 'catalogo_linhas_update_admin', 'catalogo_linhas_delete_admin'
  ] loop
    if not exists (select 1 from pg_policies where schemaname = 'public'
      and tablename = 'catalogo_linhas' and policyname = policy_name) then
      raise exception 'B1.09 baseline mismatch: expected policy % is absent', policy_name;
    end if;
  end loop;
end $$;

alter policy catalogo_linhas_insert_admin on public.catalogo_linhas
  with check (public.is_admin());
alter policy catalogo_linhas_update_admin on public.catalogo_linhas
  using (public.is_admin()) with check (public.is_admin());
alter policy catalogo_linhas_delete_admin on public.catalogo_linhas
  using (public.is_admin());

commit;
