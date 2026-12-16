# DIG-03/B1.09 — hardening estrutural, rollback e preparação

## Estado e preflight

- Workspace: `ori-demo`; branch `feature/ori-intelligence`; HEAD `c0aa22e`.
- A worktree já continha alterações rastreadas e não rastreadas das entregas DIG-02, DIG-03/A, A2 e B1.08. Elas foram preservadas; os artefatos desta rodada estão apenas sob `webapp/analytics/`.
- A cadeia canônica versionada termina em `supabase/migrations/0013_produtos_lancamento.sql`. Há duas candidatas locais ambas numeradas `0014` sob `webapp/analytics/migrations`; elas não devem ser promovidas juntas. Ordem proposta, após inspeção remota somente de leitura: `0014_operational_acl_hardening.sql`, depois a atual candidata analítica como `0015_analytics_history.sql`.
- Não há histórico remoto `supabase_migrations.schema_migrations` confirmado. Esta rodada não cria histórico retroativo nem executa SQL remoto.

## Reconciliação B1.08 / B1.09

| Achado | B1.08 | B1.09 |
|---|---|---|
| `PUBLIC` tinha `USAGE` em `public` | Revogava e preservava apenas parte dos papéis | Torna explícito o mesmo `USAGE` efetivo nos nove papéis gerenciados auditados, além dos papéis de aplicação/baseline, antes de revogar `PUBLIC` |
| SEC-009 | Não alterava as policies de `catalogo_linhas` | Valida o contrato de `is_admin()` e altera somente as três predicates, preservando roles e permissiveness das policies |
| Falha de baseline | Validava ACLs operacionais | Também aborta se faltar papel gerenciado, `PUBLIC USAGE`, `is_admin()` ativo, ou uma policy alvo |
| Reversão | Roteiro narrativo | Adiciona rollback transacional candidato, deliberadamente incompleto até ser preenchido com o export de expressões/ACLs remoto |

## Matriz de schemas

| Papel | Antes auditado | Depois proposto |
|---|---|---|
| `PUBLIC` | `USAGE public` | Nenhum `USAGE`; nenhum `CREATE` novo |
| `anon`, `authenticated`, `service_role`, `postgres`, `supabase_admin` | `USAGE` efetivo via PUBLIC/baseline | `USAGE` explícito; sem `CREATE` novo |
| `authenticator`, `dashboard_user`, `supabase_auth_admin`, `supabase_etl_admin`, `supabase_privileged_role`, `supabase_read_only_user`, `supabase_realtime_admin`, `supabase_replication_admin`, `supabase_storage_admin` | `USAGE` efetivo via PUBLIC | Mesmo `USAGE` explícito; sem escrita, administração ou alteração de memberships |
| `ori_analytics_collector` | Sem acesso operacional | Continua sem `USAGE`/`CREATE` em `public`; pré-requisito da 0015 |

Não há alteração de schema gerenciado, owner, objetos internos, `BYPASSRLS` ou memberships.

## ACLs, funções e RLS

A candidata mantém a revogação já ensaiada de `TRUNCATE`, `TRIGGER`, `MAINTAIN` e `REFERENCES` para `anon`/`authenticated` nas relações operacionais conhecidas e nos defaults específicos de `postgres` em `public`. Não usa `GRANT ALL`. `is_admin()` e `is_active_user()` continuam executáveis pelos papéis necessários às RLS; as funções de trigger conhecidas continuam sem `EXECUTE` público. A RPC `salvar_catalogo_familia` mantém seu próprio contrato `SECURITY DEFINER`, check de `auth.uid()` e `public.is_admin()`.

| Policy | Antes | Depois |
|---|---|---|
| `catalogo_linhas_insert_admin` | expressão remota a confirmar | `WITH CHECK (public.is_admin())` |
| `catalogo_linhas_update_admin` | expressão remota a confirmar | `USING` e `WITH CHECK (public.is_admin())` |
| `catalogo_linhas_delete_admin` | expressão remota a confirmar | `USING (public.is_admin())` |

O contrato versionado de `is_admin()` desde a 0010 exige simultaneamente `role='admin'` e `ativo=true`; a migration falha se a definição efetiva não contiver ambas as condições. A leitura pública e policies não alvo não são alteradas.

## Upload e R01

`functions/api/upload.js` permanece a correção B1.08: autentica Bearer, consulta o predicado administrativo com a mesma identidade, falha fechada, limita corpo a 8 MiB, valida JPEG/PNG/WebP/GIF estruturalmente e restringe diretórios. Publicação isolada: promover somente o diff do handler e seus testes para uma branch de release, configurar apenas `SUPABASE_UPLOAD_API_KEY` server-side, validar em preview e então publicar sob autorização. Sem secrets, binding R2, deploy ou alteração de Pages nesta missão.

Para R01, o conjunto mínimo é `src/lib/analytics/{config,contract,ga4,clarity,index}.js`, `src/components/AnalyticsPrivacy.jsx`, `src/styles/analytics-privacy.css`, chamadas em `src/main.jsx`/páginas públicas e os testes `scripts/tests/analytics.test.mjs` e `analytics.browser.mjs`. Fazer uma branch curta a partir da main, selecionar somente esses commits/diffs e confirmar previews automáticos antes de qualquer deploy autorizado; não incorporar Worker, SQL analítico ou telas ORI em desenvolvimento.

## Migração, rollback e limites

`0014_operational_acl_hardening.sql` é candidata local. `0014_operational_acl_rollback.sql` só pode ser finalizada após o preflight capturar, por objeto, owner, grantor, grant option, ACL de schema/tabela/sequência/função/default e `pg_get_expr` das três policies. PostgreSQL não permite reconstruir com fidelidade grantors arbitrários apenas a partir do código versionado; por isso o rollback deixa as três expressões como campos obrigatórios, em vez de inventar permissões.

O ensaio deve aplicar 0014, verificar as negações, executar o rollback preenchido do snapshot e reaplicar 0014 em PostgreSQL descartável. Supabase real ainda é necessário para roles gerenciados, PostgREST/GraphQL/Auth Hook, event triggers e grantors reais.

## Coletor e conexão

A2 continua compatível: o coletor `ori_analytics_collector` é `NOLOGIN`, `NOINHERIT`, `NOBYPASSRLS` e não recebe `USAGE` em `public`. A 0015 analítica deve abortar se esse isolamento não valer.

Recomendação: manter a alternativa A (conta técnica Supabase Auth + Custom Access Token Hook) como candidata principal para homologação. Ela preserva pooling/TLS gerenciados e evita credencial SQL LOGIN no Worker, mas depende de provar Hook, troca de papel e plano Supabase. B (Hyperdrive + papel PostgreSQL mínimo) é uma alternativa defensável se A não for homologada, porém acrescenta credencial SQL, pooling/Hyperdrive, rotação e custo/limites Cloudflare. Nenhuma está ativada.

## Resultados locais e próxima missão

Os testes JS de A2/upload executaram 48/49 com sucesso; o único erro foi infraestrutura local: `@electric-sql/pglite` não está instalado, portanto `ORI_PG_ENGINE` não pôde ser definido para `operationalAcl.test.mjs`. O build Vite passou; permanece o aviso preexistente de chunk >500 kB. Não tratar isso como homologação Supabase.

Próxima missão DIG-03/B2, condicionada a nova autorização: export remoto somente de leitura para fechar snapshot/rollback, decisão A/B, promoção numerada 0014/0015, criação controlada da identidade/cofre/configuração Worker e homologação sem cron inicialmente.

Classificação: **APROVADA COM RESSALVAS** — implementação local e candidato estão avançados, mas rollback fiel e teste PostgreSQL exigem o snapshot remoto autorizado e um engine PGlite/PostgreSQL disponível.
