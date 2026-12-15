import argparse
import hashlib
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]

REGISTRY = HERE / "report-registry.v1.json"
METRICS = HERE / "metric-dictionary.v1.json"
COMPILED = HERE / "compiled-contracts.v1.json"
SQL = ROOT / "supabase/migrations/0019_analytics_contract_registry.sql"

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest().upper()

def dump(data):
    return json.dumps(
        data, indent=2, sort_keys=True,
        ensure_ascii=False
    ) + "\n"

def literal(value):
    return "'" + value.replace("'", "''") + "'"

def metric_rule(source, name):
    rule = {
        "unit": "count",
        "aggregation": "conditional_sum",
        "minimum": 0,
        "maximum": 1000000000000000,
        "integerRequired": False,
        "semanticStatus": "defined"
    }

    if source == "ga4":
        if name in (
            "activeUsers", "totalUsers", "newUsers"
        ):
            rule.update(
                unit="users",
                aggregation="non_additive"
            )

        elif name in ("engagementRate", "bounceRate"):
            rule.update(
                unit="ratio",
                maximum=1,
                aggregation="recompute_from_components"
            )

        elif name == "userEngagementDuration":
            rule["unit"] = "seconds"

        elif name == "averageSessionDuration":
            rule.update(
                unit="seconds",
                aggregation="recompute_from_components"
            )

        elif name in (
            "eventsPerSession",
            "screenPageViewsPerSession"
        ):
            rule.update(
                unit="count_per_session",
                aggregation="recompute_from_components"
            )

        elif name.startswith("customEvent:"):
            rule.update(
                aggregation="pending_provider_semantics",
                semanticStatus="pending_validation"
            )

    elif source == "clarity":
        rule.update(
            aggregation="non_additive"
        )

        if name in ("sessions", "botSessions"):
            rule["unit"] = "sessions"

        elif name == "averageScrollDepth":
            rule.update(
                unit="percent",
                maximum=100
            )

        else:
            rule.update(
                unit="pending",
                aggregation="pending_provider_semantics",
                semanticStatus="pending_validation"
            )

    elif source == "cloudflare":
        if name == "requests":
            rule["unit"] = "requests"

        elif name == "returnedEvents":
            rule["unit"] = "returned_events"

        elif name == "responseBytes":
            rule.update(
                unit="bytes",
                semanticStatus="pending_validation"
            )

        elif name.startswith("originResponseDuration"):
            rule.update(
                unit="milliseconds",
                aggregation="non_additive",
                semanticStatus="pending_validation"
            )

    else:
        raise ValueError("Unknown source")

    return rule

def build():
    registry = json.loads(
        REGISTRY.read_text(encoding="utf-8")
    )

    dictionary = {
        "version": 1,
        "status": "candidate_semantics",
        "metrics": {},
        "rules": {
            "nullIsNotZero": True,
            "missingIsNotZero": True,
            "noImplicitAggregation": True,
            "noAverageOfPercentiles": True,
            "noSumAcrossOverlappingWindows": True,
            "legacyDefinitionsAreDescriptive": True
        }
    }

    contracts = {}

    for report in registry["reports"]:
        source = report["source"]
        name = report["report"]
        key = source + "/" + name

        if key in contracts:
            raise ValueError("Duplicate report: " + key)

        if not re.fullmatch(r"[a-z][a-z_]{0,39}", name):
            raise ValueError("Invalid report identity")

        source_metrics = dictionary["metrics"].setdefault(
            source, {}
        )

        metrics = {}

        for field in report["metrics"]:
            rule = metric_rule(source, field)
            source_metrics[field] = rule
            metrics[field] = rule

        contracts[key] = {
            "source": source,
            "report": name,
            "contractVersion": report["contractVersion"],
            "classification": report["classification"],
            "legacy": report["legacyIngest"],
            "dimensions": report["dimensions"],
            "metrics": metrics,
            "scopeContract": report["scopeContract"],
            "temporalContract": report["temporalContract"],
            "conditions": report["conditions"],
            "maxRows": 1000,
            "maxPayloadBytes": 2000000,
            "maxDimensionLength": 128,
            "validationMode": (
                "legacy_passthrough"
                if report["legacyIngest"]
                else "candidate_shape_only"
            ),
            "ingestAuthorized": False,
            "readAuthorized": False,
            "scopeAttested": False
        }

    assert len(contracts) == 46
    assert sum(c["legacy"] for c in contracts.values()) == 18

    compiled = {
        "version": 1,
        "status": "offline_candidate_contracts",
        "registrySha256": digest(REGISTRY),
        "productionActivationAuthorized": False,
        "reports": contracts
    }

    return dictionary, compiled

def generate_sql(compiled):
    inserts = []

    for key, c in sorted(compiled["reports"].items()):
        payload = json.dumps(
            c, sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False
        )

        inserts.append(
            "("
            + literal(c["source"]) + ","
            + literal(c["report"]) + ","
            + literal(c["classification"]) + ","
            + literal(payload) + "::jsonb)"
        )

    header = """
-- DIG-04/E.03-B
-- Candidate contracts only.
-- No new ingestion or reader grants.

begin;

set local lock_timeout = '5s';

create table ori_analytics.contract_registry (
    source text not null
        check (source in ('ga4','clarity','cloudflare')),
    report text not null
        check (report ~ '^[a-z][a-z_]{0,39}$'),
    classification text not null
        check (classification in ('S0','S1','S2','S3')),
    contract jsonb not null
        check (jsonb_typeof(contract) = 'object'),
    primary key(source,report),
    check ((contract->>'source') is not distinct from source),
    check ((contract->>'report') is not distinct from report),
    check (
        (contract->>'classification')
        is not distinct from classification
    )
);

alter table ori_analytics.contract_registry
    enable row level security;

revoke all on table ori_analytics.contract_registry
from public,anon,authenticated,service_role,
     ori_analytics_collector,supabase_auth_admin;

insert into ori_analytics.contract_registry(
    source,report,classification,contract
) values
"""

    tail = """

create function ori_analytics.candidate_rows_valid(
    p_source text,
    p_report text,
    p_rows jsonb
)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
    spec jsonb;
    item jsonb;
    dims jsonb;
    mets jsonb;
    field text;
    definition jsonb;
    n numeric;
begin
    select contract into spec
    from ori_analytics.contract_registry
    where source=p_source and report=p_report;

    if spec is null
       or spec->>'validationMode' <> 'candidate_shape_only'
       or p_rows is null
       or jsonb_typeof(p_rows) <> 'array'
    then
        return false;
    end if;

    if jsonb_array_length(p_rows) > 1000
       or octet_length(p_rows::text) > 2000000
    then
        return false;
    end if;

    for item in
        select x from jsonb_array_elements(p_rows) as t(x)
    loop
        if jsonb_typeof(item) <> 'object' then
            return false;
        end if;

        if not (item ?& array['dimensions','metrics'])
           or (
               select count(*) from jsonb_object_keys(item)
           ) <> 2
        then
            return false;
        end if;

        dims := item->'dimensions';
        mets := item->'metrics';

        if jsonb_typeof(dims) <> 'object'
           or jsonb_typeof(mets) <> 'object'
        then
            return false;
        end if;

        if (
            select count(*) from jsonb_object_keys(dims)
        ) <> jsonb_array_length(spec->'dimensions')
        then
            return false;
        end if;

        if (
            select count(*) from jsonb_object_keys(mets)
        ) <> (
            select count(*)
            from jsonb_object_keys(spec->'metrics')
        )
        then
            return false;
        end if;

        for field in
            select x
            from jsonb_array_elements_text(
                spec->'dimensions'
            ) as t(x)
        loop
            if not (dims ? field)
               or jsonb_typeof(dims->field) <> 'string'
               or length(dims->>field) not between 1 and 128
            then
                return false;
            end if;
        end loop;

        for field, definition in
            select key,val
            from jsonb_each(
                spec->'metrics'
            ) as t(key,val)
        loop
            if not (mets ? field)
               or jsonb_typeof(mets->field) <> 'number'
            then
                return false;
            end if;

            n := (mets->>field)::numeric;

            if n < (definition->>'minimum')::numeric
               or n > (definition->>'maximum')::numeric
            then
                return false;
            end if;

            if (definition->>'integerRequired')::boolean
               and n <> trunc(n)
            then
                return false;
            end if;
        end loop;
    end loop;

    return true;
end;
$$;

revoke execute on function
    ori_analytics.candidate_rows_valid(text,text,jsonb)
from public,anon,authenticated,service_role,
     ori_analytics_collector,supabase_auth_admin;

do $$
declare who text;
begin
    if (
        select count(*)
        from ori_analytics.contract_registry
    ) <> 46 then
        raise exception 'Unexpected contract inventory';
    end if;

    if (
        select count(*)
        from ori_analytics.report_classification
    ) <> 18 then
        raise exception 'Operational inventory changed';
    end if;

    if exists (
        select 1
        from ori_analytics.contract_registry
        where contract->'ingestAuthorized'
              is distinct from 'false'::jsonb
           or contract->'readAuthorized'
              is distinct from 'false'::jsonb
           or contract->'scopeAttested'
              is distinct from 'false'::jsonb
    ) then
        raise exception 'Unexpected activation';
    end if;

    foreach who in array array[
        'anon','authenticated','service_role',
        'ori_analytics_collector','supabase_auth_admin'
    ] loop
        if has_table_privilege(
            who,
            'ori_analytics.contract_registry',
            'SELECT,INSERT,UPDATE,DELETE'
        ) then
            raise exception 'Contract registry exposed';
        end if;

        if has_function_privilege(
            who,
            'ori_analytics.candidate_rows_valid(text,text,jsonb)',
            'EXECUTE'
        ) then
            raise exception 'Validator exposed';
        end if;

        if has_function_privilege(
            who,
            'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
            'EXECUTE'
        ) then
            raise exception 'Reader exposed';
        end if;
    end loop;

    if not ori_analytics.collector_isolated() then
        raise exception 'Collector isolation regression';
    end if;
end;
$$;

commit;
"""

    return header.lstrip() + ",\n".join(inserts) + ";" + tail

def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--create", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()

    dictionary, compiled = build()

    metric_content = dump(dictionary)

    compiled["metricDictionarySha256"] = hashlib.sha256(
        metric_content.encode("utf-8")
    ).hexdigest().upper()

    outputs = {
        METRICS: metric_content,
        COMPILED: dump(compiled),
        SQL: generate_sql(compiled)
    }

    if args.create:
        for path in outputs:
            if path.exists():
                raise SystemExit("DESTINO_EXISTENTE: " + str(path))

    for path, content in outputs.items():
        if args.create:
            with path.open(
                "x", encoding="utf-8", newline="\n"
            ) as f:
                f.write(content)
        else:
            assert path.read_bytes() == content.encode("utf-8"), str(path)

        print(path.relative_to(ROOT), digest(path))

    print("B02_METRIC_DICTIONARY: PASS")
    print("B03_AGGREGATION_RULES: PASS")
    print("B04_COMPILED_CONTRACTS: PASS")
    print("CONTRACTS:", len(compiled["reports"]))
    print("DETERMINISTIC_GENERATION: PASS")

if __name__ == "__main__":
    main()
