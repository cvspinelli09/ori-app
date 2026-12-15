import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const engine = process.env.ORI_PG_ENGINE;

if (!engine) throw new Error('ORI_PG_ENGINE missing');

const { PGlite } = await import(pathToFileURL(engine).href);

const ids = {
  authorized: '10000000-0000-4000-8000-000000000001',
  unassigned: '10000000-0000-4000-8000-000000000002',
  inactive: '10000000-0000-4000-8000-000000000003',
  client: '10000000-0000-4000-8000-000000000004',
  rep: '10000000-0000-4000-8000-000000000005',
  collector: '10000000-0000-4000-8000-000000000099',
};

const migration = name => readFile(
  new URL('../../../supabase/migrations/' + name, import.meta.url),
  'utf8'
);

test('DIG04 E02 B07: catalog authorization and metadata isolation', async () => {
  const db = new PGlite();

  const rpc = (report = 'fixture_catalog', scope = '123') =>
    db.query(`
      select public.analytics_read(
        'ga4',$1,$2,now()-interval '2 days',now()
      ) as result
    `, [scope, report]);

  const denied = async (report, scope) => {
    await assert.rejects(
      rpc(report, scope),
      { code: '42501', message: 'Analytics access denied' }
    );
  };

  async function asUser(uid, callback) {
    await db.exec('set role authenticated');

    try {
      await db.query(
        "select set_config('request.jwt.claim.sub',$1,false)",
        [uid]
      );

      await callback();
    } finally {
      await db.exec('reset role');
    }
  }

  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create role authenticator noinherit;
      create role supabase_auth_admin;

      create schema auth;

      revoke usage, create on schema public from public;

      grant usage on schema public
        to anon, authenticated, service_role,
           supabase_auth_admin;

      grant usage on schema auth
        to anon, authenticated, service_role,
           supabase_auth_admin;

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
        select exists (
          select 1 from public.profiles
          where id = auth.uid()
            and role = 'admin'
            and ativo = true
        )
      $$;

      insert into public.profiles values
        ('${ids.authorized}','admin',true),
        ('${ids.unassigned}','admin',true),
        ('${ids.inactive}','admin',false),
        ('${ids.client}','cliente',true),
        ('${ids.rep}','vendedor',true);
    `);

    await db.exec(await migration(
      '0015_analytics_history.sql'
    ));

    await db.exec(await migration(
      '0017_analytics_report_classification.sql'
    ));

    await db.exec(await migration(
      '0018_catalog_analytics_authorization.sql'
    ));

    const empty = await db.query(`
      select count(*)::int as total
      from ori_analytics.catalog_authorizations
    `);

    assert.equal(empty.rows[0].total, 0);

    console.log('T01_NO_REAL_USERS_PROVISIONED: PASS');

    const roles = [
      'anon','authenticated','service_role',
      'ori_analytics_collector','supabase_auth_admin'
    ];

    for (const role of roles) {
      const rights = await db.query(`
        select
          has_function_privilege(
            $1,
            'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
            'EXECUTE'
          ) as reader,
          has_function_privilege(
            $1,
            'ori_analytics.catalog_can_read(text,text,text)',
            'EXECUTE'
          ) as predicate,
          has_table_privilege(
            $1,
            'ori_analytics.catalog_authorizations','SELECT'
          ) as auth_table
      `, [role]);

      assert.deepEqual(rights.rows[0], {
        reader: false,
        predicate: false,
        auth_table: false
      });
    }

    console.log('T02_DEFAULT_RPC_AND_ACL_SEALED: PASS');

    await db.exec(`
      insert into ori_analytics.report_classification
        (source,report,classification,catalog_read)
      values
        ('ga4','fixture_catalog','S1',true),
        ('ga4','fixture_restricted','S3',false),
        ('ga4','fixture_disabled','S1',false),
        ('ga4','fixture_public','S0',false);

      insert into ori_analytics.catalog_authorizations
        (subject,source,report,scope,enabled)
      values
        ('${ids.authorized}','ga4','fixture_catalog','123',true),
        ('${ids.inactive}','ga4','fixture_catalog','123',true),
        ('${ids.client}','ga4','fixture_catalog','123',true),
        ('${ids.rep}','ga4','fixture_catalog','123',true),
        ('${ids.authorized}','ga4','daily','123',true),
        ('${ids.authorized}','ga4','fixture_restricted','123',true),
        ('${ids.authorized}','ga4','fixture_disabled','123',true),
        ('${ids.authorized}','ga4','fixture_public','123',true);

      insert into ori_analytics.runs(
        id,source,scope,slot,status,finished_at,outcomes
      ) values (
        '20000000-0000-4000-8000-000000000001',
        'ga4','123',now(),'partial',now(),
        '[
          {"report":"fixture_catalog","state":"ok","coverage":{}},
          {"report":"daily","state":"failed","error":"provider_unavailable"},
          {"report":"fixture_restricted","state":"failed"}
        ]'::jsonb
      );

      insert into ori_analytics.snapshots(
        source,scope,report,window_from,window_to,
        window_kind,time_zone,updated_at,run_id,
        state,coverage,rows
      )
      values
        (
          'ga4','123','fixture_catalog',
          now()-interval '1 day',now(),
          'day','UTC',now(),
          '20000000-0000-4000-8000-000000000001',
          'ok','{}',
          '[{"dimensions":{},"metrics":{"sessions":42}}]'
        ),
        (
          'ga4','123','daily',
          now()-interval '1 day',now(),
          'day','UTC',now(),
          '20000000-0000-4000-8000-000000000001',
          'ok','{}',
          '[{"dimensions":{},"metrics":{"sessions":987654321}}]'
        );
    `);

    // The following grant exists ONLY in this disposable test.
    // It exercises the predicate under adversarial RPC invocation.

    await db.exec(`
      grant execute on function public.analytics_read(
        text,text,text,timestamptz,timestamptz,integer,integer
      ) to authenticated;
    `);

    await asUser(ids.authorized, async () => {
      const { rows } = await rpc();
      const result = rows[0].result;

      assert.equal(result.snapshots.length, 1);
      assert.equal(result.snapshots[0].rows[0].metrics.sessions, 42);
      assert.equal(result.latest_attempt.report, 'fixture_catalog');
      assert.equal(result.latest_attempt.state, 'ok');
      assert.equal(result.last_run, null);
      assert.equal(result.late, false);

      const serialized = JSON.stringify(result);

      assert.ok(!serialized.includes('987654321'));
      assert.ok(!serialized.includes('fixture_restricted'));
      assert.ok(!serialized.includes('provider_unavailable'));
      assert.ok(!Object.hasOwn(result.snapshots[0], 'run_id'));
      assert.ok(!Object.hasOwn(result.snapshots[0], 'quality'));

      await assert.rejects(
        db.query('select * from ori_analytics.snapshots'),
        { code: '42501' }
      );

      await assert.rejects(
        db.query('select * from ori_analytics.runs'),
        { code: '42501' }
      );
    });

    console.log('T03_AUTHORIZED_S1_READ: PASS');
    console.log('T04_SHARED_RUN_METADATA_ISOLATED: PASS');

    await asUser(ids.authorized, async () => {
      await denied('daily');
      await denied('fixture_restricted');
      await denied('fixture_public');
      await denied('fixture_disabled');
      await denied('unknown_report');
      await denied('fixture_catalog', '999');
    });

    console.log('T05_S0_S2_S3_AND_UNKNOWN_DENIED: PASS');
    console.log('T06_SCOPE_MISMATCH_DENIED: PASS');

    for (const uid of [
      ids.unassigned,
      ids.inactive,
      ids.client,
      ids.rep,
      ids.collector,
      ''
    ]) {
      await asUser(uid, async () => {
        await denied('fixture_catalog');
      });
    }

    console.log('T07_NON_AUTHORIZED_IDENTITIES_DENIED: PASS');

    await asUser(ids.authorized, async () => {
      await assert.rejects(db.exec(`
        update ori_analytics.catalog_authorizations
        set enabled=true
      `), { code: '42501' });

      await assert.rejects(db.exec(`
        update ori_analytics.report_classification
        set classification='S1', catalog_read=true
      `), { code: '42501' });
    });

    console.log('T08_NO_SELF_ESCALATION: PASS');

    await db.exec(`
      update ori_analytics.catalog_authorizations
      set enabled=false, revoked_at=clock_timestamp()
      where subject='${ids.authorized}'
        and report='fixture_catalog';
    `);

    await asUser(ids.authorized, async () => {
      await denied('fixture_catalog');
    });

    console.log('T09_REVOCATION_EFFECTIVE: PASS');

    await db.exec(`
      update ori_analytics.catalog_authorizations
      set enabled=true, revoked_at=null
      where subject='${ids.authorized}'
        and report='fixture_catalog';

      update ori_analytics.report_classification
      set catalog_read=false
      where source='ga4' and report='fixture_catalog';
    `);

    await asUser(ids.authorized, async () => {
      await denied('fixture_catalog');
    });

    console.log('T10_REPORT_DISABLE_EFFECTIVE: PASS');

    await db.exec(`
      update ori_analytics.report_classification
      set catalog_read=true
      where source='ga4' and report='fixture_catalog';
    `);

    await asUser(ids.authorized, async () => {
      await assert.rejects(
        db.query(`
          select public.analytics_read(
            'ga4','123','fixture_catalog',
            now()-interval '2 days','infinity'
          )
        `),
        { code: '22023' }
      );
    });

    console.log('T11_READ_BOUNDS_PRESERVED: PASS');

    // Reseal the RPC before concluding the test.

    await db.exec(`
      revoke execute on function public.analytics_read(
        text,text,text,timestamptz,timestamptz,integer,integer
      ) from authenticated;
    `);

    await asUser(ids.authorized, async () => {
      await assert.rejects(rpc(), { code: '42501' });
    });

    console.log('T12_READER_RESEALED: PASS');

    // Exercise actual legacy ingestion after migrations 0017/0018.

    await db.exec(`
      insert into ori_analytics.collector_policy(
        subject,enabled,ga4_scope,clarity_scope,cloudflare_scope
      ) values (
        '${ids.collector}',true,'123',
        'fixture',repeat('a',32)
      );
    `);

    await db.exec('set role ori_analytics_collector');

    try {
      await db.query(
        "select set_config('request.jwt.claim.sub',$1,false)",
        [ids.collector]
      );

      const run = '20000000-0000-4000-8000-000000000002';

      const claim = await db.query(`
        select ori_analytics_ingest.analytics_claim(
          $1,'ga4','123',now()
        ) as accepted
      `,[run]);

      assert.equal(claim.rows[0].accepted, true);

      const to = new Date(
        Date.now() - 86400000
      ).toISOString();

      const from = new Date(
        Date.now() - 172800000
      ).toISOString();

      const item = {
        report: 'daily',
        state: 'ok',
        coverage: {},
        window: {
          from, to, kind: 'day', timeZone: 'UTC'
        },
        rows: [{
          dimensions: {},
          metrics: { sessions: 7 }
        }]
      };

      await assert.rejects(db.query(`
        select ori_analytics_ingest.analytics_finish(
          $1,'success',$2::jsonb
        )
      `, [
        run,
        JSON.stringify([{
          ...item, report: 'fixture_catalog'
        }])
      ]), { code: '22023' });

      const finish = await db.query(`
        select ori_analytics_ingest.analytics_finish(
          $1,'success',$2::jsonb
        ) as accepted
      `, [run, JSON.stringify([item])]);

      assert.equal(finish.rows[0].accepted, true);

      await assert.rejects(
        db.query('select * from ori_analytics.snapshots'),
        { code: '42501' }
      );

    } finally {
      await db.exec('reset role');
    }

    console.log('T13_LEGACY_INGESTION_PRESERVED: PASS');
    console.log('T14_NEW_INGESTION_BLOCKED: PASS');

    const isolation = await db.query(`
      select ori_analytics.collector_isolated() as isolated
    `);

    assert.equal(isolation.rows[0].isolated, true);

    console.log('T15_COLLECTOR_ISOLATION_PRESERVED: PASS');

  } finally {
    await db.close();
  }
});
