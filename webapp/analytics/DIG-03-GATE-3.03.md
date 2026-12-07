# DIG-03/GATE 3.03 — preparação canônica da infraestrutura analítica

## Cadeia canônica

O diretório canônico efetivo é `supabase/migrations/` na raiz do repositório; `webapp/supabase/migrations/` não existe e não foi criado. A cadeia local agora é 0001–0015:

- `0014_operational_acl_hardening.sql`: hardening aplicado **manualmente pelo SQL Editor** em produção e homologado 17/17. Não criar registro retrospectivo em `supabase_migrations.schema_migrations`; a ausência anterior da tabela (42P01) permanece documentada.
- `0015_analytics_history.sql`: candidata definitiva, ainda não aplicada remotamente.

## Integridade

| Artefato | SHA-256 |
|---|---|
| 0014 operacional | `A58D34B8FB594B280AA742067FD8DE787A2B9A6E63445471C94F20543BB9B47F` |
| rollback 0014 homologado | `30EDDDE1B85A0A0DCFB1A6EE7B4580F6DF668E3C3D0364C95A9AC5BDEDF17858` |
| 0015 analítica candidata | `D614009E80E6F25D608A6B68B358FFC28FAD469145886856CD802CE1BB174C01` |
| rollback/desativação 0015 | `46327857C2DAE9AA91C49E5B2BC27F25F99408E19A4CBBA1FA4623E973269BF9` |

## Restrição temporária de leitura

`public.analytics_read` é criada, mas não recebe `EXECUTE` de nenhum papel de aplicação. Há revogação explícita para `PUBLIC`, `anon`, `authenticated`, `service_role` e `ori_analytics_collector`; portanto admin operacional autenticado também não a executa. A futura leitura estratégica depende de autorização **SEC-04** e do ORI HUB (`hub.ori.com.br`), com contrato próprio de autorização.

## Desativação

`activation/0015_analytics_history_rollback.sql` desabilita a policy, revoga a execução das RPCs de ingestão e do leitor, remove `USAGE`/membership do coletor e preserva schemas, tabelas e histórico. É **desativação de capacidades**, não reversão estrutural; reaplicação exige procedimento de reativação controlado, não reexecução da migration.

## Testes locais

PGlite 0.3.16 / PostgreSQL 17.5: 15/15 testes passaram. A suíte aplicou 0014 e 0015, confirmou isolamento do coletor, negação de `analytics_read` a `anon`, `authenticated`, `service_role` e coletor, manutenção das RPCs de ingestão, e preservação de uma execução analítica após a desativação. São evidências locais; Auth Hook, PostgREST, schemas expostos, Worker e cron requerem homologação remota autorizada.

## Sequência posterior

1. Confirmar numeração/histórico remoto e hash da 0015 aprovada.
2. Aplicar 0015 com policy desligada e sem Worker/Cron.
3. Homologar Auth Hook e PostgREST, incluindo login/refresh operacional.
4. Homologar identidade técnica e ingestão manual por fonte.
5. Publicar Worker sem cron; habilitar cron somente com autorização posterior.
6. Projetar e autorizar SEC-04/ORI HUB antes de qualquer grant do leitor.
