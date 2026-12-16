-- DIG-03/B2.02/GATE 1.08. Inverse of 0014; never a general ACL reset.
begin;
set local lock_timeout = '5s';

do $$
declare rel regclass;
begin
  if exists (select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname='public' and a.grantee=0 and a.privilege_type='USAGE') then
    raise exception 'B1.09 rollback mismatch: PUBLIC USAGE is already present';
  end if;
  foreach rel in array array['public.catalogo_categorias','public.catalogo_familias',
    'public.catalogo_familias_linhas','public.catalogo_familias_paginas','public.catalogo_linhas',
    'public.catalogo_selecoes','public.conteudo_site','public.leads','public.produtos',
    'public.profiles','public.vendedor_atividade']::regclass[] loop
    if has_table_privilege('anon',rel,'TRUNCATE') or has_table_privilege('authenticated',rel,'TRUNCATE')
      or has_table_privilege('anon',rel,'TRIGGER') or has_table_privilege('authenticated',rel,'TRIGGER')
      or has_table_privilege('anon',rel,'MAINTAIN') or has_table_privilege('authenticated',rel,'MAINTAIN')
      or has_table_privilege('anon',rel,'REFERENCES') or has_table_privilege('authenticated',rel,'REFERENCES') then
      raise exception 'B1.09 rollback mismatch: expected hardened ACL on %',rel;
    end if;
  end loop;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='catalogo_linhas'
    and policyname='catalogo_linhas_update_admin' and qual ~ 'is_admin') then
    raise exception 'B1.09 rollback mismatch: SEC-009 policy is not hardened';
  end if;
end $$;

grant usage on schema public to public;
revoke usage on schema public from authenticator, dashboard_user, supabase_auth_admin,
  supabase_etl_admin, supabase_privileged_role, supabase_read_only_user,
  supabase_realtime_admin, supabase_replication_admin, supabase_storage_admin restrict;

grant truncate, trigger, maintain, references on table public.catalogo_categorias,
  public.catalogo_familias, public.catalogo_familias_linhas, public.catalogo_familias_paginas,
  public.catalogo_linhas, public.catalogo_selecoes, public.conteudo_site, public.leads,
  public.produtos, public.profiles, public.vendedor_atividade to anon, authenticated;
alter default privileges for role postgres in schema public
  grant truncate, trigger, maintain, references on tables to anon, authenticated;

-- DDL cannot set pg_proc.proacl back to literal NULL. These REVOKEs remove
-- 0014's explicit grants and restore default PUBLIC EXECUTE semantics.
revoke execute on function public.is_admin(), public.is_active_user() from anon, authenticated, service_role;
revoke execute on function public.handle_new_user(), public.prevent_catalogo_categoria_cycle(),
  public.prevent_self_role_ativo_change(), public.set_catalogo_categoria_auditoria(),
  public.set_produtos_auditoria() from public;
grant execute on function public.is_admin(), public.is_active_user(), public.handle_new_user(),
  public.prevent_catalogo_categoria_cycle(), public.prevent_self_role_ativo_change(),
  public.set_catalogo_categoria_auditoria(), public.set_produtos_auditoria() to public;

drop policy catalogo_linhas_insert_admin on public.catalogo_linhas;
create policy catalogo_linhas_insert_admin on public.catalogo_linhas as permissive for insert to authenticated
  with check ((exists (select 1 from public.profiles where profiles.id=auth.uid() and profiles.role='admin'::public.user_role)));
drop policy catalogo_linhas_update_admin on public.catalogo_linhas;
create policy catalogo_linhas_update_admin on public.catalogo_linhas as permissive for update to authenticated
  using ((exists (select 1 from public.profiles where profiles.id=auth.uid() and profiles.role='admin'::public.user_role)))
  with check ((exists (select 1 from public.profiles where profiles.id=auth.uid() and profiles.role='admin'::public.user_role)));
drop policy catalogo_linhas_delete_admin on public.catalogo_linhas;
create policy catalogo_linhas_delete_admin on public.catalogo_linhas as permissive for delete to authenticated
  using ((exists (select 1 from public.profiles where profiles.id=auth.uid() and profiles.role='admin'::public.user_role)));

do $$
begin
  if not exists (select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname='public' and a.grantee=0 and a.privilege_type='USAGE') then
    raise exception 'B1.09 rollback failed: PUBLIC USAGE was not restored';
  end if;
  if exists (select 1 from pg_policies where schemaname='public' and tablename='catalogo_linhas'
    and policyname in ('catalogo_linhas_insert_admin','catalogo_linhas_update_admin','catalogo_linhas_delete_admin')
    and (roles <> array['authenticated']::name[] or permissive <> 'PERMISSIVE')) then
    raise exception 'B1.09 rollback failed: SEC-009 policy roles/permissiveness differ';
  end if;
end $$;
commit;
