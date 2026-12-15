import assert from 'node:assert/strict';
import test from 'node:test';

import {
  readAnalyticsHistory,
  readAnalyticsMetric,
  analyticsHistoryStatus
} from '../../src/lib/analyticsHistoryReader.js';

const query = {
  source:'ga4',
  scope:'123',
  report:'daily',
  from:'2026-12-01T00:00:00.000Z',
  to:'2026-12-15T00:00:00.000Z'
};

function fixture(state='ok',value=42,late=false) {
  return {
    source:'ga4',
    scope:'123',
    report:'daily',
    latest_attempt:{
      report:'daily',
      state,
      collected_at:'2026-12-14T06:00:00.000Z'
    },
    last_run:null,
    late,
    snapshots:[{
      source:'ga4',
      scope:'123',
      report:'daily',
      window_from:'2026-12-13T00:00:00.000Z',
      window_to:'2026-12-14T00:00:00.000Z',
      window_kind:'day',
      time_zone:'UTC',
      updated_at:'2026-12-14T06:00:00.000Z',
      state:state === 'partial' ? 'partial' : 'ok',
      coverage:{},
      rows:[{
        dimensions:{},
        metrics:{sessions:value}
      }]
    }]
  };
}

async function read(data,error=null) {
  return readAnalyticsHistory({
    rpc:async(name,args)=>{
      assert.equal(name,'analytics_read');
      assert.equal(args.p_scope,query.scope);
      assert.equal(args.p_report,query.report);
      return {data,error};
    }
  },query);
}

test('C06A: report-specific metadata works with last_run null', async()=>{
  const history = await read(fixture());

  assert.equal(history.status,'measured');

  const metric = readAnalyticsMetric(history,'sessions');

  assert.equal(metric.status,'measured');
  assert.equal(metric.observations[0].value,42);
});

test('C06B: explicit zero remains measured_zero', async()=>{
  const history = await read(fixture('ok',0));

  const metric = readAnalyticsMetric(history,'sessions');

  assert.equal(metric.status,'measured_zero');
  assert.equal(metric.observations[0].value,0);
});

test('C06C: partial and failed report states remain distinct',async()=>{
  const partial = await read(fixture('partial',7));

  assert.equal(partial.status,'partial');

  const failed = await read(fixture('failed'));

  assert.equal(failed.status,'integration_error');
});

test('C06D: report-level freshness works without shared run state',async()=>{
  const history = await read(fixture('ok',42,true));

  assert.equal(history.status,'late');
});

test('C06E: sealed or unauthorized RPC stays access_denied',async()=>{
  const history = await read(null,{code:'42501'});

  assert.equal(history.status,'access_denied');
  assert.deepEqual(history.snapshots,[]);
});

test('C06F: missing metadata and observations remain no_data',()=>{
  assert.equal(
    analyticsHistoryStatus({
      latest_attempt:null,
      last_run:null,
      snapshots:[],
      late:false
    }),
    'no_data'
  );
});

test('C06G: mismatched report or scope is rejected',async()=>{
  const invalid = fixture();

  invalid.scope='999';

  const history = await read(invalid);

  assert.equal(history.status,'integration_error');
});
