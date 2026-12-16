import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const engine = process.env.ORI_PG_ENGINE;

if (!engine) throw new Error('ORI_PG_ENGINE missing');

const { PGlite } = await import(pathToFileURL(engine).href);

const migration = name => readFile(
  new URL('../../../supabase/migrations/' + name,
    import.meta.url),
  'utf8'
);

const rollback = await readFile(
  new URL('../activation/0017_0018_pre_activation_rollback.sql',
    import.meta.url),
  'utf8'
);

const m15 = await migration('0015_analytics_history.sql');
const m17 = await migration(
  '0017_analytics_report_classification.sql'
);
const m18 = await migration(
  '0018_catalog_analytics_authorization.sql'
);

const uid = '10000000-0000-4000-8000-000000000001';
const collector = '10000000-0000-4000-8000-000000000099';
const run = '20000000-0000-4000-8000-000000000001';

async function seed(db) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role authenticator noinherit;
    create role supabase_auth_admin;

    create schema auth;

    revoke usage, create on schema public from public;

    grant usage on schema public
      to anon,authenticated,service_role,supabase_auth_admin;

    grant usage on schema auth
      to anon,authenticated,service_role,supabase_auth_admin;

    create function auth.uid()
    returns uuid language sql stable
    as $$
      select nullif(
        current_setting('request.jwt.claim.sub',true),''
      )::uuid
    $$;

    create table public.profiles(
      id uuid primary key,
      role text not null,
      ativo boolean not null
    );

    create function public.is_admin()
    returns boolean
    language sql stable security definer
    set search_path = ''
    as $$
      select exists(
        select 1 from public.profiles
        where id = auth.uid()
          and role='admin'
          and ativo=true
      )
    $$;

    insert into public.profiles
    values ('${uid}','admin',true);
  `);

  await db.exec(m15);

  await db.exec(`
    insert into ori_analytics.collector_policy(
      subject,enabled,ga4_scope,clarity_scope,cloudflare_scope
    ) values (
      '${collector}',true,'123','fixture',repeat('a',32)
    );

    insert into ori_analytics.runs(
      id,source,scope,slot,status,finished_at,outcomes
    ) values (
      '${run}','ga4','123',now(),
      'success',now(),
      '[{"report":"daily","state":"ok","coverage":{}}]'
    );

    insert into ori_analytics.snapshots(
      source,scope,report,window_from,window_to,
      window_kind,time_zone,updated_at,run_id,
      state,coverage,rows
    ) values (
      'ga4','123','daily',
      now()-interval '1 day',now(),
      'day','UTC',now(),'${run}',
      'ok','{}',
      '[{"dimensions":{},"metrics":{"sessions":42}}]'
    );

    insert into ori_analytics.clarity_calls(scope)
    values ('fixture');
  `);
}

async function captureData(db) {
  const data = {};

  for (const table of [
    'collector_policy',
    'runs',
    'snapshots',
    'clarity_calls'
  ]) {
    const result = await db.query(`
      select to_jsonb(t) as data
      from ori_analytics.${table} as t
      order by to_jsonb(t)::text
    `);

    data[table] = result.rows;
  }

  return data;
}

async function captureFunctions(db) {
  const { rows } = await db.query(`
    select
      pg_get_functiondef(
        'ori_analytics.valid_report(text,text)'::regprocedure
      ) as valid_report,
      pg_get_functiondef(
        'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)'::regprocedure
      ) as analytics_read
  `);

  return rows[0];
}

async function captureClassification(db) {
  const { rows } = await db.query(`
    select *
    from ori_analytics.report_classification
    order by source,report
  `);

  return rows;
}

async function assertSealed(db) {
  for (const role of [
    'anon','authenticated','service_role',
    'ori_analytics_collector','supabase_auth_admin'
  ]) {
    const { rows } = await db.query(`
      select has_function_privilege(
        $1,
        'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
        'EXECUTE'
      ) as allowed
    `,[role]);

    assert.equal(rows[0].allowed,false);
  }
}

async function assertCollector(db) {
  const { rows } = await db.query(`
    select
      ori_analytics.collector_isolated() as isolated,
      has_function_privilege(
        'ori_analytics_collector',
        'ori_analytics_ingest.analytics_finish(uuid,text,jsonb)',
        'EXECUTE'
      ) as ingest
  `);

  assert.deepEqual(rows[0],{
    isolated:true,
    ingest:true
  });
}

test('C02-C05: rollback, preservation and deterministic reapplication', async () => {
  const db = new PGlite();

  try {
    await seed(db);

    const originalData = await captureData(db);
    const originalFunctions = await captureFunctions(db);

    await db.exec(m17);
    await db.exec(m18);

    const classification = await captureClassification(db);
    const migratedFunctions = await captureFunctions(db);

    assert.equal(classification.length,18);
    assert.deepEqual(await captureData(db),originalData);

    await assertSealed(db);
    await assertCollector(db);

    await db.exec(rollback);

    assert.deepEqual(await captureData(db),originalData);
    assert.deepEqual(
      await captureFunctions(db),originalFunctions
    );

    const { rows } = await db.query(`
      select
        to_regclass(
          'ori_analytics.report_classification'
        ) is null as classification_removed,
        to_regclass(
          'ori_analytics.catalog_authorizations'
        ) is null as authorizations_removed
    `);

    assert.deepEqual(rows[0],{
      classification_removed:true,
      authorizations_removed:true
    });

    console.log('C02_ROLLBACK_DATA_PRESERVED: PASS');

    await assertSealed(db);

    await db.exec('set role authenticated');

    try {
      await db.query(
        "select set_config('request.jwt.claim.sub',$1,false)",
        [uid]
      );

      await assert.rejects(
        db.query(`
          select public.analytics_read(
            'ga4','123','daily',
            now()-interval '2 days',now()
          )
        `),
        {code:'42501'}
      );
    } finally {
      await db.exec('reset role');
    }

    console.log('C03_ROLLBACK_RPC_SEALED: PASS');

    await assertCollector(db);

    await db.exec(m17);
    await db.exec(m18);

    assert.deepEqual(
      await captureClassification(db),classification
    );

    assert.deepEqual(
      await captureFunctions(db),migratedFunctions
    );

    assert.deepEqual(await captureData(db),originalData);

    await assertSealed(db);
    await assertCollector(db);

    console.log('C04_DETERMINISTIC_REAPPLICATION: PASS');
    console.log('C05_COLLECTOR_ISOLATION_PRESERVED: PASS');

  } finally {
    await db.close();
  }
});

test('rollback refuses provisioned consumers and classification changes', async () => {
  const db = new PGlite();

  try {
    await seed(db);
    await db.exec(m17);
    await db.exec(m18);

    const originalData = await captureData(db);

    await db.exec(`
      insert into ori_analytics.catalog_authorizations(
        subject,source,report,scope,enabled
      ) values (
        '${uid}','ga4','daily','123',false
      )
    `);

    await assert.rejects(
      db.exec(rollback),
      /consumer authorizations exist/
    );

    await db.exec('rollback');

    const preserved = await db.query(`
      select count(*)::int as count
      from ori_analytics.catalog_authorizations
    `);

    assert.equal(preserved.rows[0].count,1);

    console.log('C02A_PROVISIONED_CONSUMERS_PROTECTED: PASS');

    await db.exec(`
      delete from ori_analytics.catalog_authorizations;

      update ori_analytics.report_classification
      set classification='S1',catalog_read=true
      where source='ga4' and report='daily';
    `);

    await assert.rejects(
      db.exec(rollback),
      /classification changed/
    );

    await db.exec('rollback');

    const classified = await db.query(`
      select classification,catalog_read
      from ori_analytics.report_classification
      where source='ga4' and report='daily'
    `);

    assert.deepEqual(classified.rows[0],{
      classification:'S1',
      catalog_read:true
    });

    console.log('C02B_CLASSIFICATION_CHANGES_PROTECTED: PASS');

    await db.exec(`
      update ori_analytics.report_classification
      set classification='S2',catalog_read=false
      where source='ga4' and report='daily';

      insert into ori_analytics.report_classification(
        source,report,classification
      ) values ('ga4','future_catalog','S1');
    `);

    await assert.rejects(
      db.exec(rollback),
      /report inventory changed/
    );

    await db.exec('rollback');

    console.log('C02C_EXPANDED_INVENTORY_PROTECTED: PASS');

    await db.exec(`
      delete from ori_analytics.report_classification
      where report='future_catalog';

      insert into ori_analytics.snapshots(
        source,scope,report,window_from,window_to,
        window_kind,time_zone,updated_at,run_id,
        state,coverage,rows
      ) values (
        'ga4','123','future_catalog',
        now()-interval '1 day',now(),
        'day','UTC',now(),'${run}',
        'ok','{}',
        '[{"dimensions":{},"metrics":{"sessions":1}}]'
      )
    `);

    await assert.rejects(
      db.exec(rollback),
      /non-legacy snapshots exist/
    );

    await db.exec('rollback');

    console.log('C02D_NON_LEGACY_SNAPSHOTS_PROTECTED: PASS');

    await db.exec(`
      delete from ori_analytics.snapshots
      where report='future_catalog';

      update ori_analytics.runs
      set outcomes='[{"report":"future_catalog","state":"failed"}]'
      where id='${run}';
    `);

    await assert.rejects(
      db.exec(rollback),
      /non-legacy outcomes exist/
    );

    await db.exec('rollback');

    console.log('C02E_NON_LEGACY_OUTCOMES_PROTECTED: PASS');

    await db.exec(`
      update ori_analytics.runs
      set outcomes='[{"report":"daily","state":"ok","coverage":{}}]'
      where id='${run}';
    `);

    assert.deepEqual(await captureData(db),originalData);

    await assertSealed(db);
    await assertCollector(db);

  } finally {
    await db.close();
  }
});
