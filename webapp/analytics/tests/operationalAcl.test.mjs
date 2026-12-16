import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

// Run against an isolated, in-memory PGlite 17 engine. No credentials or network.
const app = process.env.ORI_HISTORY_SOURCE ?? fileURLToPath(new URL('../../', import.meta.url));
const engine = process.env.ORI_PG_ENGINE;
if (!engine) throw new Error('Set ORI_PG_ENGINE to the local PGlite dist/index.js');
const { PGlite } = await import(pathToFileURL(engine).href);
const { pg_trgm } = await import(pathToFileURL(resolve(engine, '../contrib/pg_trgm.js')).href);

const sql = (name) => readFile(join(app, name), 'utf8');
const ids = {
  admin: '10000000-0000-4000-8000-000000000001',
  inactive: '10000000-0000-4000-8000-000000000002',
  client: '10000000-0000-4000-8000-000000000003',
  rep: '10000000-0000-4000-8000-000000000004',
  line: '10000000-0000-4000-8000-000000000005',
};
const familyTables = ['catalogo_linhas', 'catalogo_familias', 'catalogo_familias_produtos',
  'catalogo_familias_linhas', 'catalogo_familias_paginas'];
const tables = [...familyTables, 'catalogo_categorias', 'catalogo_selecoes',
  'conteudo_site', 'leads', 'produtos', 'profiles', 'vendedor_atividade'];
const privileges = ['TRUNCATE', 'TRIGGER', 'MAINTAIN', 'REFERENCES'];

async function seed(db) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role supabase_auth_admin;
    create role supabase_admin;
    create role authenticator noinherit nobypassrls;
    create role dashboard_user;
    create role supabase_etl_admin;
    create role supabase_privileged_role;
    create role supabase_read_only_user;
    create role supabase_realtime_admin;
    create role supabase_replication_admin;
    create role supabase_storage_admin;
    grant anon, authenticated, service_role to authenticator;
    create schema auth;
    create schema graphql_public;
    grant usage on schema graphql_public to anon, authenticated;
    grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin, supabase_admin;
    grant usage on schema public to public, postgres, anon, authenticated, service_role;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb,
      raw_app_meta_data jsonb not null default '{}'::jsonb);
    grant insert on auth.users to supabase_auth_admin;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    create extension if not exists pg_trgm;
  `);
  const canonical = join(app, '../supabase/migrations');
  for (const name of (await readdir(canonical)).filter((entry) => /^00(0[1-9]|1[0-3])_.*\.sql$/.test(entry)).sort()) {
    await db.exec((await readFile(join(canonical, name), 'utf8')).replace(/^\uFEFF/, ''));
  }

  // The family DDL and managed function were reported remotely, but aren't in
  // 0001–0013. Model only the shapes used by the versioned family-save RPC.
  await db.exec(`
    create table public.catalogo_linhas(id uuid primary key, nome text, ativo boolean default true);
    create table public.catalogo_familias(id uuid primary key default gen_random_uuid(), nome text,
      marca text, veiculo text, anos text, ordem integer, ativo boolean, updated_at timestamptz);
    create table public.catalogo_familias_produtos(familia_id uuid references public.catalogo_familias,
      produto_id bigint references public.produtos, primary key(familia_id, produto_id));
    create table public.catalogo_familias_linhas(familia_id uuid references public.catalogo_familias,
      linha_id uuid references public.catalogo_linhas, primary key(familia_id, linha_id));
    create table public.catalogo_familias_paginas(id uuid primary key default gen_random_uuid(),
      familia_id uuid references public.catalogo_familias, imagem_url text, titulo text, ordem integer,
      ativo boolean, updated_at timestamptz);
    create function public.rls_auto_enable() returns event_trigger
      language plpgsql security definer set search_path = pg_catalog as $$ begin null; end $$;
    create event trigger managed_rls_fixture on ddl_command_end when tag in ('CREATE TABLE')
      execute function public.rls_auto_enable();
  `);
  for (const table of familyTables) {
    await db.exec(`alter table public.${table} enable row level security;
      grant select on public.${table} to anon, authenticated;
      create policy read_fixture on public.${table} for select using (true);`);
  }
  await db.exec(`create policy catalogo_linhas_insert_admin on public.catalogo_linhas
      for insert with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));
    create policy catalogo_linhas_update_admin on public.catalogo_linhas
      for update using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));
    create policy catalogo_linhas_delete_admin on public.catalogo_linhas
      for delete using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));
    grant insert, update, delete on public.catalogo_linhas to authenticated;`);
  await db.exec(await sql('20261021_salvar_catalogo_familia_produtos.sql'));
  await db.exec(`
    grant truncate, trigger, maintain, references on ${tables.filter((table) => table !== 'catalogo_familias_produtos').map((table) => 'public.' + table).join(', ')}
      to anon, authenticated;
    alter default privileges for role postgres in schema public
      grant insert, select, truncate, trigger, maintain, references on tables to anon, authenticated;
    alter default privileges for role supabase_admin
      grant select, truncate, trigger, maintain, references on tables to anon, authenticated;
    insert into public.catalogo_linhas values ('${ids.line}','Pesada',true);
    insert into public.produtos(codigo) values ('fixture');
  `);
  await db.exec(`set role supabase_auth_admin;
    insert into auth.users values ('${ids.admin}','admin@fixture.test','{"full_name":"Admin"}'),
    ('${ids.inactive}','inactive@fixture.test','{}'), ('${ids.client}','client@fixture.test','{}'),
    ('${ids.rep}','rep@fixture.test','{}'); reset role;`);

  // Seed roles before exercising the user-facing guard. The trigger is restored
  // immediately and remains enabled for all operational checks.
  await db.exec(`alter table public.profiles disable trigger profiles_prevent_self_role_ativo_change;
    update public.profiles set role='admin' where id in ('${ids.admin}','${ids.inactive}');
    update public.profiles set ativo=false where id='${ids.inactive}';
    update public.profiles set role='vendedor' where id='${ids.rep}';
    alter table public.profiles enable trigger profiles_prevent_self_role_ativo_change;`);
}

async function asRole(db, role, uid, run) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${uid}',false)`);
  try { await run(); } finally { await db.exec('reset role'); }
}

async function acl(db, hardened) {
  for (const role of ['anon', 'authenticated']) {
    for (const table of tables) {
      const { rows: [record] } = await db.query(`select
        has_table_privilege($1,$2,'TRUNCATE') as truncate, has_table_privilege($1,$2,'TRIGGER') as trigger,
        has_table_privilege($1,$2,'MAINTAIN') as maintain, has_table_privilege($1,$2,'REFERENCES') as references`,
      [role, 'public.' + table]);
      for (const privilege of privileges) {
        assert.equal(record[privilege.toLowerCase()],
          !hardened && table !== 'catalogo_familias_produtos',
          `${role} ${privilege} ${table}`);
      }
    }
  }
  const { rows: [result] } = await db.query(`
    select exists (select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
      where n.nspname='public' and a.grantee=0 and a.privilege_type='USAGE') as public_usage
  `);
  assert.equal(result.public_usage, !hardened);
  const { rows: [superAdmin] } = await db.query(`select exists (
    select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname='public' and a.grantee='supabase_admin'::regrole and a.privilege_type='USAGE'
  ) as explicit_usage`);
  assert.equal(superAdmin.explicit_usage, false, 'supabase_admin receives no explicit public USAGE');
  for (const role of ['postgres', 'anon', 'authenticated', 'service_role']) {
    const { rows: [entry] } = await db.query(`select pg_get_userbyid(a.grantor) as grantor
      from pg_namespace n cross join lateral aclexplode(n.nspacl) a
      where n.nspname='public' and a.grantee=$1::regrole and a.privilege_type='USAGE'`, [role]);
    assert.equal(entry?.grantor, 'pg_database_owner', `baseline public USAGE grantor for ${role}`);
  }
  for (const role of ['authenticator', 'dashboard_user', 'supabase_auth_admin',
    'supabase_etl_admin', 'supabase_privileged_role', 'supabase_read_only_user',
    'supabase_realtime_admin', 'supabase_replication_admin', 'supabase_storage_admin']) {
    const { rows: [entry] } = await db.query(`select exists (
      select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
      where n.nspname='public' and a.grantee=$1::regrole and a.privilege_type='USAGE'
    ) as explicit_usage`, [role]);
    assert.equal(entry.explicit_usage, hardened, `managed explicit grant for ${role}`);
  }
  for (const role of ['authenticator', 'dashboard_user', 'supabase_auth_admin',
    'supabase_etl_admin', 'supabase_privileged_role', 'supabase_read_only_user',
    'supabase_realtime_admin', 'supabase_replication_admin', 'supabase_storage_admin']) {
    const { rows: [grant] } = await db.query('select has_schema_privilege($1, $2, \'USAGE\') as usage', [role, 'public']);
    assert.equal(grant.usage, true, `managed role retains public USAGE: ${role}`);
  }
  for (const name of ['handle_new_user','is_active_user','is_admin','prevent_catalogo_categoria_cycle',
    'prevent_self_role_ativo_change','rls_auto_enable','set_catalogo_categoria_auditoria',
    'set_produtos_auditoria','salvar_catalogo_familia']) {
    const { rows: [routine] } = await db.query(`select exists (
      select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.pronamespace='public'::regnamespace and p.proname=$1 and a.grantee=0
        and a.privilege_type='EXECUTE') as public_exec`, [name]);
    assert.equal(routine.public_exec, name !== 'salvar_catalogo_familia' && (!hardened || name === 'rls_auto_enable'), name);
  }
}

async function policySnapshot(db) {
  const { rows } = await db.query(`select policyname, cmd, qual, with_check
    from pg_policies where schemaname='public' and tablename='catalogo_linhas'
    and policyname = any(array['catalogo_linhas_insert_admin',
      'catalogo_linhas_update_admin', 'catalogo_linhas_delete_admin']) order by policyname`);
  assert.equal(rows.length, 3, 'three SEC-009 policies in baseline');
  return rows;
}

async function aclSnapshot(db) {
  const rows = [];
  for (const role of ['anon', 'authenticated']) for (const table of tables) {
    const { rows: [grant] } = await db.query(`select
      has_table_privilege($1,$2,'TRUNCATE') as truncate,
      has_table_privilege($1,$2,'TRIGGER') as trigger,
      has_table_privilege($1,$2,'MAINTAIN') as maintain,
      has_table_privilege($1,$2,'REFERENCES') as references`, [role, `public.${table}`]);
    rows.push({ role, table, ...grant });
  }
  return rows;
}

async function restoreAclSnapshot(db, rows) {
  for (const row of rows) {
    const restored = privileges.filter((privilege) => row[privilege.toLowerCase()]);
    if (restored.length) await db.exec(`grant ${restored.join(', ')} on table public.${row.table} to ${row.role}`);
  }
}

const publicRoutineNames = ['handle_new_user', 'is_active_user', 'is_admin', 'prevent_catalogo_categoria_cycle',
  'prevent_self_role_ativo_change', 'rls_auto_enable', 'set_catalogo_categoria_auditoria',
  'set_produtos_auditoria', 'salvar_catalogo_familia'];

async function functionSnapshot(db) {
  const rows = [];
  for (const name of publicRoutineNames) {
    const { rows: [result] } = await db.query(`select exists (
      select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.pronamespace='public'::regnamespace and p.proname=$1 and a.grantee=0
        and a.privilege_type='EXECUTE') as public_exec`, [name]);
    rows.push({ name, ...result });
  }
  return rows;
}

async function restoreFunctionSnapshot(db, rows) {
  for (const row of rows.filter((entry) => entry.public_exec)) {
    const { rows: routines } = await db.query(`select p.oid::regprocedure::text as routine
      from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=$1`, [row.name]);
    for (const routine of routines) await db.exec(`grant execute on function ${routine.routine} to public`);
  }
}

// Production rollback receives these expressions from the approved read-only
// preflight export. The fixture substitutes its captured baseline here, proving
// the same operator procedure without inventing a production predicate.
async function restorePolicySnapshot(db, rows) {
  for (const row of rows) {
    const name = row.policyname;
    await db.exec(`drop policy ${name} on public.catalogo_linhas`);
    if (row.cmd === 'INSERT') await db.exec(`create policy ${name} on public.catalogo_linhas for insert with check (${row.with_check})`);
    if (row.cmd === 'UPDATE') {
      const check = row.with_check ? ` with check (${row.with_check})` : '';
      await db.exec(`create policy ${name} on public.catalogo_linhas for update using (${row.qual})${check}`);
    }
    if (row.cmd === 'DELETE') await db.exec(`create policy ${name} on public.catalogo_linhas for delete using (${row.qual})`);
  }
}

function effectivePolicies(rows) {
  return rows.map((row) => ({ ...row, with_check: row.with_check ?? (row.cmd === 'UPDATE' ? row.qual : null) }));
}

async function business(db, iteration, hardened = false) {
  const newId = `10000000-0000-4000-8000-00000000000${6 + iteration}`;
  await asRole(db, 'supabase_auth_admin', '', async () => {
    await db.query('insert into auth.users values ($1,$2,$3)', [newId, 'signup@fixture.test', '{"full_name":"Cadastro"}']);
  });
  assert.equal((await db.query('select nome from public.profiles where id=$1', [newId])).rows[0].nome, 'Cadastro');
  await asRole(db, 'anon', '', async () => {
    assert.equal((await db.query('select public.is_admin() as result')).rows[0].result, false);
    for (const table of ['produtos', 'catalogo_categorias', 'conteudo_site', ...familyTables]) {
      await db.query(`select * from public.${table} limit 1`);
    }
    await db.exec("insert into public.leads(nome) values ('lead anônimo do PDF')");
    await assert.rejects(db.query('select * from public.profiles'), { code: '42501' });
  });
  for (const [kind, id] of Object.entries(ids).filter(([key]) => key !== 'line')) {
    await asRole(db, 'authenticated', id, async () => {
      assert.equal((await db.query('select public.is_admin() as admin, public.is_active_user() as active')).rows[0].admin, kind === 'admin');
      assert.equal((await db.query('select public.is_active_user() as active')).rows[0].active, kind !== 'inactive');
      const save = () => db.query(`select public.salvar_catalogo_familia(null,
        '{"nome":"Família fixture","marca":"ORI","veiculo":"Fixture","anos":"2026","ativo":true,"ordem":0,"produto_ids":["1"]}',
        array[$1]::uuid[], '[{"imagem_url":"https://fixture.test/capa.png"}]') as result`, [ids.line]);
      if (kind === 'admin') {
        assert.equal((await save()).rows[0].result.ok, true);
        await db.exec(`update public.produtos set descricao='revisado' where codigo='fixture';
          insert into public.catalogo_categorias(nome) values ('raiz-${iteration}'), ('filha-${iteration}');
          update public.catalogo_categorias set parent_id = (select id from public.catalogo_categorias where nome='raiz-${iteration}') where nome='filha-${iteration}';`);
        assert.equal((await db.query("select updated_by from public.produtos where codigo='fixture'")).rows[0].updated_by, ids.admin);
        await assert.rejects(db.exec(`update public.catalogo_categorias set parent_id =
          (select id from public.catalogo_categorias where nome='filha-${iteration}') where nome='raiz-${iteration}'`));
        if (hardened) {
          await db.query("insert into public.catalogo_linhas(id,nome) values ('20000000-0000-4000-8000-000000000001','Admin')");
          await db.query("update public.catalogo_linhas set nome='Admin revisada' where id='20000000-0000-4000-8000-000000000001'");
          await db.query("delete from public.catalogo_linhas where id='20000000-0000-4000-8000-000000000001'");
        }
      } else {
        await assert.rejects(save(), { code: '42501' });
        const update = await db.query("update public.produtos set descricao='indevido' where codigo='fixture' returning id");
        assert.equal(update.rows.length, 0);
        if (hardened) await assert.rejects(db.query("insert into public.catalogo_linhas(id,nome) values ('20000000-0000-4000-8000-000000000002','Negada')"), { code: '42501' });
      }
      if (kind === 'client') {
        await db.query("update public.profiles set nome='Cliente editado' where id=$1", [id]);
        await assert.rejects(db.query("update public.profiles set role='admin' where id=$1", [id]));
        await db.query("insert into public.catalogo_selecoes(user_id,nome) values ($1,'Seleção')", [id]);
      }
      if (kind === 'rep') {
        await db.query("insert into public.vendedor_atividade(vendedor_id,tipo) values($1,'login')", [id]);
      }
    });
  }
}

test('PostgreSQL 17 operational ACL, real versioned triggers, administrative RPC and collector isolation', async () => {
  const db = new PGlite({ extensions: { pg_trgm } });
  try {
    const { rows: [version] } = await db.query('show server_version');
    assert.match(version.server_version, /^17\./);
    await seed(db);
    await db.exec(await sql('analytics/migrations/preflight_operational_acl.sql'));
    const migration = await sql('analytics/migrations/0014_operational_acl_hardening.sql');
    const rollback = await sql('analytics/migrations/0014_operational_acl_rollback.sql');
    const analytics = await sql('analytics/migrations/0014_analytics_history.sql');
    const analyticsRollback = await sql('analytics/activation/0015_analytics_history_rollback.sql');
    const identityProvisioning = await sql('analytics/migrations/0016_collector_identity_provisioning.sql');
    await db.exec(identityProvisioning);
    const ordinaryId = '40000000-0000-4000-8000-000000000001';
    const technicalId = '40000000-0000-4000-8000-000000000002';
    await asRole(db, 'supabase_auth_admin', '', async () => {
      await db.query(`insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values
        ($1,'ordinary@fixture.test','{"ori_identity":"analytics_collector","full_name":"Conventional"}','{}'),
        ($2,'collector@fixture.test','{}','{"ori_identity":"analytics_collector"}')`, [ordinaryId, technicalId]);
    });
    assert.equal((await db.query('select count(*)::integer as count from public.profiles where id=$1', [ordinaryId])).rows[0].count, 1,
      'editable user metadata cannot suppress conventional profile creation');
    assert.equal((await db.query('select count(*)::integer as count from public.profiles where id=$1', [technicalId])).rows[0].count, 0,
      'administrative technical marker creates no operational profile');
    await asRole(db, 'authenticated', technicalId, async () => {
      const { rows: [identity] } = await db.query('select public.is_admin() as admin, public.is_active_user() as active');
      assert.deepEqual(identity, { admin: false, active: false });
      await assert.rejects(db.query("insert into public.catalogo_selecoes(user_id,nome) values ($1,'indevida')", [technicalId]), { code: '42501' });
    });
    await acl(db, false);
    const baselinePolicies = await policySnapshot(db);
    const baselineAcl = await aclSnapshot(db);
    const baselineFunctions = await functionSnapshot(db);
    await business(db, 0);
    await assert.rejects(db.exec(analytics), /Collector isolation prerequisite failed/);
    await db.exec('rollback');

    const { rows: [defaults] } = await db.query("select defaclacl::text acl from pg_default_acl where defaclrole='supabase_admin'::regrole");
    await db.exec(`alter default privileges for role postgres grant maintain on tables to anon`);
    await assert.rejects(db.exec(migration), /Global postgres table defaults need separate review/);
    await db.exec('rollback');
    await acl(db, false);
    await db.exec(`alter default privileges for role postgres revoke maintain on tables from anon`);

    await db.exec('grant usage on schema public to supabase_admin');
    await assert.rejects(db.exec(migration), /supabase_admin must not have explicit public USAGE/);
    await db.exec('rollback');
    await db.exec('revoke usage on schema public from supabase_admin');

    await db.exec(migration);
    await acl(db, true);
    await business(db, 1, true);
    const hardenedPolicies = await policySnapshot(db);
    assert.ok(hardenedPolicies.every((policy) => /(^|\W)is_admin\(\)/.test(policy.qual ?? policy.with_check)),
      'each SEC-009 policy resolves to the central active-admin predicate');

    // Explicit rollback restores the known schema ACL delta; an operator then
    // substitutes the preflight policy expressions in the marked rollback file.
    await db.exec(rollback);
    await acl(db, false);
    assert.deepEqual(effectivePolicies(await policySnapshot(db)), effectivePolicies(baselinePolicies));

    // Reapply from the reconciled baseline; it must deterministically restore
    // both the ACL and SEC-009 predicates before analytics is provisioned.
    await db.exec(migration);
    await acl(db, true);
    assert.deepEqual(await policySnapshot(db), hardenedPolicies);
    await db.exec('create table public.default_grant_fixture (id integer)');
    for (const role of ['anon', 'authenticated']) {
      assert.equal((await db.query("select has_table_privilege($1,'public.default_grant_fixture','SELECT') as allowed", [role])).rows[0].allowed, true);
      for (const privilege of privileges) {
        assert.equal((await db.query("select has_table_privilege($1,'public.default_grant_fixture',$2) as allowed", [role, privilege])).rows[0].allowed, false);
      }
    }
    assert.equal((await db.query("select defaclacl::text acl from pg_default_acl where defaclrole='supabase_admin'::regrole")).rows[0].acl, defaults.acl);
    await db.exec(analytics);
    for (const role of ['anon', 'authenticated', 'service_role', 'ori_analytics_collector']) {
      const { rows: [permission] } = await db.query(`select has_function_privilege($1,
        'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)', 'EXECUTE') as allowed`, [role]);
      assert.equal(permission.allowed, false, `analytics_read denied to ${role}`);
    }
    const { rows: [ingest] } = await db.query(`select has_function_privilege('ori_analytics_collector',
      'ori_analytics_ingest.analytics_claim(uuid,text,text,timestamptz)', 'EXECUTE') as allowed`);
    assert.equal(ingest.allowed, true, 'collector retains only the ingest contract');
    await db.exec(`insert into ori_analytics.collector_policy(singleton,subject,enabled,ga4_scope,clarity_scope,cloudflare_scope)
      values (true,'${ids.admin}',true,'123','fixture','0123456789abcdef0123456789abcdef');
      insert into ori_analytics.runs(id,source,scope,slot,status,finished_at)
      values ('30000000-0000-4000-8000-000000000001','ga4','123',clock_timestamp(),'success',clock_timestamp());`);
    await db.exec(analyticsRollback);
    assert.equal((await db.query('select enabled from ori_analytics.collector_policy where singleton')).rows[0].enabled, false);
    assert.equal((await db.query('select count(*)::integer as count from ori_analytics.runs')).rows[0].count, 1,
      'non-destructive rollback preserves analytics history');
    assert.equal((await db.query(`select has_function_privilege('ori_analytics_collector',
      'ori_analytics_ingest.analytics_claim(uuid,text,text,timestamptz)', 'EXECUTE') as allowed`)).rows[0].allowed, false);
    await asRole(db, 'ori_analytics_collector', '', async () => {
      await assert.rejects(db.query('select * from public.profiles'), { code: '42501' });
      await assert.rejects(db.query('select * from public.leads'), { code: '42501' });
    });
  } finally {
    await db.close();
  }
});
