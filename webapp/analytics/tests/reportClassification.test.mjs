import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const engine = process.env.ORI_PG_ENGINE;

if (!engine) {
  throw new Error('ORI_PG_ENGINE missing');
}

const { PGlite } = await import(pathToFileURL(engine).href);

test('DIG04 E02: classification and sealed analytical foundation', async () => {
  const db = new PGlite();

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

      create function auth.uid()
      returns uuid
      language sql stable
      as $$
        select nullif(
          current_setting('request.jwt.claim.sub', true),
          ''
        )::uuid
      $$;

      create function public.is_admin()
      returns boolean
      language sql stable
      as $$ select true $$;
    `);

    const baseline = await readFile(
      new URL('../../../supabase/migrations/0015_analytics_history.sql',
        import.meta.url),
      'utf8'
    );

    await db.exec(baseline);

    const before = await db.query(`
      select
        ori_analytics.valid_report('ga4','daily') as known,
        ori_analytics.valid_report('ga4','unknown') as unknown
    `);

    assert.deepEqual(before.rows[0], {
      known: true,
      unknown: false
    });

    const migration = await readFile(
      new URL('../../../supabase/migrations/0017_analytics_report_classification.sql',
        import.meta.url),
      'utf8'
    );

    await db.exec(migration);

    const inventory = await db.query(`
      select source, count(*)::int as reports
      from ori_analytics.report_classification
      group by source
      order by source
    `);

    assert.deepEqual(inventory.rows, [
      { source: 'clarity', reports: 3 },
      { source: 'cloudflare', reports: 8 },
      { source: 'ga4', reports: 7 }
    ]);

    console.log('T01_INVENTORY_18: PASS');

    const registered = await db.query(`
      select source, report
      from ori_analytics.report_classification
    `);

    for (const report of registered.rows) {
      const result = await db.query(`
        select ori_analytics.valid_report($1,$2) as allowed
      `, [report.source, report.report]);

      assert.equal(result.rows[0].allowed, true);
    }

    console.log('T02_LEGACY_COMPATIBILITY: PASS');

    for (const [source, report] of [
      ['ga4', 'unknown'],
      ['cloudflare', 'future_security'],
      ['clarity', 'future_report'],
      ['invalid', 'daily'],
      [null, 'daily'],
      ['ga4', null]
    ]) {
      const result = await db.query(`
        select ori_analytics.valid_report($1,$2) as allowed
      `, [source, report]);

      assert.equal(result.rows[0].allowed, false);
    }

    console.log('T03_DEFAULT_DENY: PASS');

    await db.exec(`
      insert into ori_analytics.report_classification
        (source, report, classification)
      values
        ('ga4','future_catalog','S1'),
        ('cloudflare','future_security','S3');
    `);

    const future = await db.query(`
      select
        ori_analytics.valid_report(
          'ga4','future_catalog'
        ) as catalog,
        ori_analytics.valid_report(
          'cloudflare','future_security'
        ) as security
    `);

    assert.deepEqual(future.rows[0], {
      catalog: false,
      security: false
    });

    console.log('T04_NEW_INGEST_DENIED: PASS');

    await assert.rejects(db.exec(`
      update ori_analytics.report_classification
      set catalog_read = true
      where source='cloudflare' and report='security'
    `), { code: '23514' });

    console.log('T05_S2_CATALOG_FLAG_REJECTED: PASS');

    for (const role of [
      'anon',
      'authenticated',
      'service_role',
      'ori_analytics_collector',
      'supabase_auth_admin'
    ]) {
      const rights = await db.query(`
        select
          has_table_privilege(
            $1,
            'ori_analytics.report_classification',
            'SELECT'
          ) as read_table,
          has_table_privilege(
            $1,
            'ori_analytics.report_classification',
            'INSERT'
          ) as insert_table,
          has_table_privilege(
            $1,
            'ori_analytics.report_classification',
            'UPDATE'
          ) as update_table,
          has_table_privilege(
            $1,
            'ori_analytics.report_classification',
            'DELETE'
          ) as delete_table,
          has_function_privilege(
            $1,
            'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
            'EXECUTE'
          ) as read_rpc
      `, [role]);

      assert.deepEqual(rights.rows[0], {
        read_table: false,
        insert_table: false,
        update_table: false,
        delete_table: false,
        read_rpc: false
      });
    }

    console.log('T06_EFFECTIVE_ACL_DENIED: PASS');

    await db.exec('set role authenticated');

    try {
      await assert.rejects(db.query(`
        select * from ori_analytics.report_classification
      `), { code: '42501' });

      await assert.rejects(db.query(`
        select public.analytics_read(
          'ga4','123','daily',
          now() - interval '2 days',now()
        )
      `), { code: '42501' });
    } finally {
      await db.exec('reset role');
    }

    console.log('T07_DIRECT_ACCESS_DENIED: PASS');

    const collector = await db.query(`
      select
        ori_analytics.collector_isolated() as isolated,
        has_function_privilege(
          'ori_analytics_collector',
          'ori_analytics_ingest.analytics_finish(uuid,text,jsonb)',
          'EXECUTE'
        ) as ingest
    `);

    assert.deepEqual(collector.rows[0], {
      isolated: true,
      ingest: true
    });

    console.log('T08_COLLECTOR_PRESERVED: PASS');

  } finally {
    await db.close();
  }
});