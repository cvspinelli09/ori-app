-- Evidence queries only. Run as a reviewer against a known project after authorization.
-- SQL clients may display function signatures and role names. No row data is queried.
begin read only;

select n.nspname, pg_get_userbyid(n.nspowner) as owner,
       case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
       pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
where n.nspname not like 'pg_%' and n.nspname <> 'information_schema'
order by 1, 3, 5;

select pg_get_userbyid(d.defaclrole) as creator, coalesce(n.nspname, '(global)') as scope,
       d.defaclobjtype as object_kind,
       case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
       pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
cross join lateral aclexplode(d.defaclacl) a
where d.defaclrole in ('postgres'::regrole, 'supabase_admin'::regrole)
order by 1, 2, 3, 4, 6;

select c.oid::regclass as relation, pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity, c.relforcerowsecurity,
       case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
       pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_class c join pg_namespace n on n.oid = c.relnamespace
left join lateral aclexplode(coalesce(c.relacl, acldefault(
  case c.relkind when 'S' then 's' else 'r' end::"char", c.relowner))) a on true
where n.nspname = 'public' and c.relkind in ('r','p','v','m','f','S')
order by 1, 5, 7;

select c.oid::regclass as relation, col.attname as column_name,
       case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
       pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_class c join pg_namespace n on c.relnamespace = n.oid
join pg_attribute col on col.attrelid = c.oid and col.attnum > 0 and not col.attisdropped
cross join lateral aclexplode(col.attacl) a
where n.nspname = 'public'
order by 1, 2, 3;

select p.oid::regprocedure as routine, pg_get_userbyid(p.proowner) as owner, p.proconfig,
       case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
       pg_get_userbyid(a.grantor) as grantor, a.privilege_type, a.is_grantable
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where n.nspname = 'public' and p.prosecdef
order by 1, 4;

select c.oid::regclass as object, t.tgname, t.tgfoid::regprocedure as routine
from pg_trigger t join pg_class c on t.tgrelid = c.oid
where t.tgfoid in (select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace)
order by 1, 2;

select e.evtname, e.evtevent, e.evtenabled, e.evtfoid::regprocedure as routine
from pg_event_trigger e
where e.evtfoid in (select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace)
order by 1;

select rolname, rolsuper, rolbypassrls, rolinherit
from pg_roles where rolname in ('anon', 'authenticated', 'authenticator', 'supabase_auth_admin',
  'supabase_admin', 'service_role', 'ori_analytics_collector');

select member.rolname as member, parent.rolname as granted_role, m.set_option, m.inherit_option
from pg_auth_members m join pg_roles member on m.member = member.oid join pg_roles parent on m.roleid = parent.oid
where member.rolname in ('authenticator', 'anon', 'authenticated', 'ori_analytics_collector');

select tablename, policyname, roles, cmd, qual, with_check from pg_policies
where schemaname = 'public' order by 1, 2;

commit;
