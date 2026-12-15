import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

import {
  validateCandidateRows,
  isCandidateActivationAuthorized
} from '../contracts/contractValidator.mjs';

const {PGlite} = await import(
  pathToFileURL(process.env.ORI_PG_ENGINE).href
);

const registry = JSON.parse(
  await readFile(
    new URL(
      '../contracts/compiled-contracts.v1.json',
      import.meta.url
    ),
    'utf8'
  )
);

const all = Object.values(registry.reports);
const candidates = all.filter(c => !c.legacy);
const legacy = all.filter(c => c.legacy);

const valid = (c,rows) =>
  validateCandidateRows(
    registry,c.source,c.report,rows
  );

const sample = c => ({
  dimensions:Object.fromEntries(
    c.dimensions.map(d => [d,'fixture'])
  ),
  metrics:Object.fromEntries(
    Object.keys(c.metrics).map(m => [m,0])
  )
});

async function migrate(db,name) {
  await db.exec(
    await readFile(
      new URL(
        '../../../supabase/migrations/'+name,
        import.meta.url
      ),
      'utf8'
    )
  );
}

test('B04 inventory and activation invariants',()=>{
  assert.equal(all.length,46);
  assert.equal(legacy.length,18);
  assert.equal(candidates.length,28);

  for (const c of all) {
    assert.equal(c.ingestAuthorized,false);
    assert.equal(c.readAuthorized,false);
    assert.equal(c.scopeAttested,false);

    for (const m of Object.values(c.metrics)) {
      assert.ok(m.unit);
      assert.ok(m.aggregation);
    }
  }

  assert.equal(
    isCandidateActivationAuthorized(),false
  );
});

function fixtures(c) {
  const row = sample(c);
  const field = Object.keys(c.metrics)[0];

  const missing = structuredClone(row);
  delete missing.metrics[field];

  const result = [
    [],
    [row],
    null,
    {},
    [null],
    [missing],
    [{...row,extra:1}],
    [{
      ...row,
      dimensions:{...row.dimensions,extra:'x'}
    }],
    [{
      ...row,
      metrics:{...row.metrics,extra:1}
    }]
  ];

  for (const value of [null,-1,'0',1e16]) {
    result.push([{
      ...row,
      metrics:{...row.metrics,[field]:value}
    }]);
  }

  if (c.dimensions.length) {
    const d = c.dimensions[0];

    for (const value of ['',null,123,'x'.repeat(129)]) {
      result.push([{
        ...row,
        dimensions:{...row.dimensions,[d]:value}
      }]);
    }
  }

  return result;
}

test('B05 strict JavaScript row contracts',()=>{
  for (const c of candidates) {
    const cases = fixtures(c);

    assert.equal(valid(c,cases[0]),true);
    assert.equal(valid(c,cases[1]),true);

    for (const input of cases.slice(2)) {
      assert.equal(valid(c,input),false);
    }

    assert.equal(
      valid(c,Array(1001).fill(sample(c))),false
    );

    const row = sample(c);
    const field = Object.keys(c.metrics)[0];

    for (const value of [NaN,Infinity,-Infinity]) {
      assert.equal(
        valid(c,[{
          ...row,
          metrics:{...row.metrics,[field]:value}
        }]),false
      );
    }
  }

  const c = registry.reports['ga4/catalog_audience'];
  const row = sample(c);

  row.metrics.engagementRate = 1.01;
  assert.equal(valid(c,[row]),false);

  row.metrics.engagementRate = 1;
  assert.equal(valid(c,[row]),true);
});

test('B06-B07 PostgreSQL registry and parity',async()=>{
  const db = new PGlite();

  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create role authenticator noinherit;
      create role supabase_auth_admin;

      create schema auth;
      revoke usage,create on schema public from public;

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

      create function public.is_admin()
      returns boolean language sql stable
      as $$ select false $$;
    `);

    await migrate(db,'0015_analytics_history.sql');
    await migrate(db,'0017_analytics_report_classification.sql');
    await migrate(db,'0018_catalog_analytics_authorization.sql');

    const before = await db.query(`
      select *
      from ori_analytics.report_classification
      order by source,report
    `);

    await migrate(db,'0019_analytics_contract_registry.sql');

    const after = await db.query(`
      select *
      from ori_analytics.report_classification
      order by source,report
    `);

    assert.deepEqual(after.rows,before.rows);

    const stored = await db.query(`
      select source,report,contract
      from ori_analytics.contract_registry
    `);

    assert.equal(stored.rows.length,46);

    for (const row of stored.rows) {
      assert.deepEqual(
        row.contract,
        registry.reports[row.source+'/'+row.report]
      );
    }

    let comparisons = 0;

    for (const c of candidates) {
      for (const rows of fixtures(c)) {
        const result = await db.query(`
          select ori_analytics.candidate_rows_valid(
            $1,$2,$3::jsonb
          ) as valid
        `,[c.source,c.report,JSON.stringify(rows)]);

        assert.equal(
          result.rows[0].valid,
          valid(c,rows),
          c.source+'/'+c.report
        );

        comparisons++;
      }
    }

    for (const c of all) {
      const result = await db.query(`
        select ori_analytics.valid_report(
          $1,$2
        ) as valid
      `,[c.source,c.report]);

      assert.equal(result.rows[0].valid,c.legacy);
    }

    for (const role of [
      'anon','authenticated','service_role',
      'ori_analytics_collector','supabase_auth_admin'
    ]) {
      const result = await db.query(`
        select
          has_table_privilege(
            $1,
            'ori_analytics.contract_registry',
            'SELECT,INSERT,UPDATE,DELETE'
          ) as registry_access,
          has_function_privilege(
            $1,
            'ori_analytics.candidate_rows_valid(text,text,jsonb)',
            'EXECUTE'
          ) as validator_access,
          has_function_privilege(
            $1,
            'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
            'EXECUTE'
          ) as reader_access
      `,[role]);

      assert.deepEqual(result.rows[0],{
        registry_access:false,
        validator_access:false,
        reader_access:false
      });
    }

    const isolation = await db.query(`
      select ori_analytics.collector_isolated()
      as isolated
    `);

    assert.equal(isolation.rows[0].isolated,true);

    console.log('SQL_JS_PARITY_COMPARISONS:',comparisons);
    console.log('LEGACY_18_PRESERVED: PASS');
    console.log('CANDIDATES_28_INGEST_DENIED: PASS');
    console.log('RPC_AND_CONTRACTS_SEALED: PASS');
    console.log('COLLECTOR_ISOLATION: PASS');

  } finally {
    await db.close();
  }
});
