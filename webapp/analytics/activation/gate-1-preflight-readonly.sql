-- DIG-03/B2.01 / GATE 1. Execute as the authorized database reviewer only.
-- Read-only evidence; no rows from operational tables are selected.
begin read only;

select current_database() as database_name, current_user as execution_role,
  version() as postgres_version, current_setting('pgrst.db_schemas', true) as exposed_schemas;

select n.nspname as schema, pg_get_userbyid(n.nspowner) as owner,
  case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
  pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
where n.nspname in ('public', 'ori_analytics', 'ori_analytics_ingest') order by 1, 3, 5;

select r.rolname, r.rolsuper, r.rolbypassrls, r.rolinherit, r.rolcanlogin
from pg_roles r where r.rolname in ('anon','authenticated','service_role','postgres','supabase_admin',
  'authenticator','dashboard_user','supabase_auth_admin','supabase_etl_admin',
  'supabase_privileged_role','supabase_read_only_user','supabase_realtime_admin',
  'supabase_replication_admin','supabase_storage_admin','ori_analytics_collector') order by 1;

select member.rolname as member, parent.rolname as granted_role, m.admin_option,
  m.inherit_option, m.set_option
from pg_auth_members m join pg_roles member on member.oid=m.member
join pg_roles parent on parent.oid=m.roleid
where member.rolname in ('authenticator','ori_analytics_collector') order by 1,2;

select c.oid::regclass as relation, pg_get_userbyid(c.relowner) as owner, c.relrowsecurity,
  case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
  pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_class c join pg_namespace n on n.oid=c.relnamespace
left join lateral aclexplode(coalesce(c.relacl, acldefault(case when c.relkind='S' then 's' else 'r' end::char,c.relowner))) a on true
where n.nspname='public' and c.relname in ('catalogo_categorias','catalogo_familias','catalogo_familias_linhas',
  'catalogo_familias_paginas','catalogo_familias_produtos','catalogo_linhas','catalogo_selecoes',
  'conteudo_site','leads','produtos','profiles','vendedor_atividade') order by 1,4,6;

select pg_get_userbyid(d.defaclrole) as creator, coalesce(n.nspname,'(global)') as schema,
  d.defaclobjtype as object_type, case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
  pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace
cross join lateral aclexplode(d.defaclacl) a
where d.defaclrole in ('postgres'::regrole,'supabase_admin'::regrole) order by 1,2,3,4,6;

select p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check
from pg_policies p where p.schemaname='public' and p.tablename='catalogo_linhas' order by p.policyname;

select p.oid::regprocedure as routine, pg_get_userbyid(p.proowner) as owner, p.prosecdef,
  p.proconfig, case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
  pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a
where n.nspname='public' and (p.prosecdef or p.proname in ('is_admin','is_active_user','analytics_read')) order by 1,5;

select e.evtname, e.evtevent, e.evtenabled, e.evtfoid::regprocedure
from pg_event_trigger e order by 1;

commit;
